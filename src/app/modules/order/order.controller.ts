import { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import Stripe from "stripe";
import config from "../../config";
import AppError from "../../errors/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { stripe } from "../../utils/stripe";
import { orderServices } from "./order.service";

const getQuote = catchAsync(async (req: Request, res: Response) => {
  const result = await orderServices.getQuoteFromDB(req.body.items, req.body.couponCode);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Order priced successfully",
    data: result,
  });
});

const checkout = catchAsync(async (req: Request, res: Response) => {
  const result = await orderServices.checkoutIntoDB(req.user.id, req.body);

  sendResponse(res, {
    status: StatusCodes.CREATED,
    message: "Checkout started: confirm the payment to place the order",
    data: result,
  });
});

const confirmPayment = catchAsync(async (req: Request, res: Response) => {
  const result = await orderServices.confirmPaymentIntoDB(req.user.id, req.body.paymentIntentId);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: result.paid ? "Order placed successfully" : "Payment is not complete",
    data: result,
  });
});

/** Stripe calls this with a signed, raw JSON body (see app.ts). */
const stripeWebhook = catchAsync(async (req: Request, res: Response) => {
  if (!config.stripe_webhook_secret) {
    throw new AppError(StatusCodes.SERVICE_UNAVAILABLE, "Stripe webhook is not configured");
  }
  const signature = req.headers["stripe-signature"];
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature as string, config.stripe_webhook_secret);
  } catch {
    throw new AppError(StatusCodes.BAD_REQUEST, "Invalid Stripe signature");
  }

  if (event.type === "payment_intent.succeeded") {
    const intent = event.data.object;
    await orderServices.fulfilPaymentIntoDB(intent.id, intent.amount_received);
  } else if (event.type === "payment_intent.canceled") {
    // Only cancellation is final. payment_intent.payment_failed (e.g. a declined card)
    // leaves the intent retryable, so those orders stay Pending.
    await orderServices.markPaymentFailedIntoDB(event.data.object.id);
  }

  res.status(StatusCodes.OK).json({ received: true });
});

const getMyOrder = catchAsync(async (req: Request, res: Response) => {
  const result = await orderServices.getMyOrderFromDB(req.user.id);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Order Retrieved successfully",
    data: result,
  });
});

const getMyShopOrder = catchAsync(async (req: Request, res: Response) => {
  const result = await orderServices.getMyShopOrderFromDB(req.user.id);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Order Retrieved successfully",
    data: result,
  });
});

const changeOrderStatus = catchAsync(async (req: Request, res: Response) => {
  const result = await orderServices.changeOrderStatusIntoDb(
    { id: req.user.id, role: req.user.role },
    req.params.id,
    req.body.status
  );

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Order Status Changed successfully",
    data: result,
  });
});

export const orderController = {
  getQuote,
  checkout,
  confirmPayment,
  stripeWebhook,
  getMyOrder,
  getMyShopOrder,
  changeOrderStatus,
};
