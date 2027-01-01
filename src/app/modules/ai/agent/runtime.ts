/**
 * `ai` and `@ai-sdk/langchain` are ESM-only while this server compiles to CommonJS, so the
 * AI packages are loaded with a real `import()` (kept by `"module": "node16"` in tsconfig).
 * A plain `import` would compile to require(), which fails on Vercel. LangChain also ships
 * CommonJS, but is loaded the same way so that everything shares one copy of
 * @langchain/core. Loading on first use also keeps cold starts fast for other routes.
 */
const load = async () => {
  const [ai, adapter, langchain] = await Promise.all([
    import("ai"),
    import("@ai-sdk/langchain"),
    import("langchain"),
  ]);
  return { ai, adapter, langchain };
};

export type TAiRuntime = Awaited<ReturnType<typeof load>>;

let runtime: Promise<TAiRuntime> | undefined;

export const loadAiRuntime = (): Promise<TAiRuntime> => {
  runtime ??= load().catch((error) => {
    runtime = undefined; // let the next request try again
    throw error;
  });
  return runtime;
};
