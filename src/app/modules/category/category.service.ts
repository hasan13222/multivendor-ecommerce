import { Category } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";

type TCategoryPayload = Pick<Category, "name"> & { image?: string | null };

// validateRequest doesn't strip unknown keys, so only known fields are passed to Prisma.
const createCategoryIntoDB = async (payload: TCategoryPayload) => {
  const result = await prisma.category.create({
    data: { name: payload.name, image: payload.image },
  });
  return result;
};
const updateCategoryIntoDB = async (id: string, payload: Partial<TCategoryPayload>) => {
  const result = await prisma.category.update({
    where: { id },
    data: { name: payload.name, image: payload.image },
  });
  return result;
};
const deleteCategoryIntoDB = async (id: string) => {
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { Product: true } } },
  });
  if (!category) {
    throw new AppError(StatusCodes.NOT_FOUND, "Category not found");
  }
  // Products require a category, so deleting one in use would hit Product_categoryId_fkey.
  const productCount = category._count.Product;
  if (productCount > 0) {
    throw new AppError(
      StatusCodes.CONFLICT,
      `Cannot delete "${category.name}": ${productCount} product${productCount === 1 ? " still uses" : "s still use"} this category. Move or delete them first.`,
    );
  }
  const result = await prisma.category.delete({ where: { id } });
  return result;
};
const getAllCategoryFromDB = async () => {
  const result = await prisma.category.findMany();
  return result;
};

export const categoryServices = {
  createCategoryIntoDB,
  updateCategoryIntoDB,
  deleteCategoryIntoDB,
  getAllCategoryFromDB,
};
