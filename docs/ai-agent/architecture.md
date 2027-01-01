# AI agent architecture

Decisions for all phases. Change one only with a note in `phase-log.md`. Items marked **built** exist since Phase 0; the rest are instructions for the phase named.

## 1. Packages

Exact versions, in `package.json`. Node 22 is required by `ai` and `@langchain/openai`, and is now set in `engines`, which also selects it on Vercel.

| Package | Version | Where | Note |
|---|---|---|---|
| ai | 7.1.23 | BE, FE | ESM-only. Peer: zod ^3.25.76 or ^4.1.8 |
| @ai-sdk/langchain | 3.0.214 | BE | ESM-only |
| langchain | 1.6.16 | BE | |
| @langchain/core | 1.5.7 | BE | one copy only; check `npm ls @langchain/core` |
| @langchain/langgraph | 1.8.2 | BE | |
| @langchain/openai | 1.9.1 | BE | the only provider |
| @langchain/langgraph-checkpoint-postgres | 1.3.0 | BE, Phase 4 | not installed yet. Brings `pg` |
| @ai-sdk/react | 4.0.219 | FE, Phase 2 | not installed yet. Accepts React 18 |

The BE stays on **zod 3.25.76**. LangChain uses its own zod 4 internally and accepts v3 schemas. The FE has no zod; `ai` needs it as a peer, so Phase 2 must declare `zod@3.25.76` there explicitly.

## 2. Module format (built)

`tsconfig.json` uses `"module": "node16"`. Files still compile to CommonJS, but `await import()` stays a real import instead of becoming `require()`.

- Load AI packages only inside functions, through `agent/runtime.ts`. Never import one at the top of a file.
- Import their types with `import type … with { "resolution-mode": "import" }`.
- Everything loads as ESM, so there is one copy of `@langchain/core` classes.

Checked two ways with `require()` of ES modules turned off: `tests/ai/dist.test.ts` runs the `tsc` output, and a local build with `@vercel/node` 44.0.0 produced a function (41 MB, Node 22, `maxDuration` 60) that answered a chat request. It has not been deployed.

## 3. Request and stream contract (built)

`POST /api/ai/chat` with `{ "message": string }`. History, roles and tool results in the body are stripped. Before streaming, errors are the usual JSON: 400, 401, 429, and 503 when AI is off. After that the response is 200 and an AI SDK UI message stream.

`stream/bridge.ts` is the only way to the browser, and it is an allowlist. Reading the adapter's source and testing it showed why:

- it copies raw error messages into `error` chunks;
- with the `tools` stream mode it sends every output twice and exposes raw tool errors, so only `values` and `messages` are used;
- it drops the answer of a model that doesn't stream, so the bridge takes it from the final state.

**One rendering path per output.** Data that a tool returned is rendered from its `tool-<name>` part. Custom `data-*` parts are only for things that are not tool results. Nothing is sent both ways.

| Part | Use | Phase |
|---|---|---|
| `text` | the answer | 0 |
| `tool-<name>` | loading, output or error of one call. Output is `{ v, kind, … }`, for example `kind: "products"` | 0 |
| `data-error` | `{ v, code, message, retryable }`, then `finish` with reason `error`. Text already sent stays | 0 |
| `data-conversation` | conversation id, and the guest key once | 1 |
| `data-ui-command` | `{ v, eventId, command, params }`, transient | 2 |
| `data-invalidate` | `{ v, eventId, scopes }`, transient | 3 |
| `data-approval`, `data-workflow` | references and status; the FE refetches the truth | 4 |

This replaces `data-products`, `data-shops` and `data-cart` from the plan. Schemas are in `contracts/` with `UI_CONTRACT_VERSION`; the FE keeps a matching copy, parses every payload and ignores what it doesn't know. Money is always integer cents plus a currency. The model gets its own smaller view through `toModel`.

## 4. Identity and guests (built)

`optionalAuth`: no header is a guest; a header must be valid, otherwise 401, so the FE refreshes its token. The actor comes from `req.user`, which `verifyToken` loads from the database. Tools are bound to the actor per request, checked again when they run, and the services check ownership. Guests get public tools only.

## 5. Conversations (Phase 1)

**The server owns history from Phase 1.** Phase 0 handles each message on its own. Chat uses these tables and no checkpointer; checkpoints are only for workflows.

- `AiConversation`: id (server-made), `userId?`, `guestKeyHash?`, `activeRunId?`, `activeRunExpiresAt?`, timestamps, `expiresAt`.
- `AiMessage`: id, conversationId, `seq`, role, `clientMessageId?`, `parts` (JSON, exactly what the browser may see), `modelContent` (text and compact tool results for the model), status, createdAt. Unique on `(conversationId, seq)` and `(conversationId, clientMessageId)`.

Rules:

- Every read filters by owner. A wrong owner gets 404, the same as an unknown id.
- A guest conversation is opened by a random key minted by the server and sent once. Only its SHA-256 hash is stored; the browser keeps the key in `sessionStorage`. Logging in starts a new conversation.
- The user message is saved before the run. The same `clientMessageId` never runs twice. A second message during a run gets 409, and a run's lease expires shortly after its deadline.
- The model receives the last 20 messages at most. Stored tool results are labelled as data.
- Retention: guests 7 days, users 90 days, deleted opportunistically until a scheduler exists.

