# ProcureAI Shield: check a vendor before you pay

**DEC TCC Hackathon 2026 · Calabar Tech Community · "Solve Local Problems with Global Solutions"**

**Live: [procureai-calabar.vercel.app/shield](https://procureai-calabar.vercel.app/shield)**

Team: **Jackson Sixtus Abetianbe** (solo), PROCURE-AI TECHNOLOGIES.

---

## The Calabar problem

In Calabar, as across Nigeria, buying from someone you met on WhatsApp or Instagram often goes the same way: a chat,
"send full payment first", a transfer, then silence. The pattern is familiar. The vendor wants everything up front, gives
an account in someone else's name, rushes you ("two other customers are asking"), refuses inspection, and sometimes asks
for your OTP. By the time a buyer sees the pattern, the money is gone.

## What Shield does

Paste the vendor's chat, upload a screenshot of it, or record a voice note. Shield returns one of four verdicts:
**High risk**, **Be careful**, **No red flags found** or **Not enough to judge**. Every reason comes with the evidence behind
it. Shield never says a vendor is "safe": the best answer is "No red flags found".

| Check | How |
|---|---|
| Scam tactics in the chat | Fixed rules in English and Nigerian Pidgin ("pay full money first", "abeg do quick"), plus an AI reader for messy chats |
| Who owns the account | A live bank lookup compared with the vendor's name. "Pay to my brother's account" is flagged |
| Has the account been reported? | A community scam registry. Each person's report counts once per account, and the owner reviews reports before they count as confirmed |
| Is the price believable? | The Fair Price Index (below). A price far under the market is a classic bait |

### Fair Price Index

`data/calabar-prices.json` holds **52 published, dated prices for 26 items**. Each price is copied from a source that is
linked on the price itself (Jiji phone listings in Calabar, the Lagos State Ministry of Agriculture price tracker, and
national averages for food), with the date it was observed. Shield says "Calabar market price" only when every price behind
a comparison is from Calabar; otherwise it says which area the prices come from. Items match exactly, so a warning is never
borrowed from a different item. The index is small and was researched online on 15 December 2026. It has no prices recorded
in person yet, and it is not a market survey.

## Architecture

```mermaid
flowchart LR
  Web["Web page /shield"] --> API["POST /api/shield/check<br/>validate, size limit, rate limit"]
  Pub["Public API /api/v1/shield/check"] --> Check
  USSD["USSD handler<br/>secret in callback URL"] --> Check
  API --> Check["checkVendor"]
  Check --> Media["Read screenshot or voice note<br/>vision model, Whisper"]
  Check --> Rules["Pattern rules<br/>English and Pidgin"]
  Check --> AI["AI reader<br/>extracts facts only"]
  Check --> Bank["Bank lookup<br/>who owns the account"]
  Check --> Reg[("Scam registry<br/>Postgres")]
  Check --> Price["Fair Price Index"]
  Rules & AI & Bank & Reg & Price --> Verdict["Verdict decided in code<br/>fixed points per signal"]
  Verdict --> Store[("ShieldCheck row<br/>verdict and signal titles, never the chat")]
  Verdict --> Share["Shareable verdict /shield/r/id"]
```

### The AI is fenced: it extracts facts, code decides the verdict

- The model only finds things. Every tactic it reports must quote words that really appear in the chat, and every price it
  reports must appear in the text. Anything it cannot back with a quote is dropped.
- The verdict is calculated by plain code (`lib/shield/verdict.ts`) from fixed points per signal. The model never sets,
  raises or lowers the level.
- If the AI is down or slow, the rules, the bank lookup and the registry still decide, and the page says which checks did not run.

### Privacy and safety

- Chats are not stored. Shield keeps the verdict and the titles of the signals only.
- Phone numbers, account numbers and emails are removed from chat text before it reaches an AI model. Account numbers are
  found by code, not by AI.
- Shared verdict pages show the level and the reasons only, and are not indexed by search engines.
- The registry is hard to abuse: one report per person per account (a unique key), and unreviewed reports show as a caution,
  not as confirmed.
- Account numbers, channels, levels and risk scores are constrained by Postgres CHECK constraints, and tests write to the
  tables directly to try to break them.

### Production readiness

- **Error monitoring (Sentry):** server, edge and browser errors are captured when `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` are
  set, and nothing is sent without them. Events are scrubbed before they leave: no user, cookies, headers or request bodies,
  and emails, phone numbers and long digit runs (account numbers) are masked in messages, breadcrumbs and extra data
  (`lib/sentry-options.ts`, `lib/notify/sentry.ts`).
- **Analytics (PostHog):** optional, set by `NEXT_PUBLIC_POSTHOG_KEY`, and nothing loads or is sent until the visitor accepts
  the consent banner. Pageviews only: no autocapture, no session replay. Details in [docs/ANALYTICS.md](docs/ANALYTICS.md).
- **Health:** `GET /api/health` returns `status`, `version` (short commit) and database reachability to anyone, with no
  secrets. It answers 503 when the database is down.
- **Limits:** every `/api/shield/*` route has a request-size limit (the check route allows a screenshot and a voice note, the
  report route 8 KB, webhooks 64 KB), and per-address or per-sender rate limits. API answers carry `nosniff`, no-framing
  and a locked-down Content-Security-Policy; pages get a per-request nonce CSP from `proxy.ts`.
- **CI** on every push: typecheck, lint, banned-pattern scan, unit and Postgres integration tests, build.

## Built during the sprint (14-16 Dec 2026)

Everything after the git tag **`pre-sprint`** (commit `1d82209`, 14 Dec 2026 13:37 WAT, before kickoff) was built during the
sprint. `git log pre-sprint..HEAD` lists the commits, and `git diff pre-sprint..HEAD --stat` the files.

| Feature | Where |
|---|---|
| Scam-check engine: English and Pidgin patterns, fenced AI reader, verdict decided in code | `lib/shield/{patterns,ai,verdict,check}.ts` |
| Screenshot reading and voice-note transcription | `lib/ai/media.ts` |
| Bank-account owner check with a daily lookup budget and cache | `lib/shield/check.ts` |
| Community scam registry with owner review | `lib/shield/registry.ts`, `/admin/shield` |
| Fair Price Index: 52 dated, linked prices, exact item matching | `lib/shield/prices.ts`, `data/calabar-prices.json` |
| Web page, example chats, scam report form | `app/shield/`, `components/shield.tsx` |
| Database tables with CHECK constraints | `prisma/migrations/20261215000000_shield` |
| Scam-watch page `/shield/watch` | `app/shield/watch/`, `lib/shield/watch.ts`, `app/api/shield/watch/` |
| Shareable verdict links `/shield/r/[id]` | `lib/shield/share.ts`, `app/shield/r/[id]/`, `app/api/shield/share/` |
| Public API `/api/v1/shield/check` and docs at `/shield/api` | `lib/shield/api/`, `app/api/v1/`, `app/shield/api/` |
| Hardened USSD handler | `lib/shield/ussd-handler.ts`, `app/api/shield/ussd/` |
| Production readiness: Sentry scrubbing, consent-gated PostHog, `/api/health` version, request-size limits across `/api/shield/*` | `lib/notify/sentry.ts`, `lib/http/body.ts`, `app/api/health/` |

All of the above is merged into the submitted build and deployed at https://procureai-calabar.vercel.app/shield.

## Existing before the sprint

**ProcureAI** is the escrow product Shield leads into: a buyer asks for what they want in one sentence, ProcureAI checks
vendors with the payment provider, holds the money, and pays the vendor in two stages as the goods arrive. It was built
before the sprint and is not part of what is submitted for judging. Reused by Shield: the Next.js app shell, accounts and
admin, the `route()` HTTP wrapper (validation, rate limits, cross-site checks), the AI provider chain, the payment-provider
adapters and the name-matching helper. Background: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DEMO.md](docs/DEMO.md).

