import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { aiServices } from "./ai.service";
import { TAiActor } from "./ai.types";
import { loadAiRuntime } from "./agent/runtime";

const actorOf = (req: Request): TAiActor =>
  // req.user is only set by verifyToken, which reads the id and role from the database.
  req.user ? { kind: "user", id: req.user.id, role: req.user.role } : { kind: "guest" };

/** Streams one assistant turn as AI SDK UI messages over server-sent events. */
const chat = catchAsync(async (req: Request, res: Response) => {
  // Stop paying for the model as soon as nobody is listening.
  const disconnected = new AbortController();
  res.once("close", () => {
    if (!res.writableFinished) disconnected.abort();
  });

  // Anything that fails up to here is an ordinary JSON error from globalErrorHandler.
  const stream = await aiServices.streamChatTurn({
    actor: actorOf(req),
    message: req.body.message,
    disconnected: disconnected.signal,
  });
  const { ai } = await loadAiRuntime();

  try {
    await ai.pipeUIMessageStreamToResponse({ response: res, stream });
  } catch (error) {
    // Headers are already sent, so this can't become a JSON error response.
    console.error("AI chat stream could not be written", error);
    res.destroy();
  }
});

export const aiController = { chat };
