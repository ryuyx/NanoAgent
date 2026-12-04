# AGENTS.md — AI 数据助手

## Project Overview

This is a **self-hosted AI chat platform** for data analysis: upload spreadsheets, run Python in a sandbox, and get charts/reports. It provides a ChatGPT-like conversational interface with deep tool integration — web search, **remote sandbox execution (Python + Shell) via a pluggable backend — E2B by default, OpenSandbox optional**, file read/write/edit, document generation (code/text/sheets), and Excel chart generation. It features RAG (retrieval-augmented generation) via Dify, sliding-window memory with automatic summarization for long conversations.

## Build / Lint / Test Commands

```bash
pnpm dev                          # Start dev server (next dev --turbo)
pnpm build                        # Build: tsx lib/db/migrate && next build
pnpm check                        # lint+format via Ultracite (Biome wrapper)
pnpm fix                          # Auto-fix lint/format
pnpm test                         # Starts dev server automatically, waits for /ping, 120s timeout
pnpm test:unit                    # Fast node:test unit suite (tests/unit/**, no server)
pnpm typecheck:tests              # tsc for tests/unit (excluded from the main tsconfig)
pnpm sandbox:smoke                # Real-backend acceptance test (needs E2B_API_KEY)
pnpm e2b:build                    # Build the optional prebuilt E2B template

# MySQL (Drizzle ORM)
pnpm db:generate                  # Generate migration from schema changes
pnpm db:migrate                   # Run pending migrations (tsx lib/db/migrate.ts)
pnpm db:studio                    # Open Drizzle Studio GUI
```

## Git
Commits must follow Conventional Commits in English.

## Project Architecture

