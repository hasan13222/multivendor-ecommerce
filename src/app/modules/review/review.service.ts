import { StatusCodes } from "http-status-codes";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";

type TCreateReviewInput = { productId: string; orderId: string; rating: number; description: string };

/** One review per order, only by its buyer, only once it was paid for and delivered. */
const createReviewIntoDB = async (userId: string, payload: TCreateReviewInput) => {
  const order = await prisma.order.findFirst({
    where: {
      id: payload.orderId,
      userId,
      productId: payload.productId,
      paymentStatus: "Paid",
      status: "Delivered",
    },
  });
  if (!order) {
    throw new AppError(StatusCodes.FORBIDDEN, "You can only review products you bought and received");
  }

  // A second review for the same order hits Review.orderId's unique index: 409.
  const result = await prisma.review.create({ data: { ...payload, userId } });
  return result;
};

const getProductReviewFromDB = async (productId: string) => {
  const result = await prisma.review.findMany({
    where: { productId: productId },
    include: {
      user: {
        select: {
          name: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return result;
};

export const reviewServices = {
  createReviewIntoDB,
  getProductReviewFromDB,
};
