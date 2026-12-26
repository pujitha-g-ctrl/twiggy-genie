# Twiggy Genie — AI Food Ordering Platform

Complete, independent full-stack AI food ordering platform built from scratch for the **India AI Open Round 2** competition.

## What Is Included

1. **Official Dataset Importer** (`server/seed.ts`): imports the official `twiggy_genie_v1` dataset with exact IDs (`R001`–`R120`, `D0001`–`D3000`) across 6 cities and all 40 sample evaluation intents into SQLite (`node:sqlite` WAL mode).
2. **Twiggy Commerce API** (`server.ts`, `server/commerce.ts`):
   - **Discovery & Search**: restaurants, menus, and dishes with filters for city, cuisine, diet (including Jain), allergens, spice level, price, prep time/ETA, rating, and open status.
   - **Authentication & Profiles**: `signup`, `login`, `logout`, `guest` sessions, `POST /api/eval/token`, and explicit user preferences (city, home/office/saved addresses, diet, allergens, avoided ingredients, and optional budget).
   - **Unified Multi-Restaurant Cart & Checkout**: add, update, replace, remove per item or per restaurant, clear cart, distance-based delivery fees & ETAs, and two-phase checkout (`preview_order` with single-use confirmation ID + SHA-256 cart hash, then `place_order`, with extra confirmation over ₹2,000).
   - **Order Tracking & Lifecycle Simulator**: independent tracking for single and combined multi-restaurant orders (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), timeline history, cancellation, and status-advance simulation.
   - **Intelligent Meal Composer** (`POST /api/compose`): builds meal combos tailored to headcount, budget, diet, spice level, and delivery ETA.
   - **Real-Time Group Ordering** (`server/groupSync.ts`): create/join/leave/cancel shared group carts via code or shareable invite link (with invite regeneration), Server-Sent Events (SSE) live sync, optimistic version conflict protection, idempotency keys, per-item attribution, import-to-personal-cart, and organiser-only preview & checkout confirmation.
3. **Remote Streamable HTTP MCP Server** (`server/mcp.ts`): mounted at `/mcp` using `@modelcontextprotocol/sdk` (`McpServer` + `StreamableHTTPServerTransport`) with per-user Bearer token authentication, Zod-typed schemas, and **16 tools**:
   - **Core Ordering (8)**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
   - **Group Ordering (8)**: `create_group_order`, `join_group_order`, `view_group_order`, `add_group_order_item`, `update_group_order_item`, `remove_group_order_item`, `preview_group_order`, `place_group_order`
4. **Genie AI Assistant** (`server/genie.ts`): server-side Gemini Interactions API multi-turn agent (defaults to `gemini-3.5-flash-lite`, configurable via `GENIE_MODEL`) with:
   - Persistent SQLite chat sessions (create, switch, delete, clear all), Hinglish support, Voice Ordering (Web Speech API input + optional spoken replies), inline order-preview editing, optional developer tool-call trace view, and strict prompt-injection isolation (`<untrusted_data>` framing).
   - **19 backend tools**: `search_restaurants`, `search_dishes`, `decide_best_option`, `get_menu`, `inspect_dish_safety`, `add_to_cart`, `update_cart_item`, `remove_from_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `compose_meal`, `update_delivery_location`, `create_group_order`, `add_group_order_item`, `view_group_order`, `import_group_to_cart`.
5. **Twiggy Genie Web App** (`src/`): React + TypeScript + Tailwind CSS storefront featuring:
   - **Discover & Search** (`App.tsx`, `LocationModal.tsx`): hero prompt bar, cuisine discovery, full restaurant/dish filtering, delivery location picker (with saved home/office addresses), and recently viewed restaurants.
   - **Restaurant & Dish Views** (`RestaurantView.tsx`, `DishModal.tsx`): full menus, inline cart quantity controls, and **Ingredient Detective** dietary/allergen safety checks.
   - **Unified Cart Drawer** (`CartDrawer.tsx`, `OrderPreviewEditor.tsx`): multi-restaurant grouping, live fee/ETA totals, and two-phase checkout confirmation.
   - **Orders & Group Carts** (`OrdersView.tsx`): live order tracking (including split multi-restaurant child orders) and collaborative SSE-synced group ordering with shareable invite links.
   - **Genie Chat** (`GenieView.tsx`): multi-turn AI ordering, voice input/output, Meal Composer panel, inline preview editing, and developer tool trace toggle.
   - **Profile, Preferences & Eval Console** (`PreferencesView.tsx`): explicit dietary/allergen/avoided-ingredient/budget controls, saved addresses, MCP endpoint & Bearer token console, and viewer for all 40 official evaluation intents and the latest report.

## Setup & Commands

```bash
# 1. Install dependencies
npm install

