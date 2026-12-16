import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { couponServices } from "./coupon.service";
import { StatusCodes } from "http-status-codes";
import AppError from "../../errors/AppError";

const createCoupon = catchAsync(async (req: Request, res: Response) => {
  const result = await couponServices.createCouponIntoDB(req.body);

  sendResponse(res, {
    status: StatusCodes.CREATED,
    message: "Coupon Created successfully",
    data: result,
  });
});
const updateCoupon = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id;
  const result = await couponServices.updateCouponIntoDB(id, req.body);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Coupon updated successfully",
    data: result,
  });
});
const deleteCoupon = catchAsync(async (req: Request, res: Response) => {
  const id = req.params.id;
  const result = await couponServices.deleteCouponIntoDB(id);

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Coupon deleted successfully",
    data: result,
  });
});
const getCoupon = catchAsync(async (req: Request, res: Response) => {
  // The route is GET /coupon?code=X, so the code is in the query string, not the params.
  const code = req.query.code;
  if (typeof code !== "string" || code.trim() === "") {
    throw new AppError(StatusCodes.BAD_REQUEST, "Coupon code is required");
  }
  const result = await couponServices.getCouponFromDB(code.trim());

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "Coupon Retrieved successfully",
    data: result,
  });
});
const getAllCoupon = catchAsync(async (req: Request, res: Response) => {
  const result = await couponServices.getAllCouponFromDB();

  sendResponse(res, {
    status: StatusCodes.OK,
    message: "All Coupon Retrieved successfully",
    data: result,
  });
});

export const couponController = {
  createCoupon,
  updateCoupon,
  deleteCoupon,
  getCoupon,
  getAllCoupon
};
