import { RequestHandler } from "express";
import { verifyToken } from "./verifyToken";

const requireValidToken = verifyToken();

/**
 * For routes open to guests. Without an Authorization header the request goes on with no
 * req.user. A header that is present must be valid: a 401 lets the client refresh its token
 * instead of silently treating a logged-in user as a guest.
 */
export const optionalAuth: RequestHandler = (req, res, next) => {
  if (!req.headers.authorization) return next();
  return requireValidToken(req, res, next);
};
