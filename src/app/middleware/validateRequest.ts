import { NextFunction, Request, Response } from "express";
import { AnyZodObject } from "zod";

/**
 * Validates req.body (and req.query, if the schema has a `query` key) and replaces them
 * with the parsed result, so unknown keys are stripped and defaults/coercions applied.
 * Without the write-back, fields the schema doesn't know about would reach Prisma.
 */
export const validateRequest = (schema: AnyZodObject) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = await schema.parseAsync({ body: req.body, query: req.query });
      if ("body" in parsed) req.body = parsed.body;
      if ("query" in parsed && parsed.query !== undefined) req.query = parsed.query;
      next();
    } catch (err) {
      next(err);
    }
  };
};
