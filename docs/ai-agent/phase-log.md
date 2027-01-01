# Phase log

## Phase 0: repository audit (branch `feat/ai-phase-0-audit`)

**Built:** the three documents in this folder, and `POST /api/ai/chat`: a LangChain agent with one read tool, `searchProducts`, streaming AI SDK UI messages to guests and logged-in users. Backend only; the storefront doesn't call it yet.

**Plan checkboxes**

- [x] Inventory of routes, APIs, roles, services, components and the current assistant: `audit.md`
- [x] Capability matrix and missing backend support: `capabilities.md`
- [x] Versions, limits, migration plan and stream contract: `architecture.md`. The checkpointer's version and API were read from the package, not run.
- [x] One-tool streaming spike: `tests/ai/`, `tests/e2e/ai.e2e.test.ts`
- [x] Decisions and blockers: `architecture.md`, and below

**Changed outside the AI module**

- `tsconfig.json`: `module` and `moduleResolution` are `node16`.
- `package.json`: six exact AI packages, and `engines.node` is `22.x`.
- `src/server.ts`: exports `config = { maxDuration: 60 }` for Vercel.
- New: `optionalAuth`, `aiLimiter`, `.env.example`.
- No migration.

**New variables:** `OPENAI_API_KEY`, `AI_MODEL`, `AI_ENABLED`, `AI_RUN_TIMEOUT_MS`. All optional.

**Not verified:** no real model was used (tests use a scripted model and a local stub of the OpenAI API), and nothing was deployed to Vercel.

**Questions for the owner**

1. What should `Product.discount` mean? It is stored but never applied.
2. Should cancelling a paid order refund the customer and restore stock? Today it does neither.

**For Phase 1**

- Start with the conversation tables (architecture, section 5); every message is standalone until then.
- Add a tool: `defineTool` in `tools/<group>/`, its output schema in `contracts/`, then the list in `registry.ts`.
- Filter blacklisted shops in the shop tools.

**Try it:** set `OPENAI_API_KEY` and `AI_MODEL`, run `npm run dev`, then

```bash
curl -N localhost:5000/api/ai/chat -H 'Content-Type: application/json' -d '{"message":"Cheapest skincare under $20"}'
```
