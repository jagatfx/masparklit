# Masparklit

> Trace the spark of culture. A cross-medium cultural lineage map — works, the agents who made them, and the rich edges of influence between them.

Masparklit is a curated, medium-agnostic graph of creative works (films, books, games, music, art, theater, movements). It pairs an editorial "Museum" with a personal tracker so viewers can see where ideas come from and what they go on to inspire.

The full strategic vision lives in [`docs/vision.md`](docs/vision.md). This repo is the **v0 wedge** — enough to put the vision on a screen and try it.

## Quickstart

```bash
pnpm install
cp .env.example .env.local        # then fill in keys (see below)
pnpm dev                          # starts http://localhost:4321
```

First run will land you at `/_emdash/admin/setup` to register a passkey for the curator account. Once that's done, the seed data populates 12 works, 11 agents, and 14 connections covering literary minimalism (Hemingway → Carver → McCarthy) and a cyberpunk cross-medium lineage (Metropolis → Blade Runner → Akira → Ghost in the Shell → The Matrix → Deus Ex).

## What's in v0

| Surface | Path | Purpose |
| --- | --- | --- |
| Landing | `/` | Featured works in spark-card grid + stats |
| Explore | `/explore` | Works grouped by medium |
| Work page | `/work/[slug]` | Cytoscape lineage neighborhood + theory text on edge click |
| Lineage page | `/lineage/[slug]` | 2-hop graph view |
| Agent page | `/agent/[slug]` | Bio + works the agent contributed to |
| My Lineage | `/me` | Server-side viewer logs + custom lists |
| List page | `/lists/[id]` | View, reorder, "Play through" mode |
| **Curator workspace** | `/curate` | Trading-card grid, modals for create/edit, link-mode for connections, **Smart Add** (paste URL → Claude extracts work + agents + connections) |
| Sign in | `/signin` | Funnels into EmDash auth |
| EmDash admin | `/_emdash/admin` | Native CMS for collection editing |

## Stack

- **Astro 6** in server output mode
- **EmDash 0.9** as the headless CMS (passkey-first auth with magic-link fallback)
- **SQLite via better-sqlite3** for local dev (the data file is `data.db` in the repo root)
- **Cytoscape.js + dagre** for the lineage graph
- **Anthropic SDK** for Smart Add URL extraction (Claude Sonnet 4.5 + tool use)
- **Bespoke CSS** in each component — no Tailwind, just the spark-card vocabulary

## Configuration

Two environment variables, both in `.env.local`:

### `ANTHROPIC_API_KEY` (optional, enables Smart Add)

```
ANTHROPIC_API_KEY=sk-ant-...
```

Without it, the Smart Add input on `/curate` is disabled and the rest of the app works fine.

### `MASPARKLIT_ALLOWED_EMAILS` (optional, locks sign-in)

```
MASPARKLIT_ALLOWED_EMAILS=you@example.com,colleague@example.com
```

When set, [`src/middleware.ts`](src/middleware.ts) intercepts EmDash's magic-link send endpoint and rejects any email not in the allowlist with a 403. Passkey login is unaffected — passkeys require an existing credential, so an attacker can't enroll a new account through it.

When unset, anyone who knows the URL can request a magic link to any email.

## Curator workflow

The curator workspace at `/curate` is the heart of the project. Three ways to add data:

1. **Smart Add** — paste any URL (YouTube oEmbed for video, OG/meta scraping for everything else). Claude extracts a primary work + creators + any explicit influences mentioned in the source. Review modal lets you edit fields and uncheck rows before saving. One save creates everything: work, agents, contributions, connections.
2. **Manual quick-add** (`+ Work`, `+ Agent` buttons or `n`/`a` keys) — modal forms with inline agent creation when adding a work.
3. **Link mode** (`l` key or "Link mode" button) — cards pulse; click source then target to open a connection modal pre-populated with both ends.

Keyboard: `n` new work, `a` new agent, `l` link mode, `/` focus filter, `esc` cancel.

## Schema (EmDash collections)

Defined in [`.emdash/seed.json`](.emdash/seed.json) and applied via `npx emdash seed`:

- `works` — title, year, medium (enum), summary, cover_image, technical_metadata (JSON)
- `agents` — title (name), agent_type (person/organization/group), bio, lifespan, nationality, portrait
- `contributions` — junction: work × agent × role
- `connections` — directed edge: source_work → target_work, type (influence/adaptation/homage/...), portable-text theory, confidence

Plus three viewer-side tables (created via SQL, not collections) for high-velocity user data:

- `ml_logs` — per-user work logs (planned/consuming/done)
- `ml_lists` — per-user custom lists
- `ml_list_items` — list contents

## What's deliberately not here yet

- **Cloudflare D1 + R2 deploy** — the app builds for local Node + SQLite. `better-sqlite3` won't run on Workers; needs a swap to the D1 driver before deploy.
- **Bulk paste import** — Smart Add covers single-URL ingestion. CSV/JSON paste would be additional.
- **Editing existing connections in-place** — delete + recreate is the workaround.
- **Visual comparisons (image pairs)** for connections beyond what fits inline in Portable Text.
- **Multi-curator governance** (MusicBrainz-style draft/review queue from the vision doc) — not needed while sole curator.
- **PinSage / GCN recommendations** — described in the vision doc; out of scope for v0.

## Project layout

```
.emdash/seed.json          EmDash collection definitions + content seed
src/
  layouts/Base.astro       Shared header/footer/CSS variables
  components/
    LineageGraph.astro     Cytoscape island
    LogControls.astro      Per-work logging UI
    WorkCard.astro         Spark card for browse pages
  lib/
    db.ts                  Server-side EmDash content reads
    viewer-db.ts           Server-side viewer logs/lists CRUD
    viewer-state.ts        Client-side fetch wrappers
    auth.ts                currentUser() probe across Astro.locals shapes
    curate-auth.ts         Curator role gate
    curate-db.ts           Server-side EmDash content writes
    smart-add.ts           Anthropic SDK + URL extraction
    url-extract.ts         YouTube oEmbed + HTML/OG scraping
  middleware.ts            Email allowlist gate
  pages/
    index.astro
    explore.astro
    curate.astro           Curator workspace + Smart Add
    me.astro               Viewer dashboard
    work/[slug].astro
    lineage/[slug].astro
    agent/[slug].astro
    lists/[slug].astro
    signin.astro
    api/
      me/                  Auth-gated viewer endpoints
      curate/              Curator endpoints (works, agents, connections, smart-add)
docs/vision.md             Long-form strategic blueprint
```

## Vision

The full architectural ambition — EmDash deep integration, PinSage-inspired Taste Graph, MusicBrainz governance, x402 micropayments for AI-agent access, ALETHEIA GNN moderation — lives in [`docs/vision.md`](docs/vision.md). v0 deliberately ships the lightest version of each idea so the concept can be reacted to before infrastructure is built around it.
