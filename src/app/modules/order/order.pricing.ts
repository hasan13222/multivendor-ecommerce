import { StatusCodes } from "http-status-codes";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";

export const VAT_RATE = 0.15;
/** Stripe refuses USD charges under 50 cents. */
export const MIN_CHARGE_CENTS = 50;

export type TCartItemInput = { productId: string; qty: number };

export type TQuoteLine = {
  productId: string;
  shopId: string;
  name: string;
  qty: number;
  /** Unit price in whole dollars, as stored on Product. */
  price: number;
};

export type TQuote = {
  lines: TQuoteLine[];
  subtotalCents: number;
  vatCents: number;
  discountCents: number;
  totalCents: number;
  couponCode: string | null;
};

/**
 * Prices a cart from the database. The client never sends prices or totals: everything
 * here comes from current product prices, VAT and the coupon, in integer cents.
 */
export const priceCart = async (items: TCartItemInput[], couponCode?: string): Promise<TQuote> => {
  // Merge repeated products so stock is checked against the combined quantity.
  const qtyById = new Map<string, number>();
  for (const item of items) {
    qtyById.set(item.productId, (qtyById.get(item.productId) ?? 0) + item.qty);
  }

  const products = await prisma.product.findMany({
    where: { id: { in: [...qtyById.keys()] }, shop: { status: "White" } },
  });
  if (products.length !== qtyById.size) {
    throw new AppError(StatusCodes.NOT_FOUND, "Some products in your cart are no longer available");
  }

  const lines: TQuoteLine[] = products.map((product) => {
    const qty = qtyById.get(product.id) as number;
    if (product.stock < qty) {
      throw new AppError(
        StatusCodes.CONFLICT,
        `Only ${product.stock} left of "${product.name}"`
      );
    }
    return { productId: product.id, shopId: product.shopId, name: product.name, qty, price: product.price };
  });

  const subtotalCents = lines.reduce((sum, line) => sum + line.price * 100 * line.qty, 0);
  const vatCents = Math.round(subtotalCents * VAT_RATE);

  let discountCents = 0;
  let appliedCode: string | null = null;
  if (couponCode) {
    const coupon = await prisma.coupon.findFirst({ where: { code: couponCode, status: "Active" } });
    if (!coupon) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Coupon code is not valid");
    }
    // A coupon can't take the charge below Stripe's minimum.
    const maxDiscount = Math.max(0, subtotalCents + vatCents - MIN_CHARGE_CENTS);
    discountCents = Math.min(coupon.discount * 100, maxDiscount);
    appliedCode = coupon.code;
  }

  const totalCents = subtotalCents + vatCents - discountCents;
  if (totalCents < MIN_CHARGE_CENTS) {
    throw new AppError(StatusCodes.BAD_REQUEST, "Order total is below the minimum charge");
  }

  return { lines, subtotalCents, vatCents, discountCents, totalCents, couponCode: appliedCode };
};

/** Splits a paid total across shops in proportion to each shop's subtotal (in cents). */
export const splitByShop = (lines: { shopId: string; price: number; qty: number }[], totalCents: number) => {
  const subtotalByShop = new Map<string, number>();
  for (const line of lines) {
    subtotalByShop.set(line.shopId, (subtotalByShop.get(line.shopId) ?? 0) + line.price * 100 * line.qty);
  }
  const subtotal = [...subtotalByShop.values()].reduce((a, b) => a + b, 0);
  const shops = [...subtotalByShop.entries()];
  let allocated = 0;
  return shops.map(([shopId, shopSubtotal], index) => {
    // The last shop takes the rounding remainder so the parts add up to the total.
    const cents =
      index === shops.length - 1
        ? totalCents - allocated
        : Math.round((totalCents * shopSubtotal) / subtotal);
    allocated += cents;
    return { shopId, cents };
  });
};
