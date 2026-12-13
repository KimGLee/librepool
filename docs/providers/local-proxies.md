# Local router proxies: ClawRouter and 9Router

LibrePool is itself a router, but two external local proxies can sit
*behind* it as upstream lanes. Both are OpenAI-compatible, run on your own
machine, and hold their own provider credentials — LibrePool only forwards
requests (and its stored key) to them.

| Lane | Proxy | Endpoint | Stored key in LibrePool |
|---|---|---|---|
| `clawrouter` | BlockRun ClawRouter (`npx @blockrun/xclawrouter`) | `http://localhost:8402/v1` | the dummy `x402` |
| `9router` | 9Router (`9router`, https://9router.com) | `http://localhost:20128/v1` | your 9Router dashboard API key |

`npm run dev:full` can start either sidecar for you (non-fatal: if the proxy
fails to start, the router/client/catalog stack keeps running). Sidecars run
pinned package versions via `npx` with a minimal environment (no shell
secrets forwarded), and `dev:full` polls the proxy's `/models` until it
answers — on first run the download can take a minute; until then key
validation/route attempts fail with connection-refused, which does not
disable your key.

- **ClawRouter**: automatic when `BLOCKRUN_API_KEY` is set (env or root
  `.env`), or force with `LIBREPOOL_CLAWROUTER=1`. Off with
  `LIBREPOOL_CLAWROUTER=0` or `LIBREPOOL_NO_CLAWROUTER=1`. The key is passed
  to the proxy process only.
- **9Router**: explicit opt-in `LIBREPOOL_9ROUTER=1` (its providers connect
  via dashboard OAuth, which cannot be inferred from an env key). Off with
  `LIBREPOOL_NO_9ROUTER=1`. Connect providers at
  http://localhost:20128/dashboard, then paste the dashboard API key into
  LibrePool's Keys page.

## ClawRouter (`clawrouter`)

Start it yourself with:

```bash
export BLOCKRUN_API_KEY=brk_...
npx @blockrun/xclawrouter
```

Useful model ids (the signed catalog seeds the documented free roster):

- `blockrun/auto` — ClawRouter's own 15-dimension smart routing
- `free/nemotron-3.5-lightning` (default free), `free/nemotron-3-ultra-550b`,
  `free/nemotron-3-nano-omni-30b-a3b-reasoning`, `free/north-mini-code`,
  `free/laguna-xs-2.1`, `free/llama-3.2-11b-vision`, `free/muse-glimmer-30b`

Because ClawRouter routes these itself, the model a response names may
legitimately differ from the alias you requested — this lane therefore has
no exact-model identity guard. (The direct `blockrun` lane, which talks to
`https://api.blockrun.ai/v1`, keeps the strict guard; see
[gizmo-blockrun.md](./gizmo-blockrun.md).) Free ids need no funded BlockRun
balance; paid routes settle via the proxy's own account key or x402 wallet.

## 9Router (`9router`)

Start it yourself with:

```bash
npm install -g 9router
9router   # dashboard + API at http://localhost:20128
```

Then connect providers in the dashboard (OAuth subscriptions, API keys, or
free lanes such as Kiro / OpenCode Free) and copy the dashboard API key into
LibrePool. Seeded ids are the documented Kiro free tier (`kr/claude-sonnet-4.5`,
`kr/claude-haiku-4.5`, `kr/glm-5`, `kr/MiniMax-M2.5`, `kr/qwen3-coder-next`,
`kr/deepseek-3.2`); other ids are `<prefix>/<model>` (e.g. `glm/glm-5.1`,
`cc/claude-opus-4-7`) or names of combos you define in 9Router — add those as
custom models, since combo names are yours alone. Like ClawRouter, combo
responses may name the serving member rather than the combo, so there is no
identity guard here either.

Not to be confused with the remote `router9` platform
(`api.router9.com`) — a different, hosted gateway with its own key.
