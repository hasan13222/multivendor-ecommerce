import { Role } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import AppError from "../errors/AppError";

export type TActor = { id: string; role: Role };

/** Vendors may manage only their own shop; admins may manage any shop. */
export const assertCanManageShop = (actor: TActor, shopOwnerId: string, message: string) => {
  if (actor.role === "Admin") return;
  if (shopOwnerId !== actor.id) {
    throw new AppError(StatusCodes.FORBIDDEN, message);
  }
};
