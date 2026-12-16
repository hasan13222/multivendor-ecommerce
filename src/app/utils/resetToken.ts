import jwt, { JwtPayload } from "jsonwebtoken";
import config from "../config";

/**
 * Password-reset tokens are signed with the access secret plus the user's current
 * password hash. That makes them:
 * - unusable as access tokens (verifyToken rejects any token with a `purpose`), and
 * - single-use: once the password changes, the hash changes and the token stops verifying.
 */
export const RESET_PURPOSE = "password-reset";

const resetSecret = (passwordHash: string) => `${config.access_token_secret}.${passwordHash}`;

export const signResetToken = (userId: string, passwordHash: string) =>
  jwt.sign({ id: userId, purpose: RESET_PURPOSE }, resetSecret(passwordHash), { expiresIn: "30m" });

/** Reads the user id without verifying, so the caller can load the hash to verify with. */
export const peekResetTokenUserId = (token: string): string | null => {
  const decoded = jwt.decode(token) as JwtPayload | null;
  return decoded?.purpose === RESET_PURPOSE && typeof decoded.id === "string" ? decoded.id : null;
};

/** Throws if the token is invalid, expired, not a reset token, or already used. */
export const verifyResetToken = (token: string, passwordHash: string) => {
  const decoded = jwt.verify(token, resetSecret(passwordHash)) as JwtPayload;
  if (decoded.purpose !== RESET_PURPOSE) throw new Error("Not a reset token");
  return decoded;
};
