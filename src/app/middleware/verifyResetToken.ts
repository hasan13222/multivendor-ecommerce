import { NextFunction, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import AppError from "../errors/AppError";
import { catchAsync } from "../utils/catchAsync";
import { prisma } from "../constants/prismaClient";
import { peekResetTokenUserId, verifyResetToken as verify } from "../utils/resetToken";

/** Accepts only a password-reset token (from the emailed link) and sets req.user to its user. */
export const verifyResetToken = () =>
  catchAsync(async (req: Request, res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.split(" ")[1];
    const unauthorized = new AppError(StatusCodes.UNAUTHORIZED, "This reset link is invalid or has expired");
    if (!token) throw unauthorized;

    const userId = peekResetTokenUserId(token);
    if (!userId) throw unauthorized;

    const user = await prisma.auth.findFirst({
      where: { id: userId, isDeleted: false, status: "Active" },
    });
    if (!user) throw unauthorized;

    try {
      verify(token, user.password);
    } catch {
      throw unauthorized;
    }

    req.user = { id: user.id, email: user.email, role: user.role };
    next();
  });
