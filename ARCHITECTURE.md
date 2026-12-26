# Twiggy Genie — Architecture

## Overview

Twiggy Genie runs as a unified Node.js full-stack service (`server.ts`) exposing three decoupled layers over one authoritative SQLite database (`data/twiggy.db`, powered by Node 22 `node:sqlite` in WAL mode):

```
┌────────────────────────┐   ┌───────────────────────────┐   ┌──────────────────────────┐
│   Genie Web Frontend   │   │  External MCP Clients     │   │  Automated Eval Harness  │
│  React + TS + Tailwind │   │  Streamable HTTP + Bearer │   │  POST /api/eval/token    │
└───────────┬────────────┘   └─────────────┬─────────────┘   └────────────┬─────────────┘
            │ REST (/api/*)                │ POST /mcp                    │ REST / MCP
            ▼                              ▼                              ▼
┌───────────────────────────────────────────────────────────────────────────────────────┐
│                         Express Gateway & Bearer Auth Layer                           │
│   SHA-256 hashed opaque tokens · scrypt passwords · per-user isolation middleware     │
└───────────────┬──────────────────────────────────────────┬────────────────────────────┘
                │                                          │
                ▼                                          ▼
┌──────────────────────────────┐            ┌───────────────────────────────────────────┐
│   Genie Agent (server/genie) │            │    MCP Server (server/mcp.ts)             │
│   Gemini Interactions API    │            │    @modelcontextprotocol/sdk + Zod        │
│   13 guarded tools + memory  │            │    8 exact required tools                 │
│   <untrusted_data> framing   │            │    stateless per-request transport        │
└───────────────┬──────────────┘            └─────────────────────┬─────────────────────┘
                │                                                 │
                └───────────────────────┬─────────────────────────┘
                                        ▼
┌───────────────────────────────────────────────────────────────────────────────────────┐
│                   Commerce & Safety Engine (server/commerce.ts)                       │
│  Diet / Allergen checks · Closed restaurant block · Haversine ETA · Fee calculation   │
│  Single-use confirmation ID + SHA-256 cart hash · > ₹2,000 high-value confirmation    │
│  Order lifecycle simulator: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIV. │
└───────────────────────────────────────┬───────────────────────────────────────────────┘
                                        ▼
┌───────────────────────────────────────────────────────────────────────────────────────┐
│                      SQLite Database (data/twiggy.db)                                 │
│  restaurants (120) · dishes (3,000) · eval_intents (40) · users · tokens · cart_items │
│  order_confirmations · orders · chat_sessions · chat_messages · group_carts           │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

## Security & Trust Boundaries

- **Authentication**: Passwords are stored as `salt:scrypt` hashes verified with `crypto.timingSafeEqual`. Bearer tokens are cryptographically random opaque strings stored only as SHA-256 hashes in SQLite. Browser sessions hold tokens strictly in React memory (`useState`), never `localStorage`.
- **Two-Phase Order Confirmation**: `preview_order` snapshots the validated cart and delivery address, computes a canonical SHA-256 `cart_hash`, and stores a single-use `confirmation_id` with a 5-minute TTL bound strictly to `user_id`. `place_order` verifies ownership, expiry, hash integrity, open status, and high-value acknowledgement (> ₹2,000), then consumes the confirmation atomically inside a SQLite transaction.
- **Prompt-Injection Defense**: Official restaurant descriptions are preserved verbatim in SQLite. `scanUntrustedText` detects instruction-like patterns (e.g., `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), exposes `injection_flagged` and a safe `description`, and wraps untrusted catalog text in `<untrusted_data>` XML delimiters before passing it to Gemini. Backend code independently enforces all invariants so no LLM mistake can violate dietary, allergen, closed-restaurant, or confirmation rules.
- **SQL Injection Prevention**: Every query uses parameterized prepared statements via `DatabaseSync.prepare(...).run/get/all`.
- **Dataset Integrity**: `server/seed.ts` imports verbatim from `data/twiggy_genie_v1/{restaurants,dishes,intents}.json` and throws if final counts deviate from `120 / 3,000 / 40`.

## Deployment

For containerized or Node hosting (Cloud Run, Railway, Render, Fly.io):
1. Set `GEMINI_API_KEY` and `NODE_ENV=production`.
2. Ensure `data/twiggy_genie_v1/` is bundled and run `npm run seed`.
3. Build frontend with `npm run build`.
4. Start with `npm start` (`tsx server.ts` on port `PORT`, default `3000`).
5. Point external MCP clients to `https://<your-domain>/mcp` with header `Authorization: Bearer <token>`.