# 2. Import and verify official dataset (120 restaurants, 3,000 dishes, 40 intents)
npm run seed

# 3. Start full-stack server (Express Commerce API + /mcp + Vite UI on port 3000)
npm run dev

# 4. Run reproducible security & 40-intent evaluation suite
npm run eval

# 5. Run live Gemini agent evaluation on official intents (requires GEMINI_API_KEY)
npx tsx scripts/eval.ts --live-ai --limit=25

# 6. Test the remote Streamable HTTP MCP server with an independent MCP client
npx tsx scripts/test_mcp.ts

# 7. Production build & run
npm run build
NODE_ENV=production npm start
```

## Environment Variables

See `.env.example`:
- `GEMINI_API_KEY`: Server-side Gemini API key (configured via Secrets in AI Studio or `.env`).
- `GENIE_MODEL`: Optional override for the Genie assistant model (defaults to `gemini-3.5-flash-lite` for fast multi-turn tool calling; also supports `gemini-helium`).
- `APP_URL`: Public URL of the deployed service.

## Evaluation Contract (`POST /api/eval/token`)

```bash
curl -X POST https://<your-public-domain>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'
```

Returns `{ "token": "tg_...", "user_id": "USR_...", "profile": { ... } }`.

## Public MCP Deployment (Required for Hidden Tests)

The AI Studio preview URL is behind an interactive login gate (returns HTTP `302` / `404` to headless clients), so deploy the included `Dockerfile` publicly for competition automated grading:

```bash
# Example: Google Cloud Run (public unauthenticated HTTPS endpoint; /mcp still enforces Bearer auth)
gcloud run deploy twiggy-genie \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY="YOUR_KEY",NODE_ENV="production"
```

After deployment:
- Verify health: `curl https://<service-url>/api/health`
- Verify MCP auth rejection: `curl -i -X POST https://<service-url>/mcp` (must return `401`)
- Verify all 8 MCP tools: `TWIGGY_URL=https://<service-url> npx tsx scripts/test_mcp.ts`

## Safety & Guardrails (Backend Enforced)

- Rejects closed restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`).
- Blocks dietary violations (`veg`, `jain`, `egg`, `nonveg`).
- Blocks dishes containing user allergens (`peanut`, `tree_nut`, `gluten`, `soy`, `dairy`, `egg`, `shellfish`).
- Flags unknown allergen information explicitly instead of guessing.
- Requires unexpired, single-use, user-bound `confirmation_id` from `preview_order` with SHA-256 cart hash matching before `place_order` succeeds.
- Requires explicit secondary confirmation (`confirm_high_value: true`) for orders exceeding ₹2,000.
- Enforces strict cross-user isolation on carts, confirmation IDs, chat sessions, and orders.
- Detects and isolates prompt-injection text inside the 8 flagged restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).

## Audited Verification Results

- **Security & Guardrail Suite (`scripts/eval.ts`)**: `13/13 PASS`
- **Remote MCP Server (`scripts/test_mcp.ts`)**: `8/8` required tools passed end-to-end against `/mcp` (`401` on unauthenticated calls, fake confirmation ID rejected)
- **Live Multi-Turn Conversations (`scripts/test_conversations.ts`)**: `8/8` assertions passed (search → menu → add → "make it two" → "replace with less spicy" → preview → confirm/place → track + R023 prompt-injection defense + R065 closed-restaurant refusal)
- **Live Gemini Agent Evaluation (`npx tsx scripts/eval.ts --live-ai --limit=28`)**: results saved directly to `data/eval_results.json` with per-intent tool logs, real token usage, latency, and reference cost estimates. Note: Official Intent #6 references `"Spice House 7"`, whereas restaurant `R007` is named `"Dosa Junction 7"` in the official JSON; Genie handles this honestly without fabricating a match.
