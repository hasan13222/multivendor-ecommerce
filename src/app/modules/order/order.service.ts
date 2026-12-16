import { OrderStatus, PaymentStatus, Role } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";
import { stripe } from "../../utils/stripe";
import { priceCart, splitByShop, TCartItemInput, TQuote } from "./order.pricing";

const toQuoteResponse = (quote: TQuote) => ({
  items: quote.lines.map(({ productId, name, qty, price }) => ({ productId, name, qty, price })),
  subtotal: quote.subtotalCents / 100,
  vat: quote.vatCents / 100,
  discount: quote.discountCents / 100,
  total: quote.totalCents / 100,
  couponCode: quote.couponCode,
});

/** Prices a cart without charging, so the checkout page can show server-computed totals. */
const getQuoteFromDB = async (items: TCartItemInput[], couponCode?: string) => {
  const quote = await priceCart(items, couponCode);
  return toQuoteResponse(quote);
};

type TCheckoutInput = {
  items: TCartItemInput[];
  couponCode?: string;
  shipping?: { name: string; phone?: string; city?: string; address?: string };
};

/**
 * Prices the cart on the server, creates a Stripe PaymentIntent for that amount, and
 * records the orders as Pending. They become Paid (with stock and transactions updated)
 * only when Stripe confirms the payment: see fulfilPaymentIntoDB.
 */
const checkoutIntoDB = async (userId: string, input: TCheckoutInput) => {
  const quote = await priceCart(input.items, input.couponCode);

  const intent = await stripe.paymentIntents.create({
    amount: quote.totalCents,
    currency: "usd",
    payment_method_types: ["card"],
    description: `Order of ${quote.lines.length} product(s)`,
    metadata: { userId, couponCode: quote.couponCode ?? "" },
    ...(input.shipping && {
      shipping: {
        name: input.shipping.name,
        phone: input.shipping.phone,
        address: { line1: input.shipping.address, city: input.shipping.city },
      },
    }),
  });

  try {
    await prisma.order.createMany({
      data: quote.lines.map((line) => ({
        userId,
        productId: line.productId,
        qty: line.qty,
        price: line.price,
        paymentStatus: "Pending" as const,
        paymentIntentId: intent.id,
      })),
    });
  } catch (error) {
    // Don't leave a chargeable intent behind with no orders.
    await stripe.paymentIntents.cancel(intent.id).catch(() => undefined);
    throw error;
  }

  return { clientSecret: intent.client_secret, paymentIntentId: intent.id, ...toQuoteResponse(quote) };
};

/**
 * Marks a payment's orders Paid, takes the stock and records one transaction per shop.
 * Idempotent: the webhook and the client's confirm call may both arrive, in any order.
 */
const fulfilPaymentIntoDB = async (paymentIntentId: string, amountReceivedCents: number) => {
  return prisma.$transaction(async (tx) => {
    // Failed orders are included too: Stripe's word that the intent succeeded wins.
    const unpaid = { in: ["Pending", "Failed"] as PaymentStatus[] };
    const orders = await tx.order.findMany({
      where: { paymentIntentId, paymentStatus: unpaid },
      include: { product: { select: { shopId: true } } },
    });
    if (orders.length === 0) return { fulfilled: false };

    // The conditional update makes a concurrent second fulfilment a no-op.
    const claimed = await tx.order.updateMany({
      where: { paymentIntentId, paymentStatus: unpaid },
      data: { paymentStatus: "Paid" },
    });
    if (claimed.count === 0) return { fulfilled: false };

    for (const order of orders) {
      const taken = await tx.product.updateMany({
        where: { id: order.productId, stock: { gte: order.qty } },
        data: { stock: { decrement: order.qty } },
      });
      if (taken.count === 0) {
        // Paid but sold out in the meantime: don't go negative, flag it for the vendor.
        await tx.product.update({ where: { id: order.productId }, data: { stock: 0 } });
        console.warn(`Oversold product ${order.productId} on payment ${paymentIntentId}`);
      }
    }

    const shares = splitByShop(
      orders.map((o) => ({ shopId: o.product.shopId, price: o.price ?? 0, qty: o.qty })),
      amountReceivedCents
    );
    await tx.transaction.createMany({
      data: shares.map((share) => ({
        userId: orders[0].userId,
        shopId: share.shopId,
        // Transaction.amount is stored in whole dollars.
        amount: Math.round(share.cents / 100),
        paymentIntentId,
      })),
      skipDuplicates: true,
    });

    return { fulfilled: true };
  });
};

const markPaymentFailedIntoDB = async (paymentIntentId: string) => {
  const result = await prisma.order.updateMany({
    where: { paymentIntentId, paymentStatus: "Pending" },
    data: { paymentStatus: "Failed" },
  });
  return result;
};

/**
 * Called by the client right after Stripe confirms the card. Asks Stripe for the real
 * status (the client's word is not trusted) and fulfils the orders if it succeeded.
 * The webhook does the same, so this only makes the result visible sooner.
 */
const confirmPaymentIntoDB = async (userId: string, paymentIntentId: string) => {
  const own = await prisma.order.findFirst({ where: { paymentIntentId, userId } });
  if (!own) {
    throw new AppError(StatusCodes.NOT_FOUND, "Payment not found");
  }

  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (intent.status === "succeeded") {
    await fulfilPaymentIntoDB(intent.id, intent.amount_received);
    return { status: intent.status, paid: true };
  }
  if (intent.status === "canceled") {
    await markPaymentFailedIntoDB(intent.id);
  }
  return { status: intent.status, paid: false };
};

// Only paid orders count: abandoned or failed checkouts stay out of order lists.
const getMyOrderFromDB = async (userId: string) => {
  const result = await prisma.order.findMany({
    where: { userId, paymentStatus: "Paid" },
    include: { product: true },
    orderBy: { createdAt: "desc" },
  });
  return result;
};

const getMyShopOrderFromDB = async (userId: string) => {
  const result = await prisma.order.findMany({
    where: { paymentStatus: "Paid", product: { shop: { userId } } },
    include: { product: true },
    orderBy: { createdAt: "desc" },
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
  const order = await prisma.order.findFirst({
    where: { id, paymentStatus: "Paid" },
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
  getQuoteFromDB,
  checkoutIntoDB,
  confirmPaymentIntoDB,
  fulfilPaymentIntoDB,
  markPaymentFailedIntoDB,
  getMyOrderFromDB,
  getMyShopOrderFromDB,
  changeOrderStatusIntoDb,
};
