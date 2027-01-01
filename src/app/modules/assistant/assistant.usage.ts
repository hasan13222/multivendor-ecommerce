import { createHmac } from "crypto";
import { StatusCodes } from "http-status-codes";
import config from "../../config";
import { prisma } from "../../constants/prismaClient";
import AppError from "../../errors/AppError";
import { ASSISTANT_LIMITS } from "./assistant.limits";

const TOTAL = "total";
const DAY_MS = 24 * 60 * 60 * 1000;

/** The visitor's address is only ever stored as this keyed hash. */
const visitorScope = (address: string) =>
  createHmac("sha256", config.access_token_secret as string).update(`assistant-usage:${address}`).digest("hex");

/** Midnight UTC of today. */
const today = () => new Date(Math.floor(Date.now() / DAY_MS) * DAY_MS);

export type TUsageTicket = { day: Date; scopes: string[] };

/**
 * Counts one request against the visitor's and the site's daily allowance, or throws 429.
 * The counters are rows, so the limits hold across server instances; each upsert locks its
 * row until the transaction ends, so parallel requests can't slip past a limit, and a refused
 * request rolls back and uses up nothing.
 */
const countRequestIntoDB = async (address: string): Promise<TUsageTicket> => {
  const day = today();
  const visitor = visitorScope(address);

  const siteRequests = await prisma.$transaction(async (tx) => {
    const increment = async (scope: string, limit: number) => {
      const [{ requests }] = await tx.$queryRaw<{ requests: number }[]>`
        INSERT INTO "AssistantUsage" ("day", "scope", "requests") VALUES (${day}::date, ${scope}, 1)
        ON CONFLICT ("day", "scope") DO UPDATE SET "requests" = "AssistantUsage"."requests" + 1
        RETURNING "requests"`;
      if (requests > limit) {
        throw new AppError(StatusCodes.TOO_MANY_REQUESTS, "The assistant's limit for today has been reached");
      }
      return requests;
    };
    await increment(visitor, config.assistant_daily_limit_per_visitor);
    return increment(TOTAL, config.assistant_daily_limit_total);
  });

  if (siteRequests === 1) {
    const oldest = new Date(day.getTime() - ASSISTANT_LIMITS.usageRetentionDays * DAY_MS);
    await prisma.assistantUsage.deleteMany({ where: { day: { lt: oldest } } });
  }
  return { day, scopes: [visitor, TOTAL] };
};

const recordTokensIntoDB = async (ticket: TUsageTicket, inputTokens: number, outputTokens: number) => {
  await prisma.assistantUsage.updateMany({
    where: { day: ticket.day, scope: { in: ticket.scopes } },
    data: { inputTokens: { increment: inputTokens }, outputTokens: { increment: outputTokens } },
  });
};

export const assistantUsage = { countRequestIntoDB, recordTokensIntoDB };
