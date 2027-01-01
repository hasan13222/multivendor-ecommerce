import { Role } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import AppError from "../../../errors/AppError";
import { TAiActor } from "../ai.types";

export type TToolContext = { actor: TAiActor; signal?: AbortSignal };

/** What a tool call produced: `ui` goes to the browser, `model` to the language model. */
export type TToolResult = { ui: unknown; model: unknown };

/** "public" tools also work for guests; otherwise the roles that may use the tool. */
export type TToolAccess = "public" | readonly Role[];

type TToolDefinition<I extends z.ZodTypeAny, O extends z.ZodTypeAny> = {
  name: string;
  description: string;
  access: TToolAccess;
  input: I;
  output: O;
  execute: (input: z.output<I>, context: TToolContext) => Promise<z.input<O>>;
  /** A smaller view for the model. Default: the same as the browser gets. */
  toModel?: (output: z.output<O>) => unknown;
};

export type TAiTool = {
  name: string;
  description: string;
  access: TToolAccess;
  input: z.ZodTypeAny;
  run: (rawInput: unknown, context: TToolContext) => Promise<TToolResult>;
};

export const canUseTool = (access: TToolAccess, actor: TAiActor) =>
  access === "public" || (actor.kind === "user" && access.includes(actor.role));

/**
 * Builds a tool that knows nothing about LangChain. Input and output are validated, and the
 * access rule is checked again on every run. The services a tool calls must still enforce
 * ownership themselves: choosing which tools a model sees is not a security boundary.
 */
export const defineTool = <I extends z.ZodTypeAny, O extends z.ZodTypeAny>(
  definition: TToolDefinition<I, O>
): TAiTool => ({
  name: definition.name,
  description: definition.description,
  access: definition.access,
  input: definition.input,
  run: async (rawInput, context) => {
    if (!canUseTool(definition.access, context.actor)) {
      throw new AppError(StatusCodes.FORBIDDEN, "You don't have permission to do this");
    }
    const output = definition.output.parse(
      await definition.execute(definition.input.parse(rawInput), context)
    );
    return { ui: output, model: definition.toModel ? definition.toModel(output) : output };
  },
});
