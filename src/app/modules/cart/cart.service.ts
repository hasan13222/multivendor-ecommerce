import { StatusCodes } from "http-status-codes";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";

type TCreateCartInput = { productId: string; qty: number };

/** Adds the product to the user's cart, or bumps its quantity if it's already there. */
const createCartIntoDB = async (userId: string, payload: TCreateCartInput) => {
  const result = await prisma.cart.upsert({
    where: { userId_productId: { userId, productId: payload.productId } },
    create: { userId, productId: payload.productId, qty: payload.qty },
    update: { qty: { increment: payload.qty } },
  });
  return result;
};

const findOwnCartItem = async (userId: string, id: string) => {
  const item = await prisma.cart.findFirst({ where: { id, userId } });
  if (!item) {
    throw new AppError(StatusCodes.NOT_FOUND, "Cart item not found");
  }
  return item;
};

const updateCartIntoDB = async (userId: string, id: string, payload: { qty: number }) => {
  await findOwnCartItem(userId, id);
  const result = await prisma.cart.update({ where: { id }, data: { qty: payload.qty } });
  return result;
};

const deleteCartIntoDB = async (userId: string, id: string) => {
  await findOwnCartItem(userId, id);
  const result = await prisma.cart.delete({ where: { id } });
  return result;
};

const getMyCartFromDB = async (userId: string) => {
  const result = await prisma.cart.findMany({ where: { userId } });
  return result;
};

export const cartServices = {
  createCartIntoDB,
  updateCartIntoDB,
  deleteCartIntoDB,
  getMyCartFromDB,
};
