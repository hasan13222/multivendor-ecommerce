import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../utils/catchAsync";
import AppError from "../errors/AppError";
import { StatusCodes } from "http-status-codes";
import jwt, { JwtPayload } from "jsonwebtoken";
import config from "../config";
import { Role } from "@prisma/client";
import { prisma } from "../constants/prismaClient";

/**
 * 401: no token, a bad or expired token, or the account no longer exists / is blocked.
 * 403: logged in, but the user's role may not use this route.
 * The role is read from the database, so a role change takes effect immediately.
 */
export const verifyToken = (...requiredRoles: Role[]) => {
  return catchAsync(async (req: Request, res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
      throw new AppError(StatusCodes.UNAUTHORIZED, "You are not authorized");
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, config.access_token_secret as string) as JwtPayload;
    } catch {
      throw new AppError(StatusCodes.UNAUTHORIZED, "Your session has expired or is invalid");
    }

    // Password-reset tokens must never act as a login.
    if (decoded.purpose) {
      throw new AppError(StatusCodes.UNAUTHORIZED, "You are not authorized");
    }

    const user = await prisma.auth.findFirst({
      where: { email: decoded.email, isDeleted: false, status: "Active" },
    });

    if (!user) {
      throw new AppError(StatusCodes.UNAUTHORIZED, "Your account is not active. Please log in again.");
    }

    if (requiredRoles.length > 0 && !requiredRoles.includes(user.role)) {
      throw new AppError(StatusCodes.FORBIDDEN, "You don't have permission to do this");
    }

    req.user = { ...decoded, id: user.id, email: user.email, role: user.role };
    next();
  });
};