## Run it locally

Needs Node 22+ and Docker (for Postgres).

```bash
npm install
npm run db:up                  # Postgres in Docker on port 5434
npx prisma migrate deploy
npm run dev:offline            # http://localhost:3000/shield
```

`dev:offline` needs no keys and shows an OFFLINE banner. The pattern rules, registry and verdict work without any AI key.
Optional environment variables switch on more:

| Variable | Turns on |
|---|---|
| `AI_API_KEY` (and `AI_BASE_URL`, `AI_MODEL`) | The AI chat reader and screenshot reading |
| `AI_BACKUP_API_KEY` | A second AI provider if the first fails |
| `GROQ_API_KEY` | Voice-note transcription (Whisper) |
| `PAYSTACK_SECRET_KEY` | The live bank-account owner lookup |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Error monitoring |
| `NEXT_PUBLIC_POSTHOG_KEY` | Consent-gated analytics |

Never commit keys. `.env` files are ignored by git.

## Tests

| Suite | Count | Status |
|---|---|---|
| Unit (`npm run test:unit`, Vitest) | **419 tests in 39 files**, 37 of them for Shield rules, verdict and prices | All pass (run on 15 Dec 2026) |
| Integration (`npm run test:integration`, real Postgres) | 320 tests declared in 43 files, 15 of them for the Shield tables and registry | Run in CI against a throwaway Postgres; not re-run for this README |
| End to end (Playwright) | 2 tests | Not re-run for this README |

Also checked: `npx tsc --noEmit`, ESLint, and `npm run verify:banned` (no TODO/FIXME, empty catch or `any`).

## AI tools used

| Tool | What for |
|---|---|
| **Claude Code** (Anthropic) | Writing, testing and reviewing the code, CI and deployment setup. Jackson set the product, scope and decisions |
| **Free-tier model APIs** (Gemini Flash by default, an open model on Groq as backup) | Inside Shield: reading messy chats and screenshots. Extraction only, fenced as described above |
| **Whisper large-v3-turbo on Groq** (free tier) | Transcribing voice notes |

## What is next

Add prices recorded in person at Watt and Marian markets to the index, and work with Calabar community groups and market
associations to collect and review scam reports.
