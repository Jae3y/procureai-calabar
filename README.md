# ProcureAI: buy from vendors you don't know, safely

**DEC TCC Hackathon 2026 · Calabar Tech Community · "Solve Local Problems with Global Solutions"**

**Try it: [shield.procureai.com.ng](https://shield.procureai.com.ng)** · new in this sprint:
**[ProcureAI Shield, the free scam check](https://shield.procureai.com.ng/shield)** (no sign-up)

**Demo video (4:41): [watch the post](https://www.linkedin.com/feed/update/urn:li:ugcPost:7538929749457448960)**

Team: **Jackson Sixtus Abetianbe** (solo), PROCURE-AI TECHNOLOGIES.

[The problem](#the-problem) · [ProcureAI](#procureai-the-product) · [Shield](#shield-built-in-this-sprint) · [Tour](#60-second-tour) ·
[Accuracy](#how-accurate-it-is) · [Architecture](#architecture) · [Built in the sprint](#built-during-the-sprint-14-16-dec-2026) ·
[Run it](#run-it-locally) · [Tests](#tests) · [AI tools](#ai-tools-used) · [Going live](#what-going-live-needs)

---

## The problem

I needed a laptop, and the right one was with a vendor in Abuja. I was in Calabar. I sent him over ₦500,000, everything I had.
His replies slowed to hours, then days, then my messages stopped going through. I got the laptop only because my brother
lives in Abuja and tracked the shop down. Most people don't have a brother in Abuja.

In Calabar, as across Nigeria, buying from someone you met online often goes the same way: a chat, "send full payment
first", a transfer, then silence. There is no easy way to check the vendor, and nothing holds the money until the goods come.

## ProcureAI, the product

ProcureAI takes a purchase from a sentence to a delivery:

1. **Ask.** Type what you need in one sentence: the item, the quantity, the budget and the date.
2. **Compare.** It asks vendors, reads their replies in any format, and lines up price, deposit and delivery date.
3. **Check.** The business registration and the owner of the payout account are checked. A vendor who fails can't be paid.
4. **Pay safely.** The money is held. The vendor gets a first part to start, and the rest after delivery is confirmed.
5. **Prove it.** Every purchase ends in a record showing every naira in and out.

This part existed before the sprint. Payments run in the provider's test mode, so no real money moves.
[Try a test purchase](https://shield.procureai.com.ng/demo): each test transfer confirms by itself in about a minute. On this demo site the vendors are samples and their checks are
simulated, and marked that way. Since 16 December the provider's sandbox leaves test payouts on "processing", so after 30 seconds the
demo completes them itself and says so on the order and on the record. That code only runs on a demo site with a test key.

## Shield, built in this sprint

ProcureAI protects people who buy inside it. Most people still buy from strangers in a chat. **ProcureAI Shield** is the new part
that protects them too: check the vendor first, wherever you met them.

Paste the vendor's chat, upload a screenshot of it, or add a voice note. Shield answers in a few seconds with one of four
verdicts: **High risk**, **Be careful**, **No red flags found** or **Not enough to judge**. It never says a vendor is "safe".

| Check | How |
|---|---|
| Scam tactics in the chat | Fixed rules in English and Nigerian Pidgin, plus an AI reader for messy chats. Only the vendor's words count, never the buyer's |
| Who owns the account | The bank's own record of the account holder, compared with the vendor's name. If the bank can't be asked, the number's check digit (the Central Bank's NUBAN rule) still catches most invented numbers at six large banks |
| Has the account been reported? | A community scam registry. One report per person per account, reviewed before it counts as confirmed |
| Is the price believable? | The Fair Price Index: 52 published, dated prices |

Every verdict shows its work:

- **The chat, marked up:** the exact words that raised each warning are highlighted.
- **The score, added up:** +35 for a danger sign, +12 for a warning, -8 for a good sign, kept between 0 and 100.
- **What to send back:** a ready message asking the vendor for exactly what is missing. A genuine vendor can answer it.
- **A link to share:** a page and preview image showing the verdict, never the chat or the account number.

## 60-second tour

1. Open [/shield](https://shield.procureai.com.ng/shield), tap the **phone deal** example, then **Check this vendor**.
2. Read the highlighted chat and the points beside each reason. Copy the reply.
3. Tap the **rice** example. An honest vendor gets "No red flags found".
4. Tap **Account in another name**. Shield asks the bank who owns the account, and it isn't the vendor. (It uses the payment
   provider's test account, which belongs to nobody.)
5. Open [/shield/ussd](https://shield.procureai.com.ng/shield/ussd) and dial. This is the menu a basic phone gets, running the
   same checks.
6. Open [/shield/watch](https://shield.procureai.com.ng/shield/watch) for the tricks Shield finds most.
7. Open [/shield/api](https://shield.procureai.com.ng/shield/api) and press **Send request** to call the public API.
8. Open [/shield/accuracy](https://shield.procureai.com.ng/shield/accuracy) for the measured results, mistakes included.

## How accurate it is

On 57 chats it had never seen, in English and Nigerian Pidgin:

| | Scam chats warned about | Genuine vendors wrongly warned about |
|---|---|---|
| **Shield (rules and AI)** | **27 of 27** (100%), 22 of them High risk | **6 of 30** (20%) |
| Fixed rules alone, if the AI is down | 19 of 27 (70%) | 1 of 30 (3%) |

The weak spot is honest vendors who want money first. In 5 of the 6 wrong warnings the vendor did ask for all or half of it
before sending anything. Shield warns about that on purpose, because the buyer carries the risk. The sixth was a price it
thought was high.

**How it was measured.** `data/shield-benchmark.json` holds labelled, invented chats in two groups. The `dev` group was used
to improve the rules. The `heldout` group was written by a different model (Qwen) and scored once, after the rules were
frozen, so the figures above are for chats Shield had never seen. An earlier held-out group was studied after scoring, so
it was moved to `dev` and is not quoted here. A unit test fails if the published rules-only figures stop matching the code.

**What it does not prove.** The test is small and the chats are invented. Real results will differ.

```bash
npm run shield:benchmark                  # fixed rules only, no key needed
npm run shield:benchmark -- --ai          # with the AI reader, needs AI_API_KEY
```

## Architecture

```mermaid
flowchart LR
  Web["Web page /shield"] --> API["POST /api/shield/check<br/>validate, size limit, rate limit"]
  Pub["Public API<br/>/api/v1/shield/check"] --> Check
  USSD["USSD handler<br/>secret in callback URL"] --> Check
  API --> Check["checkVendor"]
  Check --> Media["Screenshot or voice note to text<br/>vision model, Whisper"]
  Media --> Rules & AI
  Check --> Rules["Fixed rules<br/>English and Pidgin"]
  Check --> AI["AI reader<br/>finds facts only, 20 s limit"]
  Check --> Bank["Bank lookup<br/>who owns the account"]
  Check --> Reg[("Scam registry<br/>Postgres")]
  Check --> Price["Fair Price Index"]
  Rules & AI & Bank & Reg & Price --> Verdict["Verdict decided in code<br/>fixed points per signal"]
  Verdict --> Store[("ShieldCheck row<br/>verdict and signal titles,<br/>never the chat")]
  Verdict --> Share["Shareable verdict<br/>/shield/r/id"]
```

Every channel calls the same `checkVendor` function, so the web page, the public API and USSD cannot disagree.

### The AI finds facts, code decides

- **Quotes or nothing.** Every tactic the AI reports must quote words the vendor really wrote, and every price must appear in
  the text. Anything else is dropped.
- **The verdict is plain code** (`lib/shield/verdict.ts`). The model never sets, raises or lowers the level.
- **A slow AI cannot hang a check.** The chat reader gets 20 seconds in total, shared between the main provider and the backup.
- **Silence is not an all-clear.** If the AI did not run and the bank was not asked, Shield still reports any red flags the
  rules find, but with none it says "Not enough to judge", never "No red flags".

### Fair Price Index

`data/calabar-prices.json` holds **52 published, dated prices for 26 items**. Each is copied from a source linked on the price
itself (Jiji phone listings in Calabar, the Lagos State Ministry of Agriculture price tracker, and national averages for
food). Shield says "Calabar market price" only when every price behind a comparison is from Calabar. Items match exactly, so
a warning is never borrowed from a different item.

### Privacy and safety

- Chats are not stored. Shield keeps the verdict and the titles of the signals.
- Phone numbers, account numbers and emails are removed from chat text before it reaches the AI reader. Account numbers are
  found by code. A screenshot or voice note goes as it is to the model that reads it.
- The bank's name for an account is held in server memory for up to an hour, and never written to the database.
- Shared verdict pages expire after 30 days, can be deleted by the person who made them, and are hidden from search engines.
- Unreviewed reports show as a caution, not as confirmed. On public pages account numbers and names are masked.
- Postgres CHECK constraints limit account numbers, channels, levels and scores. Tests write to the tables directly to try to
  break them.

### Production readiness

- **Load:** on 15 Dec 2026, 450 requests to the live Shield page, Scam watch page and Scam watch API, 20 to 25 at a time, all
  succeeded. The median page answer took 0.3 s. This is a light test, not a capacity claim.
- **Counts done in SQL:** the public numbers are counted by Postgres and shared for 30 seconds per server, so a busy page
  costs one read, not one per visitor.
- **Limits:** every `/api/shield/*` route has a request-size limit and a rate limit. The counters live in Postgres, so they
  hold across serverless instances. Bank lookups have a daily budget.
- **Error monitoring (Sentry):** server, edge and browser. Events are scrubbed first: no user, cookies, headers or bodies, and
  emails, phone numbers and account numbers are masked.
- **Analytics (PostHog):** nothing loads until the visitor accepts the consent banner. Details in [docs/ANALYTICS.md](docs/ANALYTICS.md).
- **Health:** `GET /api/health` returns status, version and database reachability, and 503 when the database is down.
- **Headers:** a per-request nonce Content-Security-Policy on pages, and a locked-down one on API answers.
- **CI on every push:** typecheck, lint, banned-pattern scan, unit tests, integration tests on a real Postgres, build.

## Built during the sprint (14-16 Dec 2026)

Everything after the git tag **`pre-sprint`** (commit `1d82209`, 14 Dec 2026 13:37 WAT, before kickoff) was built during the
sprint. `git log pre-sprint..HEAD` lists the commits, and `git diff pre-sprint..HEAD --stat` the files.

| Feature | Where |
|---|---|
| Scam-check engine: English and Pidgin rules, fenced AI reader, verdict in code | `lib/shield/{patterns,ai,assess,verdict,check}.ts` |
| Marked-up chat, visible scoring, ready reply to the vendor | `components/shield.tsx`, `lib/shield/reply.ts` |
| Accuracy benchmark and public results page | `lib/shield/benchmark.ts`, `data/shield-benchmark.json`, `app/shield/accuracy/` |
| Screenshot reading and voice-note transcription | `lib/ai/media.ts` |
| Account-owner check with a daily lookup budget and cache | `lib/shield/check.ts` |
| Community scam registry with owner review | `lib/shield/registry.ts`, `/admin/shield` |
| Fair Price Index: 52 dated, linked prices | `lib/shield/prices.ts`, `data/calabar-prices.json` |
| Scam watch: counts of tricks and reports | `app/shield/watch/`, `lib/shield/watch.ts` |
| Shareable verdict links with a preview image | `lib/shield/share.ts`, `app/shield/r/[id]/` |
| Public API, OpenAPI document, and docs that call the live API | `lib/shield/api/`, `app/api/v1/`, `app/shield/api/` |
| USSD menu for phones without data, with a phone on the website to try it | `lib/shield/{ussd,ussd-handler}.ts`, `app/api/shield/ussd/`, `app/shield/ussd/` |
| Database tables with CHECK constraints | `prisma/migrations/20261215000000_shield` |
| Sentry scrubbing, consent-gated PostHog, health version, request-size limits | `lib/notify/sentry.ts`, `lib/http/body.ts`, `app/api/health/` |

## Existing before the sprint

The rest of **ProcureAI**: requests, vendor quotes, vendor checks, held payments in two stages, delivery codes, disputes and the
purchase record. It was built before the sprint and is here because Shield is part of it. Shield reuses its Next.js app shell, accounts and admin, the `route()`
HTTP wrapper (validation, rate limits, cross-site checks), the AI provider chain, the payment-provider adapters and the
name-matching helper. Background: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DEMO.md](docs/DEMO.md).

## Run it locally

Needs Node 22+ and Docker (for Postgres).

```bash
git clone https://github.com/Jae3y/procureai-shield.git
cd procureai-shield
npm install
npm run db:up                  # Postgres in Docker on port 5434
npx prisma migrate deploy
npm run dev:offline            # http://localhost:3000/shield
```

`dev:offline` needs no keys and shows an OFFLINE banner. The fixed rules, registry, prices and verdict work without any key.
These optional variables switch on more:

| Variable | Turns on |
|---|---|
| `AI_API_KEY` (and `AI_BASE_URL`, `AI_MODEL`) | The AI chat reader and screenshot reading, from any OpenAI-compatible provider |
| `SHIELD_AI_MODEL`, `AI_VISION_MODEL` | A different model for Shield's chat reader, or for screenshots |
| `AI_BACKUP_API_KEY` | A second AI provider if the first fails |
| `GROQ_API_KEY` | Voice-note transcription |
| `PAYSTACK_SECRET_KEY` | The bank-account owner lookup |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Error monitoring |
| `NEXT_PUBLIC_POSTHOG_KEY` | Consent-gated analytics |

Never commit keys. `.env` files are ignored by git.

## Tests

| Suite | Count | Where it runs |
|---|---|---|
| Unit (`npm run test:unit`, Vitest) | **457 tests**, 110 of them for Shield | Locally and in CI |
| Integration (`npm run test:integration`, real Postgres) | **335 tests**, 29 of them for Shield | In CI, on a throwaway Postgres |
| End to end (Playwright) | 2 tests for the older ProcureAI app | By hand; not re-run in the sprint |

Also in CI: `tsc --noEmit`, ESLint, and `npm run verify:banned` (no TODO/FIXME, empty catch or `any`).
See the [latest CI runs](https://github.com/Jae3y/procureai-shield/actions).

**The integration tests empty every table. Never point them at a database you care about.**

## AI tools used

| Tool | What for |
|---|---|
| **Claude Code** (Anthropic) | Writing, testing and reviewing the code, collecting the published prices, CI and deployment. Jackson set the product, scope and decisions |
| **Claude Haiku 5.5** (Anthropic, through the xKiro gateway) | Inside Shield: reading chats and screenshots. Finds facts only, as described above |
| **GPT-6 Luna** (OpenAI, through the xKiro gateway) | In the buying flow that existed before the sprint: reading the request and vendors' replies, and ranking quotes |
| **Gemini Flash** (Google) | Inside Shield: the backup reader |
| **Whisper large-v3-turbo** (on Groq) | Inside Shield: turning voice notes into text |
| **Qwen** (on Groq) | Writing the held-out test chats, so Shield was not graded on its own author's examples |

## What going live needs

- **Payments:** buying runs in the payment provider's test mode. Real purchases need its live approval.
- **Bank lookups:** the bank check works today. The demo runs on the payment provider's test mode, which allows 3 lookups of real
  accounts a day (the test account has no limit). Live keys remove that. When the bank can't be asked, Shield says so
  and checks the number itself.
- **USSD:** the menu runs on the website and behind a network callback. A public short code has to be bought from the networks.
- **Prices:** the index was researched online on 15 December 2026. Prices recorded in person come next.
- **Clever scammers:** a chat can be written with no warning signs at all. That is why Shield also checks the account, the price and
  past reports, and never calls a vendor safe.

## Beyond Calabar

Nothing in Shield is tied to one city. The tricks, English and Pidgin are the same across Nigeria, the bank check covers Nigerian
banks, and prices carry the place they came from, so a new state is new data, not new code. Buyers use it free. Marketplaces,
banks and delivery companies can add the same check through the API. It leads into the rest of ProcureAI, which is designed to hold
a buyer's money until the goods arrive.

## What is next

Record prices in person at Watt and Marian markets, get a USSD short code, and work with Calabar community groups and market
associations to collect and review scam reports.
