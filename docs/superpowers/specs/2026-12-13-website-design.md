# librepool.com website

## Why

LibrePool has no site of its own, and its README screenshots and graphics still carry upstream's name. The site
should make a developer understand it in one scroll, and get it running.

## Goals

- Say what LibrePool is and show it working: a rate limit hit, then the request moving to another provider.
- Elegant scroll-driven transitions, in the spirit of Apple's device launch pages.
- One-click copy of the install commands.

**Not now:** a sponsor button, pricing, download buttons (no release yet), store badges, blog, docs hosting, other languages.

**Anti-goals:** copying Apple's or upstream's design; claims the product cannot back; scrolling that feels hijacked
or slow; tracking or cookies.

## The page

Dark by default with a light mode, large type, one accent color, lots of space. Each block is one screen.

```
1  HERO        "Free AI model tiers. One API."   [copy install]  [GitHub]
               As you scroll, the headline shrinks away and the dashboard rises into view.
2  FAILOVER    (pinned)  app ── request ──> Provider A  ✕ 429
                                      └──> Provider B  ✓ answer
               Scrolling moves the request. Three short captions fade in turn.
3  PROVIDERS   129 supported, counting up. Names drift in.
               "108 models from 15 providers ready out of the box; add a key to pick more."
4  DASHBOARD   (pinned)  One window; its screen cross-fades Models -> Keys -> Playground -> Analytics.
5  QUICK START Three steps, revealed one by one.
6  TOOLS       Claude Code, Codex, Gemini CLI, Cursor, Cline ... a grid.
7  FOOTER      GitHub, MIT, credit to FreeLLMAPI.
```

Motion rules:

- Scroll position drives the motion and reverses when you scroll up. The page never takes over scrolling: no
  snapping, no momentum changes.
- Only movement, scale and fade, so it stays smooth.
- With "reduce motion" on, or without JavaScript, every block is plain, static and complete.
- On narrow screens nothing is pinned; blocks fade in as they arrive.

### Revision after the first preview (2026-12-13)

The owner asked for a bigger screenshot and a richer page. This replaces the block list above where they differ:

1. Hero: the screenshot now keeps zooming past the window width as you scroll.
2. Failover (unchanged).
3. Providers: the count, then provider names sliding in opposite directions.
4. Dashboard tour: Keys, Models, Playground (Analytics was left out: it has nothing to show without real traffic).
5. Features: seven cards, each with a small animated drawing.
6. Quick start in three steps, 7. coding tools, 8. closing call to action, 9. footer.

## Approaches

**Building it**

1. **Plain HTML, CSS and one small script (chosen).** No dependencies, loads fast, easy to host. More hand-written
   markup.
2. Astro. Nicer to split into components and add pages later; adds a toolchain for one page.
3. The dashboard's React + Vite setup. Familiar, but ships a framework to show a brochure.

**Animating it**

1. **`position: sticky` plus a script that writes each block's scroll progress to a CSS variable (chosen).** A few
   dozen lines, works in current browsers.
2. CSS scroll-driven animations. No script, but Firefox does not fully support them yet.
3. GSAP ScrollTrigger. The most capable, but a dependency and more than this page needs.

The build choice was made earlier in conversation; the animation choice is the author's call.

## Constraints

- Lives in `site/`, deployed to librepool.com as Cloudflare Workers static assets (`wrangler.jsonc`). No build step.
- Every number on the page matches the README.
- No third-party requests: system fonts, local images.
- Keyboard accessible, readable contrast in both themes.
- Screenshots are retaken from a running LibrePool with demo data: no real keys, names or usage.
- Provider names in the failover animation are generic, so it claims nothing about a real provider's limits.

## Owner's steps

- In Cloudflare, create a Workers application from the Git repository (deploy command `npx wrangler deploy`), then
  attach librepool.com to it.

## Left to the builder

Exact copy, accent color, type scale and timing. The hero and failover blocks are built first and shown before the
rest, so the feel can be judged early.

## Done when

The page works on desktop and phone widths, in Chrome, Safari and Firefox, with reduce-motion on, and with
JavaScript off; and it makes no request outside librepool.com.
