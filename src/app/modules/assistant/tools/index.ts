import { clientTools } from "./client";
import { serverTools } from "./server";

export const assistantTools = { ...serverTools, ...clientTools };
