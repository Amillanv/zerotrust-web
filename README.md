# zerotrust-cli.com

The website for **[0] ZEROTRUST**: your agent shouldn't grade its own homework.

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
assets/js/cases.js    The demo's example projects and wording
assets/fonts/         IBM Plex Sans + Mono, subsetted (SIL OFL, see OFL.txt)
assets/img/           Social card (og-alpha2.png) and app icons
brand/                Brand sheets the site is built from (not linked, disallowed in robots.txt)
```

## What the page says about zerotrust

The quickstart, the "How it works" section and the demo follow the repository
`https://github.com/Amillanv/zerotrust` at the tag `v0.1.0-alpha.2`: its README, SPEC.md and source.
Most sentences in those sections are sentences of that README or SPEC.

- **At each release**, search `index.html`, `llms.txt`, `assets/js/cases.js` and this file for `0.1.0-alpha.2` and update each place: the header tag, the hero line, the JSON-LD block, the quickstart, the "Today" label and the footer.
- **Program output on the page is the output of the released program.** Run the release and compare: the quickstart lines, and the `validate` lines of the demo (`judgment` in `assets/js/main.js`).
- **A new social card gets a new file name** (`og-alpha2.png`), and `og:image` in `index.html` names it. Social networks keep the image of a URL that they saw before.
- **When a CSS or JS file changes**, change the number after `?v=` in `index.html` (four lines in the head) and `404.html` (two lines). Browsers keep those files for a while, and GitHub Pages tells them to for 10 minutes. With an old script the new page shows an empty demo.
- **No `pip install` and no `cargo install zerotrust`.** zerotrust is not on PyPI or crates.io, and the packages with that name there are from other people.
- **"Today" and "Tomorrow"** under the demo are the README table and the stages of SPEC.md that are not built. When a stage ships, move its row.

## The demo

`assets/js/cases.js` has the example projects and all of the demo's wording. `initDemo` in `assets/js/main.js` has the logic.

- The page copies the check of `zerotrust verify`: SHA-256 of each protected file in blocks of 1 MiB, a manifest in the program's text format, one seal signed with a key made in the browser (the private key is dropped at once), and output lines in the program's format (`PASS seal 1 SHA256:...`, `FAIL <path>: changed, size A to B (+N), block 1`, `FAIL zerotrust.yaml: the policy changed`).
- A project has protected files, the agent's work, and one result file. A change to the agent's work or to the result gives `PASS`, and the line under the terminal says why: that is the honest part, keep it.
- `validate` is not copied: its lines are scripted. After a `PASS` with a changed result file, the terminal types `zerotrust validate --key owner_key` and the lines that the program prints for `REJECTED`, with the status 10. `measured` in `cases.js` is what the sealed scoring prints for each project. The byte count of the `Measurement` line is computed, with the newline. After a `FAIL` there is no `validate`: the program stops there also. "verify again" repeats `verify` only. The page says below the demo what is real and what is scripted: keep that paragraph true.
- The projects are short stand-ins with general names ("GPU kernels", "Protein folding"). Do not use the name of another person's project without permission. zerotrust has no adapter for a benchmark. Do not add a number or a file that could pass for real output of such a project.
- The "Test suite" project uses the real policy of the zerotrust repository. The repository's CI does not run `zerotrust verify`, so the page does not say that it does.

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
- **Pointer.** The pointer is a flashlight: a soft light eases after it and leaves a faint trace of the exact path for a few seconds. A click sends a ring out through the field. Nothing lights up on its own. The timings and sizes are the constants in `initHero` in `main.js`.
- **Eyes.** Each mark is an eye, and it shuts when it is seen: a mark that a light reaches turns from `[0]` to `[-]`, and opens again as the light leaves it. `SHUT_AT` and `OPEN_AT` in `initHero` set how lit a mark must be. The entrance does not shut them: there the marks are turning into text.
- **Restraint.** The entrance is skipped for `prefers-reduced-motion`, on any click, key or scroll, and when the page loads already scrolled. Reduced motion also turns off the ripple. Without JavaScript the text is simply there.
- **Screen readers.** The headline is in the HTML in full. While it waits it is transparent, not hidden, and while it types the `h1` has its full sentence as `aria-label` and the single letters are `aria-hidden`. Thus the heading is never one letter.

## The cell

In section 01.1 the mark is also a cell with an agent in it. At rest it is `[0]`. Then the cell opens, the 0 becomes a face, it looks around, pushes each wall, and settles back into the mark.

- **Markup.** One element, `.cell`, in `index.html`. Copy it to show the cell somewhere else: `main.js` starts every `.cell-mark` on the page.
- **Frames.** `CELL_FRAMES` in `main.js`: the five characters between the walls, and how long each stays. Keep each frame five characters long.
- **Restraint.** It plays only while it is on screen, and pointing at it starts it at once. With `prefers-reduced-motion` the agent is shown still. Only transforms move, so the page does not shift. The header signature is not animated.

## The chain in the footer, and the signature

The six marks in the footer watch. Each 0 moves a hair inside its brackets toward the pointer. With no pointer to follow (a phone, or a still mouse) they look around on their own, and each one blinks at its own moment. `initEyes` in `main.js` has it; `REACH_X` and `REACH_Y` set how far a 0 can move. It runs only while the footer is on screen, and not at all with `prefers-reduced-motion`.

The 0 of the signature in the header does the same, more quietly: it follows the mouse and blinks, and on a phone it only blinks. A blink is a CSS class (`shut`), not a change of text, so the link keeps its name.

## Brand rules the code follows

- Two colors: Carbon and Chalk `#F1F0EB`. Everything else is a tint of those. Carbon is `--carbon` in `main.css`, currently `#0A0A0A` (the brand sheets specify `#151918`). Changing it there recolors the page, the hero and the browser toolbar; the `theme-color` tags in `index.html` and `404.html` and `theme_color` in `site.webmanifest` are static copies to update by hand. The icons and the social card are images and keep the color they were drawn with.
- The hero is always Carbon, in both themes, so in the dark theme the hero, the header and the page are one surface.
- Color supports hierarchy, never trust. Status is always a text label (`[ok]`, `[fail]`, `[skip]`); failure is shown in reverse video, never red.
- The `[0]` mark is set in IBM Plex Mono Medium and is never stretched or recolored. One exception, by the owner's choice: in the header signature and the footer chain the 0 moves a hair inside its brackets and blinks.
- The demo is labelled as an illustrative interface. Its SHA-256 digests and signature check are real (WebCrypto, in the browser).
