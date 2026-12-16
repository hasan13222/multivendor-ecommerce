import { StatusCodes } from "http-status-codes";
import AppError from "../../errors/AppError";
import { assertCanManageShop, TActor } from "../../utils/shopAccess";
import { prisma } from "../../constants/prismaClient";

const getAllTransactionFromDB = async () => {
  const result = await prisma.transaction.findMany({
    orderBy: {
      createdAt: "desc"
    }
  });
  return result;
};

const getMyTransactionFromDB = async (userId: string) => {
  const result = await prisma.transaction.findMany({
    where: { userId: userId }, 
    orderBy: {
      createdAt: "desc"
    }
  });
  return result;
};

/** Only the vendor who owns the shop (or an admin) may see its transactions. */
const getMyShopTransactionFromDB = async (actor: TActor, shopId: string) => {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    throw new AppError(StatusCodes.NOT_FOUND, "Shop not found");
  }
  assertCanManageShop(actor, shop.userId, "You can only see your own shop's transactions");

  const result = await prisma.transaction.findMany({
    where: {
      shopId: shopId,
    },
    orderBy: {
      createdAt: "desc"
    }
  });
  return result;
};

export const transactionServices = {
  getAllTransactionFromDB,
  getMyTransactionFromDB,
  getMyShopTransactionFromDB,
};