- **Framework**: Next.js 16 (App Router) + React 19 + TypeScript 5.6 (strict mode)
- **Package manager**: pnpm 10.x
- **Styling**: Tailwind CSS v4 + shadcn/ui (`radix-ui`), components in `components/ui/`
- **Database**: MySQL + Drizzle ORM 0.34, schema in `lib/db/schema.ts`, queries in `lib/db/queries.ts`
- **Auth**: NextAuth v5 (beta.25). **Guests are the default**: a first-time visitor is auto-minted an anonymous identity and a real session via `proxy.ts` → `/api/guest/session` → `signIn("guest")`, so all 19 `auth()` call sites work unchanged. Guest quota is a lifetime cap (`GUEST_MESSAGE_LIMIT`, default 10) enforced in `app/(chat)/api/chat/route.ts`; per-IP identity cap via `GUEST_MAX_PER_IP_PER_DAY`. Admin login is env-configured (`ADMIN_EMAIL` + `ADMIN_PASSWORD(_HASH)`) → `/login` → `local` provider. IAM/SSO (`sso` provider + `/sso` route) only exists when `SSO_IAM_BASE_URL` is set. Config in `app/(auth)/auth.ts` + `auth.config.ts`; bootstrap in `proxy.ts` (Next 16's name for middleware — there is NO `middleware.ts`).
- **AI Models**: Via a single OpenAI-compatible endpoint (`CUSTOM_API_BASE_URL`). Models registered in `lib/ai/models.ts`; providers in `lib/ai/providers.ts` with test mock at `lib/ai/models.mock.ts`.
- **Animations**: `framer-motion` (8 components) + `motion/react` (1 component — `shimmer.tsx`)
- **Validation**: Zod (client + server side); **HTTP client**: SWR; **Date utils**: date-fns
- **Code editor**: CodeMirror 6; **Python execution**: Pyodide (browser-side) + remote sandbox (server-side, E2B or OpenSandbox)
- **Logging**: `lib/utils/logger.ts` — writes to `logs/app-YYYY-MM-DD.log` + console

## Key Directory Layout

```
app/
  (chat)/api/chat/route.ts        # Main streaming chat endpoint (auth, RAG, sliding-window, tool orchestration)
  (chat)/api/chat/[id]/stream/    # Resumable SSE stream (Redis-backed)
lib/
  ai/
    models.ts                     # Model registry + capabilities + gateway model fetching
    providers.ts                  # getLanguageModel() / getTitleModel() — wraps custom OpenAI endpoint
    prompts.ts                    # System prompts
    memory-window.ts              # Sliding-window context pruning (summarizes older messages)
    rag.ts                        # RAG retrieval (Dify knowledge base)
    tools/
      tool-catalog.ts             # ALL_TOOL_NAMES — single source of truth (8 tools)
      tool-registry.ts            # Compile-time assertion: every catalog name has a registered tool
      web-search.ts               # Tavily web search + reranker
      execute-python.ts           # Python sandbox execution
      write.ts / read.ts / edit.ts / run-shell.ts / question.ts / retrieve-knowledge.ts
    skills/
      loader.ts                   # Loads SKILL.md + scripts/ + resources/ + references/ from lib/ai/skills/
      data-analysis/              # Bundled skill: generic tabular-data analysis guidance
      xlsx/                       # Bundled skill: spreadsheet creation/editing
      pptx/                       # Bundled skill: presentation creation/editing
  sandbox/
    provider.ts                   # Vendor-agnostic SandboxProvider / SandboxInstance contract
    provider-select.ts            # Backend auto-selection from env
    config.ts                     # Shared SANDBOX_* lifetimes + command timeout
    manager.ts                    # Pool, workspace sync, bootstrap, package install, ensureSkills
    e2b/                          # E2B adapter (default backend)
    opensandbox/                  # OpenSandbox adapter (optional dependency)
components/
  chat/                           # Chat UI (~50 files: artifact, multimodal-input, sidebar, etc.)
  ai-elements/                    # AI-specific primitives (message, code-block, shimmer, tool display)
  ui/                             # shadcn/ui components (23 files, excluded from Biome lint)
e2b/
  template.ts                     # Optional prebuilt E2B template (pnpm e2b:build)
scripts/
  sandbox-smoke.ts                # pnpm sandbox:smoke — real-backend acceptance test
tests/
  e2e/                            # Playwright E2E tests (chat.test.ts, auth.test.ts, api.test.ts, model-selector.test.ts)
  pages/chat.ts                   # ChatPage POM
  fixtures.ts                     # test.extend<Fixtures>({ chatPage })
  helpers.ts                      # generateRandomTestUser(), generateTestMessage()
  prompts/utils.ts                # Mock AI stream chunks
```

## Testing Quirks

- `pnpm test` sets `PLAYWRIGHT=True` automatically, which triggers `lib/ai/models.mock.ts` instead of real models
- Test automatically starts the dev server via webServer config, waits for `/ping`, 120s timeout
- Global timeout: 240s (playwright.config.ts:47-49)
- Workers: 2 (CI) / 2 (local). `fullyParallel: true`
- `trace: "retain-on-failure"` — inspect `playwright-report/` after failures

## Code Convention

- `@/*` maps to project root; prefer `import type`; Biome sorts: third-party → `@/` → relative
- TypeScript strict mode. Avoid `any`; prefer `unknown`. Use `satisfies` for config validation
- `cn()` for conditional Tailwind classes; `"use client"` for client components
- Server-only modules: `import "server-only"`; route groups: `(auth)/`, `(chat)/`

## Error Handling

- `ChatbotError` from `@/lib/errors.ts` with `"{type}:{surface}"` composite codes
- Types: `bad_request | unauthorized | forbidden | not_found | rate_limit | offline`
- Surfaces: `chat | auth | api | stream | database | history | vote | document | suggestions | activate_gateway`
- `.toResponse()` returns structured JSON; DB layer: `try/catch → logDbError() → ChatbotError`

## Operational Gotchas

- **No Vercel-specific APIs** (no `@vercel/blob`, `@vercel/functions`, edge runtime) — self-hosted
- **IS_DEMO=1** activates `basePath=/demo` + `assetPrefix=/demo-assets`
- **Redis** is optional; enables resumable SSE streams if `REDIS_URL` set
- **Next 16 middleware file is `proxy.ts`, not `middleware.ts`** — having both is a hard build error. The proxy runs on the Node runtime (it already queries MySQL to validate the session user), so DB access there is fine. `api/guest/session` MUST stay excluded from its guard or the guest bootstrap redirect loops forever.
- **Guest identity**: guests are real rows in `idp_ai_user` (`guestToken` set, `guest` role) because `idp_ai_chat.userId` is a non-null FK. `listUsers` filters them out so they never flood `/admin/users`. `guestToken` has a unique index; `createGuestUser` handles the concurrent-insert race by re-reading.
- **Pyodide** file paths must be absolute (`/workspace/filename`). The server-side sandbox is abstracted in `lib/sandbox/`:
  - `provider.ts` — vendor-agnostic `SandboxProvider`/`SandboxInstance` contract (5 ops). Adapters live in `e2b/` and `opensandbox/`.
  - `manager.ts` — provider-neutral pooling, `/workspace` sync, package auto-install, skill provisioning, `/workspace` + `/skills` bootstrap.
  - `provider-select.ts` — auto-select: `SANDBOX_PROVIDER` > `E2B_API_KEY` > `OPENSANDBOX_DOMAIN`.
  - `@alibaba-group/opensandbox` is an **optional** dependency, loaded via dynamic import only when that backend is selected.
- **E2B backend**: only `E2B_API_KEY` is required (default template `base`). A non-zero exit is returned as `{exitCode}`, not thrown; a command timeout throws but the sandbox survives. Runs as `user` (uid 1000) with passwordless sudo; `mkdir /workspace /skills` needs sudo and must be `chown`ed (the manager's bootstrap command does this). `SANDBOX_COMMAND_TIMEOUT_SECONDS` (default 600) overrides E2B's 60s default.
- **On-demand provisioning**: skill files and common Python packages are installed the first time a sandbox is used for a chat — nothing is baked into an image. A recreated sandbox re-provisions automatically.
- **RAG** uses Dify (`DIFY_BASE_URL`), non-fatal on failure (no-context fallback)
- **Uploaded images** stored at `public/workspace/`, read as Buffers, sent base64 to provider
- **Sliding-window memory**: drops old messages, generates summary via separate LLM call, injects into system prompt
- **Skills system**: skills live under `lib/ai/skills/<name>/` on the server, provisioned to `/skills/<name>/` in the sandbox (outside `/workspace`). Relative paths in SKILL.md resolve relative to `/skills/<name>/` — NEVER join skill paths with `/workspace`.
- **ChatbotError** — a chat endpoint that hits `CUSTOM_API_BASE_URL` isn't an error per se, but if the model responds outside expected schema, consider the AI SDK's streaming timeout behavior.

<!-- CODEGRAPH_START -->
## CodeGraph

This project has a CodeGraph MCP server (`codegraph_*` tools) configured. CodeGraph is a tree-sitter-parsed knowledge graph of every symbol, edge, and file. Reads are sub-millisecond and return structural information grep cannot.

### When to prefer codegraph over native search

Use codegraph for **structural** questions — what calls what, what would break, where is X defined, what is X's signature. Use native grep/read only for **literal text** queries (string contents, comments, log messages) or after you already have a specific file open.

| Question | Tool |
|---|---|
| "Where is X defined?" / "Find symbol named X" | `codegraph_search` |
| "What calls function Y?" | `codegraph_callers` |
| "What does Y call?" | `codegraph_callees` |
| "How does X reach/become Y? / trace the flow from X to Y" | `codegraph_trace` (one call = the whole path, incl. callback/React/JSX dynamic hops) |
| "What would break if I changed Z?" | `codegraph_impact` |
| "Show me Y's signature / source / docstring" | `codegraph_node` |
| "Give me focused context for a task/area" | `codegraph_context` |
| "See several related symbols' source at once" | `codegraph_explore` |
| "What files exist under path/" | `codegraph_files` |
| "Is the index healthy?" | `codegraph_status` |

### Rules of thumb

- **Answer directly — don't delegate exploration.** For "how does X work" / architecture questions, answer with 2-3 codegraph calls: `codegraph_context` first, then ONE `codegraph_explore` for the source of the symbols it surfaces. For a specific **flow** ("how does X reach Y") start with `codegraph_trace` from→to — one call returns the whole path with dynamic hops bridged — then ONE `codegraph_explore` for the bodies; don't rebuild the path with `codegraph_search` + `codegraph_callers`. Codegraph IS the pre-built index, so spawning a separate file-reading sub-task/agent — or running a grep + read loop — repeats work codegraph already did and costs more for the same answer.
- **Trust codegraph results.** They come from a full AST parse. Do NOT re-verify them with grep — that's slower, less accurate, and wastes context.
- **Don't grep first** when looking up a symbol by name. `codegraph_search` is faster and returns kind + location + signature in one call.
- **Don't chain `codegraph_search` + `codegraph_node`** when you just want context — `codegraph_context` is one call.
- **Don't loop `codegraph_node` over many symbols** — one `codegraph_explore` call returns several symbols' source grouped in a single capped call, while each separate node/Read call re-reads the whole context and costs far more.
- **Index lag — check the staleness banner, don't guess a wait.** When a codegraph response starts with "⚠️ Some files referenced below were edited since the last index sync…", the listed files are pending re-index — Read those specific files for accurate content. Files NOT in that banner are fresh and codegraph is authoritative for them. `codegraph_status` also lists pending files under "Pending sync".

### If `.codegraph/` doesn't exist

The MCP server returns "not initialized." Ask the user: *"I notice this project doesn't have CodeGraph initialized. Want me to run `codegraph init -i` to build the index?"*
<!-- CODEGRAPH_END -->