import { TAiActor } from "../ai.types";
import { canUseTool, TAiTool } from "./defineTool";
import { searchProducts } from "./public/searchProducts";

const ALL_TOOLS: readonly TAiTool[] = [searchProducts];

/** The tools this person may use. Guests only get public ones. */
export const getAllowedTools = (actor: TAiActor): TAiTool[] =>
  ALL_TOOLS.filter((tool) => canUseTool(tool.access, actor));
