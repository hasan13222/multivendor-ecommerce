import { Auth, Prisma, Status } from "@prisma/client";
import { prisma } from "../../constants/prismaClient";
import bcrypt from "bcrypt";
import jwt, { JwtPayload } from "jsonwebtoken";
import { StatusCodes } from "http-status-codes";
import AppError from "../../errors/AppError";
import config from "../../config";
import { sendEmail } from "../../utils/sendEmail";
import { signResetToken } from "../../utils/resetToken";
import AppError from "../../errors/AppError"
import { StatusCodes } from "http-status-codes"

// Compared against when the email is unknown, so that case costs as much as a real check.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", Number(config.bcrypt_salt_rounds) || 10);

// Compared against when the email is unknown, so that case costs as much as a real check.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", Number(config.bcrypt_salt_rounds) || 10);

// Every field of Auth except the password hash, which must never leave the server.
const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  isDeleted: true,
} satisfies Prisma.AuthSelect;

export type TSafeUser = Prisma.AuthGetPayload<{ select: typeof safeUserSelect }>;

type TRegisterInput = Pick<Auth, "email" | "password" | "role"> & { name?: string };

const registerUserIntoDb = async (payload: TRegisterInput): Promise<TSafeUser> => {
  const result = await prisma.auth.create({ data: payload, select: safeUserSelect });
  return result;
};

const getAllUserFromDb = async (): Promise<TSafeUser[]> => {
  const result = await prisma.auth.findMany({
    where: { isDeleted: false, role: { not: { equals: "Admin" } } },
    select: safeUserSelect,
  });
  return result;
};

type TChangePassword = {
  email: string;
  oldPassword: string;
  newPassword: string;
};

const changePasswordIntoDb = async (payload: TChangePassword) => {
  const user = await prisma.auth.findFirst({
    where: { email: payload.email, isDeleted: false, status: "Active" },
  });
  if (!user) {
    throw new AppError(StatusCodes.UNAUTHORIZED, "You are not authorized");
  }

  const isPasswordMatched = await bcrypt.compare(
    payload.oldPassword,
    user.password
  );
  if (!isPasswordMatched) {
    throw new AppError(StatusCodes.BAD_REQUEST, "Old password is incorrect");
  }

  const result = await prisma.auth.update({
    where: { id: user.id },
    data: { password: payload.newPassword },
    select: safeUserSelect,
  });

  return result;
};

const loginUserService = async (payload: {
  email: string;
  password: string;
}) => {
  const user = await prisma.auth.findFirst({
    where: { email: payload.email, isDeleted: false, status: "Active" },
  });

  // Same answer (and similar timing) for an unknown email and a wrong password,
  // so login can't be used to find out which emails have accounts.
  const isPasswordMatched = await bcrypt.compare(payload.password, user?.password ?? DUMMY_HASH);
  if (!user || !isPasswordMatched) {
    throw new AppError(StatusCodes.UNAUTHORIZED, "Invalid email or password");
  }
  const jwtPayload = {
    role: user.role,
    email: user.email,
  };

  const token = jwt.sign(jwtPayload, config.access_token_secret as string, {
    expiresIn: config.access_token_expires_in,
  });
  const refreshToken = jwt.sign(
    jwtPayload,
    config.refresh_token_secret as string,
    { expiresIn: config.refresh_token_expires_in }
  );

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, ...safeUser } = user;
  const result: { user: TSafeUser; token: string; refreshToken: string } = { user: safeUser, token, refreshToken };
  return result;
};

/**
 * Emails a single-use reset link. Always resolves the same way whether or not the email
 * is registered, so the endpoint can't be used to find out who has an account.
 */
/** Issues a new access token for a valid refresh token whose user is still active. */
const refreshAccessToken = async (refreshToken: string) => {
  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(refreshToken, config.refresh_token_secret as string) as JwtPayload;
  } catch {
    throw new AppError(StatusCodes.FORBIDDEN, "You are not authorized");
  }

  const user = await prisma.auth.findFirst({
    where: { email: decoded.email, isDeleted: false, status: "Active" },
  });
  if (!user) {
    throw new AppError(StatusCodes.FORBIDDEN, "You are not authorized");
  }

  // Use the current role, not the one in the old token.
  const token = jwt.sign({ role: user.role, email: user.email }, config.access_token_secret as string, {
    expiresIn: config.access_token_expires_in,
  });
  return { token };
};

const sendLinkToEmail = async (payload: { email: string }) => {
  const user = await prisma.auth.findFirst({
    where: { email: payload.email, isDeleted: false, status: "Active" },
  });
  // sendResponse replaces the message when data is null, so answer with an object.
  const answer = { requested: true };
  if (!user) return answer;

  const token = signResetToken(user.id, user.password);
  const resetLink = `${config.client_url}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    await sendEmail(user.email, resetLink);
  } catch (error) {
    // Don't tell the caller: a different answer would reveal that the account exists.
    console.error("Failed to send password reset email", error);
  }
  return answer;
};

/** userId comes from the verified reset token, never from the request body. */
const setForgottenPasswordIntoDB = async (userId: string, newPassword: string) => {
  const hashedPassword = await bcrypt.hash(newPassword, Number(config.bcrypt_salt_rounds));

  const result = await prisma.auth.update({
    where: { id: userId },
    data: { password: hashedPassword },
    select: safeUserSelect,
  });
  return result;
};

/** Admin actions on accounts. Admin accounts can't be blocked or deleted through the API. */
const findManagedUser = async (id: string) => {
  const user = await prisma.auth.findFirst({ where: { id, isDeleted: false } });
  if (!user) {
    throw new AppError(StatusCodes.NOT_FOUND, "User not found");
  }
  if (user.role === "Admin") {
    throw new AppError(StatusCodes.FORBIDDEN, "Admin accounts can't be changed here");
  }
  return user;
};

const changeStatusIntoDb = async (id: string, status: Status) => {
  await findManagedUser(id);
  const result = await prisma.auth.update({
    where: { id },
    data: { status },
    select: safeUserSelect,
  });

  return result;
};

const softDeleteUserIntoDb = async (id: string) => {
  await findManagedUser(id);
  const result = await prisma.auth.update({
    where: { id },
    data: { isDeleted: true },
    select: safeUserSelect,
  });

  return result;
};

export const authServices = {
  registerUserIntoDb,
  changePasswordIntoDb,
  loginUserService,
  refreshAccessToken,
  changeStatusIntoDb,
  softDeleteUserIntoDb,
  sendLinkToEmail,
  setForgottenPasswordIntoDB,
  getAllUserFromDb
};
