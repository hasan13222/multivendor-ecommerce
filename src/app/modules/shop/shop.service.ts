import { Prisma, ShopStatus } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";
import { assertCanManageShop, TActor } from "../../utils/shopAccess";

type TShopInput = { name: string; logo?: string; description?: string };

// Follower counts, not follower ids: who follows a shop is nobody else's business.
const shopCounts = { _count: { select: { Product: true, followedShop: true } } } as const;

/** A vendor has one shop. */
const createShopIntoDB = async (userId: string, payload: TShopInput) => {
  const existing = await prisma.shop.findFirst({ where: { userId } });
  if (existing) {
    throw new AppError(StatusCodes.CONFLICT, "You already have a shop");
  }
  const result = await prisma.shop.create({ data: { ...payload, userId } });
  return result;
};

const getAllShopFromDB = async () => {
  const result = await prisma.shop.findMany({ include: shopCounts });
  return result;
};

/** Shops customers may be shown: blacklisted ones are left out. Most followed first. */
const searchShopFromDB = async (params: { searchTerm?: string; limit: number }) => {
  const where: Prisma.ShopWhereInput = { status: "White" };
  if (params.searchTerm) {
    const contains = { contains: params.searchTerm, mode: Prisma.QueryMode.insensitive };
    where.OR = [{ name: contains }, { description: contains }];
  }
  const [total, result] = await Promise.all([
    prisma.shop.count({ where }),
    prisma.shop.findMany({
      where,
      include: shopCounts,
      take: params.limit,
      orderBy: [{ followedShop: { _count: "desc" } }, { id: "asc" }],
    }),
  ]);
  return { result, total };
};

const getMyShopFromDB = async (userId: string) => {
  const result = await prisma.shop.findFirst({
    where: { userId },
    include: shopCounts,
  });
  return result;
};

const getSingleShopFromDB = async (id: string) => {
  const result = await prisma.shop.findUnique({
    where: { id },
    include: shopCounts,
  });
  if (!result) {
    throw new AppError(StatusCodes.NOT_FOUND, "Shop not found");
  }
  return result;
};

const findManageableShop = async (actor: TActor, shopId: string, message: string) => {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    throw new AppError(StatusCodes.NOT_FOUND, "Shop not found");
  }
  assertCanManageShop(actor, shop.userId, message);
  return shop;
};

const updateShopIntoDB = async (actor: TActor, shopId: string, payload: Partial<TShopInput>) => {
  const shop = await findManageableShop(actor, shopId, "You can not update other vendor shop");
  if (shop.status !== "White" && actor.role !== "Admin") {
    throw new AppError(StatusCodes.FORBIDDEN, "This shop is blacklisted");
  }

  const result = await prisma.shop.update({
    where: { id: shopId },
    data: payload,
  });
  return result;
};

const deleteShopFromDB = async (actor: TActor, shopId: string) => {
  await findManageableShop(actor, shopId, "You can not delete other vendor shop");

  const products = await prisma.product.count({ where: { shopId } });
  if (products > 0) {
    throw new AppError(
      StatusCodes.CONFLICT,
      `This shop still has ${products} product${products === 1 ? "" : "s"}. Delete them first.`
    );
  }

  // Followers go with the shop; transactions are financial history and block deletion (409).
  const [, result] = await prisma.$transaction([
    prisma.followedShop.deleteMany({ where: { shopId } }),
    prisma.shop.delete({ where: { id: shopId } }),
  ]);
  return result;
};

/** Following twice is a no-op, not an error. */
const followShopIntoDB = async (userId: string, shopId: string) => {
  const result = await prisma.followedShop.upsert({
    where: { userId_shopId: { userId, shopId } },
    create: { userId, shopId },
    update: {},
  });
  return result;
};

const changeShopStatusIntoDb = async (status: ShopStatus, shopId: string) => {
  const result = await prisma.shop.update({
    where: { id: shopId },
    data: { status },
  });
  return result;
};

const unfollowShopIntoDB = async (userId: string, shopId: string) => {
  const result = await prisma.followedShop.deleteMany({
    where: { userId, shopId },
  });
  return result;
};

const checkShopFollowIntoDB = async (userId: string, shopId: string) => {
  const result = await prisma.followedShop.findFirst({
    where: { userId, shopId },
  });
  return result;
};

export const shopServices = {
  createShopIntoDB,
  getAllShopFromDB,
  searchShopFromDB,
  getMyShopFromDB,
  getSingleShopFromDB,
  updateShopIntoDB,
  deleteShopFromDB,
  followShopIntoDB,
  unfollowShopIntoDB,
  checkShopFollowIntoDB,
  changeShopStatusIntoDb,
};
