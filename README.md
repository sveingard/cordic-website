# Cordic website

The marketing site for Cordic: the homepage (`/`) and Why Cordic (`/why-cordic`), built from the
"Cordic homepage concepts" design canvas and hosted on Cloudflare Pages.

## How it fits together

```
source/canvas/   the six design files exported from the canvas (homepage C8 parts 1–3, Why Cordic parts 1–3)
source/assets.tsv  canvas upload id → image file name in public/assets/img
src/             hand-written pieces: dc-lite.js (renderer), forms.js (demo form), site.css (fonts, base, phone fixes)
tools/build.mjs  turns source/ into the finished site in public/
tools/serve.mjs  local preview that behaves like Cloudflare Pages
public/assets/   images and fonts (committed); the build writes the pages and scripts next to them
```

The build joins each page's three canvas parts into one page, rewrites links between parts, pre-renders
everything to plain HTML (fast, and readable by search engines), and adds a few KB of JavaScript so the
interactive parts keep working: the night-shift player, skill switches, autonomy levels, Ask Miles prompts,
call steps and the sticky chip bar on Why Cordic.

## Updating the site after a design change

1. Copy the changed `.dc.html` files from the canvas into `source/canvas/` (same names).
2. New images: add them to `public/assets/img/` and a line to `source/assets.tsv`. The build stops and
   names any canvas upload it doesn't know.
3. Optional local check: `npm install` (once), `npm run build`, `npm run serve`, then open http://localhost:8788.
4. Commit and push to `main`. Cloudflare Pages runs the build and deploys within a minute or two.

## Cloudflare Pages settings

- Build command: `npm ci && npm run build`
- Build output directory: `public`
- Environment variable `PREVIEW_PASSWORD`: the preview password. Change it there and redeploy to change the password;
  remove it to take the password page away.

The build fails loudly, rather than quietly shipping something broken, if a canvas link has no site
target, a patch no longer matches, or a `{{hole}}` is left unrendered.

## Staging vs production

`npm run build` makes a **staging** build: `noindex` on every page, `robots.txt` blocks crawlers, and the
demo form says it isn't connected. For launch:

```
STAGING=0 SITE_URL=https://www.cordic.com npm run build
```

## Before launch

- **Demo form**: `src/forms.js` → `submitLead()` only logs to the console. Connect it to wherever leads
  should go (a Cloudflare Pages Function, the CRM's form endpoint, or email).
- **Placeholders still in the design**: the pilot film slot on the homepage,
  `[Name], [Fleet, town]` on the "Such a joy to use" quote, `[fleet, town]`, `[X] hours`, and the
  bracketed beta and operator quotes on Why Cordic.
- **"+15 / See all" partners link** points to `#partners`, which doesn't exist yet.
- **Footer links** (Miles AI · Dispatch · SuperYes · Careers · Contact) are plain text in the design.
- **Hero screenshot** (`miles-agents-screen.jpg`) still shows the old six agents; swap it for a current one.
