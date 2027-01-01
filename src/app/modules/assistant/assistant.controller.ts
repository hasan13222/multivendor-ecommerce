import { pipeUIMessageStreamToResponse } from "ai";
import { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import AppError from "../../errors/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { getAssistantModel } from "./assistant.model";
import { assistantServices } from "./assistant.service";
import { assistantUsage } from "./assistant.usage";

const chat = catchAsync(async (req: Request, res: Response) => {
  const model = getAssistantModel();
  if (!model) {
    throw new AppError(StatusCodes.SERVICE_UNAVAILABLE, "The assistant is not available");
  }

  const abort = new AbortController();
  res.once("close", () => {
    if (!res.writableFinished) abort.abort();
  });

  const ticket = await assistantUsage.countRequestIntoDB(req.ip ?? "unknown");
  const stream = await assistantServices.streamReply({
    model,
    messages: req.body.messages,
    context: req.body.context,
    ticket,
    request: res.locals.assistantRequest,
    abortSignal: abort.signal,
  });
  // Not sendResponse: the reply is a stream. Once it starts, errors travel inside it.
  await pipeUIMessageStreamToResponse({ response: res, stream });
});

export const assistantController = { chat };
