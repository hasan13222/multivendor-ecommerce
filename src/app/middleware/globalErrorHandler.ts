import { ErrorRequestHandler } from "express";
import { StatusCodes } from "http-status-codes";
import { Prisma } from "@prisma/client";
import { JsonWebTokenError } from "jsonwebtoken";
import { ZodError } from "zod";
import config from "../config";
import AppError from "../errors/AppError";

type TErrorSource = {
  path: string | number;
  message: string;
}[];

type TMappedError = { statusCode: number; message: string; errorSources: TErrorSource };

function handleZodError(err: ZodError): TMappedError {
  return {
    // A bad request body is the client's fault: 400, not 500. ZodError's own message is raw JSON.
    statusCode: StatusCodes.BAD_REQUEST,
    message: "Validation error",
    errorSources: err.issues.map((issue) => ({
      path: issue?.path[issue.path.length - 1],
      message: issue.message,
    })),
  };
}

/** Turns the Prisma errors a client can cause into 4xx answers without leaking query details. */
function handlePrismaError(err: Prisma.PrismaClientKnownRequestError): TMappedError | null {
  const target = (err.meta?.target as string[] | string | undefined) ?? "";
  const field = Array.isArray(target) ? target.join(", ") : target;
  switch (err.code) {
    case "P2002":
      return {
        statusCode: StatusCodes.CONFLICT,
        message: field ? `A record with this ${field} already exists` : "This record already exists",
        errorSources: [{ path: field, message: "Must be unique" }],
      };
    case "P2025":
      return {
        statusCode: StatusCodes.NOT_FOUND,
        message: "The requested record was not found",
        errorSources: [{ path: "", message: "Not found" }],
      };
    case "P2003":
      return {
        statusCode: StatusCodes.CONFLICT,
        message: "This record is still referenced by other records, or refers to one that doesn't exist",
        errorSources: [{ path: String(err.meta?.field_name ?? ""), message: "Invalid reference" }],
      };
    default:
      return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const globalErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  let mapped: TMappedError | null = null;

  if (err instanceof ZodError) {
    mapped = handleZodError(err);
  } else if (err instanceof AppError) {
    mapped = { statusCode: err.statusCode, message: err.message, errorSources: [{ path: "", message: err.message }] };
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    mapped = handlePrismaError(err);
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    // A malformed id or value that slipped past validation.
    mapped = {
      statusCode: StatusCodes.BAD_REQUEST,
      message: "Invalid request data",
      errorSources: [{ path: "", message: "Invalid request data" }],
    };
  } else if (err instanceof JsonWebTokenError) {
    // Includes TokenExpiredError.
    mapped = {
      statusCode: StatusCodes.UNAUTHORIZED,
      message: "Your session has expired or is invalid",
      errorSources: [{ path: "", message: "Invalid token" }],
    };
  } else if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") {
    // body-parser errors carry their own 4xx status.
    mapped = { statusCode: err.status, message: err.message, errorSources: [{ path: "", message: err.message }] };
  }

  const isDev = config.node_env === "Development";
  if (!mapped) {
    // Unexpected: log it, and don't send internals to the client outside development.
    console.error(err);
    mapped = {
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      message: isDev ? err?.message || "Something went wrong" : "Something went wrong",
      errorSources: [{ path: "", message: "Something went wrong" }],
    };
  }

  return res.status(mapped.statusCode).json({
    success: false,
    message: mapped.message,
    errorSources: mapped.errorSources,
    stack: isDev ? err?.stack : null,
  });
};
