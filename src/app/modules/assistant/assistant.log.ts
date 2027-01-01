import { randomUUID } from "crypto";
import { NextFunction, Request, Response } from "express";

export type TAssistantOutcome =
  | "completed"
  | "cancelled"
  | "timeout"
  | "failed"
  | "invalid"
  | "limited"
  | "not_configured";

export type TAssistantRequest = {
  id: string;
  startedAt: number;
  tools: string[];
  inputTokens: number;
  outputTokens: number;
  /** Set once a reply has started; before that the status code tells the outcome. */
  outcome?: TAssistantOutcome;
};

const outcomeOf = (status: number): TAssistantOutcome => {
  if (status === 400 || status === 413) return "invalid";
  if (status === 429) return "limited";
  if (status === 503) return "not_configured";
  return "failed";
};

/**
 * Writes one line per chat request when its response closes. Only these fields: never message
 * text, tool arguments, tokens of the user or the address.
 */
export const logAssistantRequest = (req: Request, res: Response, next: NextFunction) => {
  const request: TAssistantRequest = {
    id: randomUUID(),
    startedAt: Date.now(),
    tools: [],
    inputTokens: 0,
    outputTokens: 0,
  };
  res.locals.assistantRequest = request;
  res.once("close", () => {
    const { id, startedAt, tools, inputTokens, outputTokens } = request;
    // A closed response that never finished is a disconnect, whatever its status says.
    const outcome = res.writableFinished ? (request.outcome ?? outcomeOf(res.statusCode)) : "cancelled";
    const line = { id, outcome, durationMs: Date.now() - startedAt, tools, inputTokens, outputTokens };
    console.log(`assistant ${JSON.stringify(line)}`);
  });
  next();
};