## 6. Cart (Phase 3)

**For logged-in users the `Cart` table becomes the source of truth. Guests keep the local cart.** Agent writes must be checked and idempotent on the server, which a browser-only cart can't offer.

- New `cart.commands.ts`, used by both the cart routes and the tools: own rows only, product visible, enough stock, one shop per cart (409 unless the user asked to replace it), operation id from run and tool call. Quantities are written as final values, so a retry can't add twice.
- FE: RTK Query cart endpoints with a new `cart` tag. Redux and `localStorage` become a copy of the server cart when logged in. All three places that write the cart go through one hook.
- On login, a local cart that isn't empty replaces the server cart; otherwise the server cart loads. Old rows in `Cart` were never visible, so they must not be merged in.
- After an agent write, `data-invalidate` with scope `cart` makes the UI refetch. The model never sends cart contents to the UI.
- A guest who asks to add an item is asked to log in or use the card's own button, which uses the local cart.
- `fulfilPaymentIntoDB` removes the bought items from `Cart` in the same transaction.

## 7. Workflows, approvals and checkpoints (Phase 4)

- `PostgresSaver` in its own schema, `langgraph`, so Prisma never sees its tables. `setup()` creates the schema; run it from a script, `npm run ai:checkpoint:setup`, with `DIRECT_URL`. Never call it on a request.
- Runtime: one `pg.Pool` per instance, created on first use, `max: 2`, short idle timeout, on `CHECKPOINT_DATABASE_URL` or else the pooled `DATABASE_URL`. Check the host's `sslmode` with `pg`, which reads it differently from Prisma.
- `AiWorkflow` and `AiApproval` in Prisma hold the state that counts: owner, exact parameters, digest, expiry, decision, operation id. Checkpoints hold ids only, never an actor, a token or payment data.
- Approval is a separate authenticated route. No tool can approve. Claiming an approval is a conditional update, so only one request wins.
- Payment: approval creates the PaymentIntent and pending orders once (Stripe idempotency key = operation id). The user then enters the card in the existing form, which must learn to accept an existing intent. **Approving never charges a card.**
- There is no queue. Recovery runs when the user next opens or retries the workflow.

## 8. Migrations

Additive only: new tables, or new columns that are nullable or have a default. Planned: Phase 1 conversations; Phase 3 operation ids; Phase 4 workflows and approvals; Phase 5 `Product.status` (default `Published`) and `Product.version` (default 1); Phase 7 usage and execution logs. Each can be deployed before the code that uses it. New tables must be added to `TABLES` in `tests/e2e/helpers.ts`.

## 9. Layout

```text
src/app/modules/ai/
  ai.route / controller / service / validation / types   the module, as elsewhere in the repo
  agent/       agent, model (the provider), instructions, limits, runtime (ESM loader)
  tools/       defineTool, registry, public/ (later customer/, vendor/, admin/)
  contracts/   Zod schemas of everything the browser receives
  stream/      bridge
  workflows/   from Phase 4
```

`defineTool` knows nothing about LangChain; only `agent/agent.ts` does. Business rules stay in the domain modules.

## 10. Limits, switches and fallback

- Built: 6 model calls, 10 tool calls and 1000 output tokens per call, a 45 second deadline (`AI_RUN_TIMEOUT_MS`), and per 15 minutes 20 messages for a guest address or 60 for an account. The rate limit counts per server instance; Phase 7 adds a shared daily limit in the database.
- `AI_ENABLED=false`, or a missing `OPENAI_API_KEY` or `AI_MODEL`, turns the assistant off with a 503. The rest of the API is unaffected.
- Phase 3 adds `AI_WRITES_ENABLED`, and Phase 4 `AI_WORKFLOWS_ENABLED`. Turning them off removes the tools and blocks new workflows; status, rejection and recovery keep working.
- **Fallback:** on a 503 the FE uses the current rule-based `answer` for that message and for the rest of the session. That code stays, with its tests.
- Logs hold run id, role, status, duration and token count, never message text. LangSmith is off unless its own variables are set; don't set them in production without a redaction review.

## 11. Frontend (Phase 2)

- `@ai-sdk/react` loads only when the panel opens, so it stays out of the entry bundle.
- The transport sends only the new text, conversation id and page hints. It uses the same token refresh as `baseApi`, which needs that function exported.
- Chat state moves above `EcoAssistant`'s route check so a conversation survives navigation. Where the launcher is shown is widened phase by phase.

## 12. Risks

| Risk | Answer |
|---|---|
| No real model has been used yet | Behaviour with a real one (tool choice, tone, cost) is unknown. Needs a key and a small evaluation before launch |
| Vercel may not report a client disconnect to the function | The deadline and the call limits cap the cost. Check on a preview deployment |
| The plan may allow less than 60 seconds or buffer the response | Check streaming on a preview deployment before Phase 2 ships |
| Guests spend money | Rate limit now, shared daily limit in Phase 7. Set a spending limit at the provider |
| The adapter changes between versions | Exact pins; the bridge drops unknown chunks; stream tests read the real bytes |
| Product text tries to instruct the model | Descriptions are not sent to the model in Phase 0, tools check permissions, and approvals are out of the model's reach |
| The cart move changes existing behaviour | Guests are unaffected; ship it with its own tests before the cart tools |
| `Product.discount` has no meaning | Left out everywhere until the owner decides |
