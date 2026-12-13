# Gizmo and BlockRun

Both providers use bearer API keys. Add a key in **Keys**, or import
`GIZMO_API_KEY=...` / `BLOCKRUN_API_KEY=...`. Model rows come from the signed
hosted catalog (Gizmo: exclusively; BlockRun: the seeded zero-priced roster
below, kept current by the catalog scraper). Existing Premium-now /
Free-after-15-days behavior is unchanged. For BlockRun's separate LOCAL
ClawRouter proxy (`localhost:8402`, `blockrun/auto` + `free/*` aliases), see
[local-proxies.md](./local-proxies.md).

## Gizmo

- Base URL: `https://api.gizmoplatforms.com/api/v1`
- Authentication check: `GET /models` (authenticated).
- Free plan: 1,000 zero-cost-model requests per calendar month, shared across
  account keys and models. Only tested `:free` routes qualify without a card.
- Text chat and SSE streaming are supported. Tool calling, image/audio
  messages, structured-output controls and unlisted sampling fields are not.
  Non-text/tool messages fail explicitly instead of being silently discarded.
- The documented default output allowance is 1,024 tokens; upstream maximum
  is 32,768. Existing operator/context caps still apply.

The six catalog candidates tested on 2026-10-03 are Qwen3.8 27B, Nemotron 3.5
Lightning, Nemotron 3 Ultra, Nemotron 3 Super, Laguna XS2.1 and Laguna S2.1.
Successful responses reported zero cost. Metered GLM and DeepSeek routes
required a payment method and are excluded.

[Official API documentation](https://gizmoplatforms.com/developers?tab=docs).

## BlockRun

- API-key base URL: `https://api.blockrun.ai/v1` (not the wallet/x402 host).
- Authentication check: `GET /account`, without generating tokens. A depleted
  prepaid balance does not itself invalidate a key or prevent $0 routes.
- Free routes are ongoing zero-priced, rate-limited models, not monthly cash
  credits. Paid models in the same roster are not automatically added.
- The provider can silently substitute a different free model with HTTP 200.
  Non-streaming responses and every streamed chunk must identify the requested
  model exactly; otherwise the adapter raises 502 before forwarding that data.

The four exact-model chat candidates tested on 2026-10-03 are Nemotron 3 Nano
Omni, Llama 3.2 11B Vision, Muse Glimmer 30B and Laguna XS2.1. Ledger charges
settled at $0. Tools/vision capabilities are not inferred from model names;
the initial catalog publishes conservatively tested text-chat routes.

Since 2026-12-13 the catalog also seeds the live zero-priced roster from
`GET https://api.blockrun.ai/v1/models` (`billing_mode: "free"`, available,
$0/$0 pricing, chat category — 9 ids that day: Nemotron 3.5 Super 120B,
Nemotron 3 Nano Omni, Nemotron 3.5 Lightning, Nemotron 3 Ultra 550B, Laguna
XS 2.1, Nemotron 3.5 Bolt, MiniMax M3.1 Flash, Step 5 Preview, Inkling 2
Small; a catalog scraper carries the same filter but api.blockrun.ai/robots.txt
disallows /v1/, so its polls skip by default — the roster is hand-verified
against the live list until an operator decision unblocks polling). BlockRun periodically
withholds free ids (`available: false`) when an upstream provider's terms
change, so the roster rotates — re-verify by hand against the live list until polling is unblocked.
Serving of the seeded roster is unprobed (no BlockRun key held by the feed
service); rows publish conservatively as text chat (`supportsTools` /
`supportsVision` false) until serving is probed.

[API-key documentation](https://blockrun.ai/docs/getting-started/enterprise-api)
and [free-model policy](https://blockrun.ai/free).
