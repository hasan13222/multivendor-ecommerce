import { Order, Prisma } from "@prisma/client";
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

const changeOrderStatusIntoDb = async (id: string, payload: Order) => {
  const result = await prisma.order.update({ where: { id }, data: payload });
  return result;
};

export const orderServices = {
  createOrderIntoDB,
  getMyOrderFromDB,
  getMyShopOrderFromDB,
  createTransactionIntoDB,
  changeOrderStatusIntoDb,
};
