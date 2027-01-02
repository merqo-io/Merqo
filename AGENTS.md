<!-- protostar: nextjs@7.2.2 -->

# AGENTS.md — merqo

> STOP — This project diverges from the stock Protostar Next.js stack on the
> data layer only. Auth/DB are **Supabase** (`@supabase/ssr`), not better-auth +
> Drizzle. Authorization is enforced in Postgres via **RLS**. Runtime matches tc:
> Next 16, route protection in `src/proxy.ts`, and
> `cookies()`/`headers()`/`params`/`searchParams` are async.

## What merqo is

The house brand and dashboard for a modular family of small-business tools
("kits") for Singapore micro/small sellers. Kits and their status: `src/lib/kits.ts`.
This app is the public landing, the vendor dashboard (`/dashboard`) and the
merqo-team console (`/admin`); page list in `README.md`.

- merqo pulls each kit's metrics over an **HTTP API** (bearer secret).
- Kits call merqo for Telegram alerts, founder alerts and legal acceptance:
  `src/app/api/merqo/README.md`. merqo hosts the one shared Telegram bot for
  customers and vendors (`docs/TELEGRAM.md`).

## Stack

Next.js 16 · App Router · Turbopack · TypeScript strict · Tailwind v4 · shadcn/ui
(new-york) · Zod · Supabase (`@supabase/ssr`) · Vitest · Playwright · pnpm 11 ·
Node ≥24.22.1 · deploy target: Vercel

## Commands

```bash
pnpm dev          # dev server — http://localhost:3000
pnpm build        # production build
pnpm test         # run test suite (vitest)
pnpm test:e2e     # playwright public smoke
pnpm check        # prettier --check + eslint + tsc --noEmit
pnpm format       # prettier --write
```

## File layout and data model

- File layout: `docs/FILE-LAYOUT.md`. Schema, RPCs and specs: `docs/DATA-MODEL.md`.
- One shared Supabase project, schema per kit; merqo owns `merqo.*`. RLS default-deny; team membership via `merqo.is_merqo_team()`.
- `products` + `vendor_links` are read/written via the **service-role client** (server-only) so `metrics_secret` never reaches a browser.
- Every kit → merqo route (`/api/merqo/*`) is gated by the bearer-secret guard `customerNotifySecretOk` (`MERQO_CUSTOMER_SECRET`).

## Rules (always)

- TypeScript strict — no `any`, no `@ts-ignore`.
- Validate all user input with Zod `safeParse()` at every boundary.
- Authorization lives in **RLS policies** + the service-role boundary, not app code.
- Use the **service-role client only** in Server Actions / Route Handlers.
- No secrets in `NEXT_PUBLIC_*`. `NEXT_PUBLIC_SUPABASE_*` are inlined at build.
- Cross-kit data goes over the **HTTP metrics API** (bearer secret), never a direct
  cross-schema query. Never touch QKit's `public.*` from merqo.
- After editing the schema, add a new numbered migration in `supabase/migrations/`.
- **Comments:** explain WHY not what; prefer own-line, trailing sparingly
  (`no-inline-comments: warn`); no commented-out code; no change-narration
  (`was X`, `added`, dates, ticket refs); JSDoc on exports documents the contract,
  not the implementation.
- Protostar has **no Supabase support**. Do **not** run `protostar:add (auth)` or
  `(database)` — they install better-auth / Drizzle and will break RLS.

## AI Harness

Binding invariants and protected files: `docs/CONSTITUTION.md`. Hooks, permissions,
git hooks and skill security: `docs/harness.md`; project notes:
`docs/meta/ai-harness-reference.md`; CI jobs: `.github/workflows/README.md`.

- Never read or write secret files. Edits to governance files and CI/CD need human approval.
- `regen-harness.sh` is human-run only; an agent must not re-bless its own baseline.
- Dependency-audit suppressions expire and go only in `.claude/dep-audit-allow.txt`.

## Runbooks

Deploy: `docs/DEPLOY.md`. Staging: `docs/STAGING.md`. Adoption history:
`docs/meta/templatecentral-adoption-log.md`.

<!-- [[post-harness]] — reserved for trace capture and meta-harness integration -->
