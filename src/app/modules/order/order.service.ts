import { OrderStatus, Prisma, Role } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import AppError from "../../errors/AppError";
import { prisma } from "../../constants/prismaClient";

const createOrderIntoDB = async (payload: Prisma.OrderCreateManyInput[]) => {
  const result = await prisma.order.createMany({ data: payload });
  return result;
};

type TCreateTransactionInput = {
  productId: string;
  userId: string;
  amount: number;
};

const createTransactionIntoDB = async (payload: TCreateTransactionInput) => {
  const shop = await prisma.product.findFirstOrThrow({
    where: { id: payload.productId },
  });
  const newTr = { amount: payload.amount, userId: payload.userId };
  const result = await prisma.transaction.create({
    data: { ...newTr, shopId: shop?.shopId },
  });
  return result;
};
const getMyOrderFromDB = async (userId: string) => {
  const result = await prisma.order.findMany({
    where: { userId: userId },
    include: { product: true },
    orderBy: {
      createdAt: "desc"
    }
  });
  return result;
};
const getMyShopOrderFromDB = async (userId: string) => {
  const result = await prisma.order.findMany({
    where: {
      product: {
        shop: {
          userId: userId,
        },
      },
    },
    include: {
      product: true,
    },
    orderBy: {
      createdAt: "desc"
    }
  });
  return result;
};

/**
 * Only orders still Processing can change. The vendor who owns the product's shop may mark
 * it Delivered or Cancelled; the customer who placed it may only cancel it.
 */
const changeOrderStatusIntoDb = async (
  user: { id: string; role: Role },
  id: string,
  status: OrderStatus
) => {
  const order = await prisma.order.findUnique({
    where: { id },
    include: { product: { select: { shop: { select: { userId: true } } } } },
  });
  if (!order) {
    throw new AppError(StatusCodes.NOT_FOUND, "Order not found");
  }

  const isShopOwner = user.role === "Vendor" && order.product.shop.userId === user.id;
  const isBuyer = order.userId === user.id;
  const allowed =
    (isShopOwner && (status === "Delivered" || status === "Cancelled")) ||
    (isBuyer && status === "Cancelled");
  if (!allowed) {
    throw new AppError(StatusCodes.FORBIDDEN, "You are not allowed to change this order");
  }
  if (order.status !== "Processing") {
    throw new AppError(StatusCodes.CONFLICT, `This order is already ${order.status}`);
  }

  const result = await prisma.order.update({ where: { id }, data: { status } });
  return result;
};

export const orderServices = {
  createOrderIntoDB,
  getMyOrderFromDB,
  getMyShopOrderFromDB,
  createTransactionIntoDB,
  changeOrderStatusIntoDb,
};
