import { Category } from "@prisma/client";
import { prisma } from "../../constants/prismaClient";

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
