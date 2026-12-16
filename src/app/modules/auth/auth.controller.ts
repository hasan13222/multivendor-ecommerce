import { StatusCodes } from "http-status-codes";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Request, Response } from "express";
import { authServices } from "./auth.service";
import bcrypt from "bcrypt";
import config from "../../config";
import AppError from "../../errors/AppError";

const registerUser = catchAsync(async (req: Request, res: Response) => {
  const password = await bcrypt.hash(
    req.body.password,
    Number(config.bcrypt_salt_rounds)
  );
  const result = await authServices.registerUserIntoDb({
    ...req.body,
    password,
  });

  sendResponse(res, {
    status: StatusCodes.CREATED,
    message: "User Registered successfully",
    data: result,
  });
});

const changePassword = catchAsync(async (req: Request, res: Response) => {
  const newPassword = await bcrypt.hash(
    req.body.newPassword,
    Number(config.bcrypt_salt_rounds)
  );
  const result = await authServices.changePasswordIntoDb({
    ...req.body,
    newPassword,
    email: req.user.email
  });

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Password Changed successfully",
    data: result,
  });
});

const loginUser = catchAsync(async (req: Request, res: Response) => {
  const result = await authServices.loginUserService(req.body);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "You are logged in successfully",
    data: result,
  });
});

const getAllUser = catchAsync(async (req: Request, res: Response) => {
  const result = await authServices.getAllUserFromDb();

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "All user retrieved in successfully",
    data: result,
  });
});

const refreshToken = catchAsync(async (req: Request, res: Response) => {
  const refreshToken = req.body.refresh_token;
  if (typeof refreshToken !== "string" || !refreshToken) {
    throw new AppError(StatusCodes.BAD_REQUEST, "Refresh token is required");
  }
  const result = await authServices.refreshAccessToken(refreshToken);
  return sendResponse(res, {
    status: StatusCodes.OK,
    message: "Access token has been sent successfully",
    data: result,
  });
});

const forgetPassword = catchAsync(async (req: Request, res: Response) => {
  const result = await authServices.sendLinkToEmail(req.body);
  return sendResponse(res, {
    status: StatusCodes.OK,
    message: "If an account exists for that email, a password reset link has been sent.",
    data: result,
  });
});

const resetPassword = catchAsync(async (req: Request, res: Response) => {
  // req.user is set by verifyResetToken from the emailed token.
  const result = await authServices.setForgottenPasswordIntoDB(req.user.id, req.body.newPassword);
  return sendResponse(res, {
    status: StatusCodes.OK,
    message: "Password changed successfully",
    data: result,
  });
});

const changeStatus = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id;
  const result = await authServices.changeStatusIntoDb(id, req.body.status);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "User Status changed successfully",
    data: result,
  });
});

const deleteUser = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id;
  const result = await authServices.softDeleteUserIntoDb(id);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "User deleted successfully",
    data: result,
  });
});

export const authController = {
  registerUser,
  changePassword,
  loginUser,
  refreshToken,
  changeStatus,
  deleteUser,
  forgetPassword,
  resetPassword,
  getAllUser
};
