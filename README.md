# zerotrust-cli.com

The website for **[0] ZEROTRUST**: scientific integrity infrastructure for AI-assisted research.

Static HTML, CSS and vanilla JavaScript. No build step, no dependencies, no third-party requests.

## Preview

```sh
python3 -m http.server 4173
# open http://localhost:4173
```

## Layout

```
index.html            Intro, Quickstart, Demo (one page, three sections)
404.html              "[fail] route not found"
assets/css/main.css   All styles; design tokens at the top
assets/js/theme.js    Restores the saved theme before first paint
assets/js/main.js     Theme swatches, copy buttons, evidence field, live demo
assets/fonts/         IBM Plex Sans + Mono, subsetted (SIL OFL, see OFL.txt)
assets/img/           Social card and app icons
brand/                Brand sheets the site is built from (not linked, disallowed in robots.txt)
```

## Before launch

Search `index.html` for `EDIT BEFORE LAUNCH`. Three things are placeholders:

1. **GitHub URL** — `https://github.com/zerotrust-cli/zerotrust` appears in the header, the footer and the JSON-LD block.
2. **Install command** — `pip install zerotrust-cli` appears in the hero and in Quickstart step 01 (both the visible text and the `data-copy` attribute). Publish a real install line only for a package name you control.
3. **Quickstart commands** — `zerotrust run` and `zerotrust verify` follow the brand sheet's illustrative CLI. Swap in the real subcommands and output.

## Domains

`https://zerotrust-cli.com/` is the canonical URL (canonical tag, Open Graph, sitemap, robots.txt). Point `zer0trust.ai` at it with a permanent (301) redirect at the DNS or host level so the two domains do not compete in search.

## Hosting notes

Any static host works with the repository root as the publish directory. For best scores, make sure the host serves Brotli or gzip and long-lived cache headers for `/assets/`.

The page ships a strict Content-Security-Policy as a `<meta>` tag (`script-src 'self'`, no inline scripts or styles). Keep new scripts and styles in external files, or the browser will block them.

## The hero

The hero is one full-window field of `[0]` marks. On load the marks resolve into the text; afterwards the field follows the pointer.

- **Text.** Anything with `data-type` is typed out of the field: `lines` lets each line clear its own width (the headline), `block` clears the paragraph as one shape. Change the words freely; the layout is measured, not hard-coded.
- **Grid.** A cell is `4ch` wide and one row tall. Body text is the field size (four letters to a cell) and the headline is `--h1-scale` times that (set on `.hero` in `main.css`; 1, 2 or 4 keep it locked to the grid). `--f` on `.hero` sets the field size itself.
- **Brightness.** `.field i { opacity }` in `main.css` is how bright a mark is at rest (0.03). Change it there; `main.js` reads it.
- **Clearing.** There is no edge around the text. At rest the marks thin out toward the text block over `REACH` rows, so the words sit in one soft clearing. Marks inside the clearing are still there: a light shows them, dimming over the last `EDGE` rows before a line of text.
- **Pointer.** A soft light eases after the cursor, leaves a faint trace of the exact path for a few seconds, and a click sends a ring out through the field. When nothing is moving, a light runs a short route through the marks on its own. The timings and sizes are the constants in `initHero` in `main.js`.
- **Restraint.** The entrance is skipped for `prefers-reduced-motion`, on any click, key or scroll, and when the page loads already scrolled. Reduced motion also turns off the ripple and the idle routes. Without JavaScript the text is simply there.

## Brand rules the code follows

- Two colors: Carbon and Chalk `#F1F0EB`. Everything else is a tint of those. Carbon is `--carbon` in `main.css`, currently `#0A0A0A` (the brand sheets specify `#151918`). Changing it there recolors the page, the hero and the browser toolbar; the `theme-color` tags in `index.html` and `404.html` and `theme_color` in `site.webmanifest` are static copies to update by hand. The icons and the social card are images and keep the color they were drawn with.
- The hero is always Carbon, in both themes, so in the dark theme the hero, the header and the page are one surface.
- Color supports hierarchy, never trust. Status is always a text label (`[ok]`, `[fail]`, `[skip]`); failure is shown in reverse video, never red.
- The `[0]` mark is set in IBM Plex Mono Medium and is never stretched, recolored or given effects.
- The demo is labelled as an illustrative interface. Its SHA-256 digests and signature check are real (WebCrypto, in the browser).
