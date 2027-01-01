export type TChunk = { type: string; [key: string]: unknown };

/** Parses a raw server-sent-event body the way a browser would, and checks it was terminated. */
export const parseSse = (body: string): TChunk[] => {
  const events = body
    .split("\n\n")
    .filter(Boolean)
    .map((event) => event.replace(/^data: /, ""));
  if (events.pop() !== "[DONE]") throw new Error(`Stream did not end with [DONE]: ${body}`);
  return events.map((event) => JSON.parse(event) as TChunk);
};

export const textOf = (chunks: TChunk[]) =>
  chunks
    .filter((chunk) => chunk.type === "text-delta")
    .map((chunk) => chunk.delta)
    .join("");
