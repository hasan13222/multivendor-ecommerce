import { Prisma } from "@prisma/client";
import { sanitizeRichText } from "../../utils/sanitizeHtml";
import { assertCanManageShop, TActor } from "../../utils/shopAccess";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";
import { StatusCodes } from "http-status-codes";
import { TMeta } from "../../utils/sendResponse";
import { MAX_PRODUCT_LIMIT, PRODUCT_SORTS } from "./product.validation";

type TProductCreateInput = Omit<Prisma.ProductUncheckedCreateInput, "id">;
type TProductUpdateInput = Omit<Prisma.ProductUncheckedUpdateInput, "id" | "shopId">;

const withCleanHtml = <T extends { long_description?: unknown }>(payload: T): T =>
  typeof payload.long_description === "string"
    ? { ...payload, long_description: sanitizeRichText(payload.long_description) }
    : payload;

const createProductIntoDB = async (actor: TActor, payload: TProductCreateInput) => {
  const shop = await prisma.shop.findFirst({ where: { id: payload.shopId, status: "White" } });
  if (!shop) {
    throw new AppError(StatusCodes.NOT_FOUND, "Shop not found or blacklisted");
  }
  assertCanManageShop(actor, shop.userId, "You can only add products to your own shop");

  const result = await prisma.product.create({ data: withCleanHtml(payload) });
  return result;
};

const findManageableProduct = async (actor: TActor, id: string, message: string) => {
  const product = await prisma.product.findFirst({
    where: { id, shop: { status: "White" } },
    include: { shop: true },
  });
  if (!product) {
    throw new AppError(StatusCodes.NOT_FOUND, "Product not found");
  }
  assertCanManageShop(actor, product.shop.userId, message);
  return product;
};

const updateProductIntoDB = async (actor: TActor, id: string, payload: TProductUpdateInput) => {
  await findManageableProduct(actor, id, "You are not allowed to update other vendor product");
  const result = await prisma.product.update({
    where: { id },
    data: withCleanHtml(payload),
  });
  return result;
};

const deleteProductIntoDB = async (actor: TActor, id: string) => {
  await findManageableProduct(actor, id, "You are not allowed to delete other vendor product");
  const result = await prisma.product.delete({
    where: { id },
  });
  return result;
};

// Already parsed and bounded by productValidations.productListQuerySchema.
export type TProductQuery = {
  searchTerm?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: (typeof PRODUCT_SORTS)[number];
  limit?: number;
  page?: number;
};

// Every order ends on id so pages never repeat or skip products that tie.
const productListOrder = (
  sort: TProductQuery["sort"]
): Prisma.ProductOrderByWithRelationInput[] => {
  switch (sort) {
    case "price_asc":
      return [{ price: "asc" }, { id: "asc" }];
    case "price_desc":
      return [{ price: "desc" }, { id: "asc" }];
    default:
      return [{ shop: { followedShop: { _count: "desc" } } }, { id: "asc" }];
  }
};

const DEFAULT_LIMIT = MAX_PRODUCT_LIMIT;

const getAllProductFromDB = async (params: TProductQuery) => {
  const filterCondition: Prisma.ProductWhereInput[] = [{shop: {status: "White"}}];
  const searchFields = ["name", "description", "code"];

  if (params.searchTerm) {
    const conditionItems: Prisma.ProductWhereInput[] = searchFields.map((field) => {
      return {
        [field]: {
          contains: params.searchTerm,
          mode: Prisma.QueryMode.insensitive,
        },
      };
    });

    filterCondition.push({ OR: conditionItems });
  }

  if (params.minPrice !== undefined) {
    filterCondition.push({ price: { gte: params.minPrice } });
  }
  if (params.maxPrice !== undefined) {
    filterCondition.push({ price: { lte: params.maxPrice } });
  }
  if (params.category) {
    filterCondition.push({
      category: {
        name: params.category,
      },
    });
  }

  const totalProducts = await prisma.product.count({where: {AND: filterCondition}})
  const limit = params.limit ?? DEFAULT_LIMIT;
  const page = params.page ?? 1;

  const result = await prisma.product.findMany({
    where: { AND: filterCondition },
    include: {
      category: true,
      Reviews: {
        select: {
          rating: true,
        },
      },
    },
    take: limit,
    skip: (page - 1) * limit,
    orderBy: productListOrder(params.sort),
  });

  const meta: TMeta = { page, total: totalProducts, limit };
  return { result, meta };
};
const getShopProductFromDB = async (shopId: string, params: Pick<TProductQuery, "limit">) => {
  const result = await prisma.product.findMany({
    where: { shopId, shop: { status: "White" } },
    include: {
      category: true,
      Reviews: {
        select: {
          rating: true,
        },
      },
    },
    take: params.limit ?? DEFAULT_LIMIT,
  });
  return result;
};
const getCartProductFromDB = async (ids: string[]) => {
  const result = await prisma.product.findMany({
    where: { id: { in: ids }, shop: { status: "White" } },
  });
  return result;
};

const getSingleProductFromDB = async (id: string) => {
  const result = await prisma.product.findFirst({
    where: { id, shop: { status: "White" } },
    include: {
      category: true,
      shop: true,
      Reviews: {
        select: {
          rating: true,
        },
      },
    },
  });
  if (!result) {
    throw new AppError(StatusCodes.NOT_FOUND, "Product not found");
  }
  return result;
};

export const productServices = {
  createProductIntoDB,
  updateProductIntoDB,
  deleteProductIntoDB,
  getAllProductFromDB,
  getShopProductFromDB,
  getSingleProductFromDB,
  getCartProductFromDB,
};
