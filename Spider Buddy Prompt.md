# Build: Paper Crawler (spider edition)

## How to give this to your coding agent

1. In this Google Doc, click **File \> Download \> Markdown (.md)**.  
2. Create a new, empty folder and put the downloaded .md file in it.  
3. Open your coding agent (for example Claude Code) in that folder and send: **"Read the .md file in this folder and build the app it describes, step by step."**  
4. When it's done, run `npm run dev` and open [http\://localhost:5173](http://localhost:5173). You need Node 20 or newer.

Everything below is the prompt itself.

---

Build a local web app called **Paper Crawler**. You paste an arXiv link, the paper opens as a clean, LaTeX-looking page, and a small procedural spider crawls over it, following your mouse. As it walks, the words under its legs get marked up with colored boxes, highlights and bold text, like someone annotating the paper. It must run at a steady 60 fps.

There is one character only: the spider. No other avatars.

Work through the steps in order and check each one in the browser before moving on.

---

## 1\. Stack

- Vite \+ React \+ TypeScript for the web app (port **5173**, `strictPort`).  
- A small Express server in TypeScript for the API (port **8787**), run with `tsx watch`. Vite proxies `/api` to it.  
- `cheerio` (and `domhandler` types) for parsing HTML and XML on the server.  
- `concurrently` so `npm run dev` starts both the API and the web app.  
- Node 20 or newer. No database, no login, no LLM, no external APIs other than arXiv.

Scripts: `dev`, `build`, `typecheck`, and `print-paper` (prints a paper's parsed sections in the terminal, with `--full` for all text and `--refresh` to fetch again).

Folders:

```
server/   Express API: arXiv fetching, HTML parsing, disk cache
shared/   Types and arXiv ID parsing used by both sides
src/      React app
  paper/    Paper rendering (each word is its own span)
  stage/    Animation loop, scrolling, auto crawl
  marks/    Mark engine and word analysis
  spider/   The spider
scripts/  print-paper
public/fonts  Latin Modern fonts
```

Fonts: download **Latin Modern Roman 10** (regular, bold, italic, bold italic, .otf) and **Latin Modern Math** (.otf) from CTAN (`fonts/lm` and `fonts/lm-math`, GUST Font License) into `public/fonts/` with a short README naming the source and license. Use `font-display: block` so the page never reflows after the fonts load.

---

## 2\. arXiv input

A shared `parseArxivId(input)` accepts:

- `arxiv.org/abs/<id>`, `arxiv.org/pdf/<id>` (with or without `.pdf`), `arxiv.org/html/<id>`, with or without `https://`, `www.` or `export.`, a version suffix (`v2`), a trailing slash, or a query string.  
- Bare new style IDs (`1706.03762`, `2401.01234v3`) and old style IDs (`hep-th/9901001`, `math.AG/0601001v2`).

It returns `{ base, version, full }`. Old style archive names are lowercased, the subject class uppercased. The cache key replaces `/` with `_`.

---

## 3\. Server

`GET /api/paper/:id` returns a `Paper` JSON. `GET /api/health` returns `{ ok: true }`.

Loading order:

1. **Disk cache**: `cache/<key>.json`. Re-parse if its `parserVersion` is older than the current one. Raw upstream responses are kept in `cache/raw/` so a re-parse never fetches again.  
2. **Metadata** from the arXiv Atom API (`export.arxiv.org/api/query?id_list=<id>`): title, authors, first published date, abs URL, abstract. Serialize API calls with at least 3 s between them, as arXiv asks. If the API answers with no entry (or an error entry), return `not_found`.  
3. **Full text** from `arxiv.org/html/<id>` first, then `ar5iv.labs.arxiv.org/html/<id>`. Accept a page only if it is LaTeXML (contains `ltx_document` and `ltx_title`) and did not redirect to an abs page.  
4. **License** from the arXiv HTML page (`#license-tr`), otherwise from the abs page (`.abs-license a`). Map common Creative Commons and arXiv license URLs to short names.  
5. If there is no full text, show the abstract only, with a note saying so.

Send a plain `User-Agent`, 20 s timeouts. Errors: `bad_id` (400), `not_found` (404), `arxiv_down` (502), `internal` (500), each with a human message. Deduplicate concurrent requests for the same paper.

**Parser** (LaTeXML HTML to simple JSON). Keep: title, authors, front-matter notices, abstract, sections (level 1 to 3, with number and heading), paragraphs, inline math, display equations, citation markers. Drop: figures, tables, floats, footnotes, bibliography, LaTeXML errors, navigation. Details:

- Inline content is a list of runs: text (with bold, italic, sup, sub flags), citation (`[13]`, `[35, 2, 5]` kept as one unit) and math.  
- Math is rebuilt from an allowlist of MathML tags and attributes, so nothing from the source page can run in ours. Keep the TeX source as well.  
- Display equations: one block per equation row, aligned columns merged.  
- Run-in paragraph titles become a bold prefix of the first paragraph.  
- Collapse whitespace and trim paragraph edges.

```ts
type Inline =
  | { t: 'text'; v: string; b?: true; i?: true; s?: 'sup' | 'sub' }
  | { t: 'cite'; v: string }
  | { t: 'math'; mathml: string; tex: string };
type Block = { kind: 'p'; inlines: Inline[] } | { kind: 'eq'; mathml: string; tex: string };
interface Section { id: string; number: string | null; heading: string; level: 1 | 2 | 3; blocks: Block[] }
interface Paper {
  id: string; title: string; authors: string[]; published: string | null; absUrl: string;
  license: { name: string; url: string | null } | null;
  source: 'arxiv-html' | 'ar5iv' | 'abstract-only';
  notices: Block[]; abstract: Block[]; sections: Section[]; parserVersion: number;
}
```

---

## 4\. Start page

Two screens, chosen by the `?paper=` query parameter (use `history.pushState`, handle back and forward).

Start page, centered, slightly above the middle:

- Title "Paper Crawler" (system UI display font, 44 px, weight 600, tight letter spacing).  
- Tagline "Let a spider crawl over a paper." in a dim color.  
- One input (48 px tall, monospace, placeholder "Paste an arXiv link", autofocus) and a "Go" button in warm brown.  
- Invalid input shows "Only arXiv links for now" (empty input: "Paste an arXiv link or ID first") in red below, and a red input border.  
- "Try 1706.03762" as an underlined example link.

While a paper loads, show a skeleton page (shimmering grey lines). Errors show a title, the message, "Back", and "Try again" when it makes sense. If the API cannot be reached, say the server is not running and to start it with `npm run dev`.

---

## 5\. Paper page layout

- **Background** around the paper: oatmeal `#ebe3d3`.  
- **Toolbar** on top (44 px, white, hairline bottom border `#e8e3d7`): "Paper Crawler" (goes home), `arXiv:<id>` in small monospace, then on the right a "Paused · Space to resume" pill when paused, and buttons "Auto crawl `A`", "Clean `C`", "Panel `H`" with small key caps. Active buttons get a brown border and tint.  
- **Paper** on the left, **side panel** on the right taking **20%** of the width (min content width 240 px). `H` hides the panel: it slides out (flex-basis to 0 over 420 ms, ease out) and the paper takes 100%.  
- **The page**: white, 1 px border `#dcd2be`, radius 2 px, no shadow. Text column 720 px wide with 84 px side padding (shrinks on narrow windows), 40 px margin above, 64 px padding top. Body text Latin Modern Roman 18 px, line height 1.62, justified, hyphenated, ink `#1d1b17`, ligatures and kerning on.  
- Title centered, 34 px bold, balanced wrapping. Authors centered, 17 px. Below: `arXiv:<id> · <date>` in monospace 13 px, with the date in a thin outlined box.  
- **Section headings** are dark coffee brown chips (`#6f4a30`) with white monospace bold text, 15 px (14 px for subsections, 13 px for subsubsections), small padding, radius 2 px. "Abstract" uses the same chip.  
- Display equations centered, inline math in Latin Modern Math. Citations in italics. A group of words glued to math never breaks across lines.  
- Footer: thin top rule, monospace 12 px, abs URL, "text from arXiv HTML / ar5iv / arXiv abstract", and the license with a link.  
- Scrollbar thin and light.

**Every word of body text, authors and notices is its own `<span class="w" data-i="N">`**, numbered in reading order across the whole paper. Citations are one span each with class `cite`. Title and headings are not wrapped, so they are never marked. The paper component renders once per paper; everything that changes per frame works on the DOM directly, never through React state.

---

## 6\. The side panel

White, hairline left border, 16 px padding, small uppercase grey section labels.

1. **Spider**: one card with a 120 px tall live preview canvas (the real spider class, drawn at line height 11, wandering a figure-eight with short pauses over faint grey "text" bars) and the text "Spider. Long-legged crawler. Marks every word it walks over." The preview only animates while the panel is open.  
2. **Settings**:  
   - Speed slider, 0 to 1, default **0.6**, shown as 0 to 100\.  
   - Highlight density slider, 0.10 to 0.90, default **0.42**, shown as a percent.  
   - "Clear marks" button. Sliders: 4 px brown filled track, white round thumb with a brown border.  
3. **Keys**: a short list of the shortcuts below.

Settings and the panel's open state persist in `localStorage`.

---

## 7\. The spider (most important part)

Draw it on one transparent overlay `<canvas>` above the paper viewport (`pointer-events: none`), sized to the viewport times `devicePixelRatio`. The spider lives in **page coordinates** (CSS px from the top-left of the page element), so anything planted stays on the same words while the page scrolls. All sizes come from the paper's line height `lh` (read from computed style): drawing unit `L = lh * 0.85`, leg reach `R = 3.5 * L`.

The look is a cellar spider (daddy longlegs), seen from above: long thin straight legs, small glossy black body.

### Body motion (following the target)

- First smooth the raw target with an exponential filter, time constant `lerp(0.12, 0.035, speed)` s (removes hand tremor).  
- Then move the body with a **critically damped spring** toward the smoothed target: stiffness `omega = lerp(3.2, 11, speed)` rad/s, acceleration `omega² · (target − p) − 2 · omega · v`, semi-implicit Euler with substeps of at most 1/120 s.  
- Cap speed at `lerp(380, 1300, speed)` px/s so a fast flick never teleports it.  
- Dead zone: when closer than 0.75 px and slower than 6 px/s, stop completely.  
- No target (paused): velocity decays with `exp(−9·dt)` and stops below 4 px/s.  
- **Heading** turns toward the velocity direction when faster than 25 px/s, with rate `lerp(5, 13, clamp(speed/420))` per second (exponential approach). It starts facing up the page.  
- It never bobs and never snaps.

### Legs: 8 legs, 2 straight segments each, IK knees

Per side (right side shown, the left mirrors), front to back:

| Leg | Hip (forward, side) in L | Rest foot (forward, side) in R | Knee pole (deg from forward) |
| :---- | :---- | :---- | :---- |
| 1 | (0.12, 0.13) | (0.60, 0.72) | 18 |
| 2 | (0.05, 0.17) | (0.20, 0.98) | 58 |
| 3 | (−0.03, 0.17) | (−0.20, 0.98) | 124 |
| 4 | (−0.10, 0.13) | (−0.56, 0.76) | 166 |

- Thigh \= `0.70 R`, shin \= `0.66 R`. Their sum is longer than any rest distance, so knees always bend.  
- **2-bone IK** every frame: knee \= hip \+ thigh at angle `base ± A` (law of cosines). Pick the solution that points most toward the leg's pole direction (rotated into world space), so knees always point outward and never flip.  
- **Feet stay planted** in page space until they need to step.

### Gait

- Two alternating groups of four legs (tetrapod): L1 L3 R2 R4 and L2 L4 R1 R3. So 4 feet are always down.  
- Only one group steps at a time. Each frame, if no group is stepping, compute for each group how far its feet are from their step targets, divided by the threshold. Start the other group if its need is ≥ 1, or the same group again if its need is ≥ 1.15. In the starting group, legs already within 30% of the threshold stay down.  
- Threshold: `0.30 R` while walking. For 0.9 s after stopping, `0.10 R`, which gives one tidy-up step so it settles neatly.  
- **Step target** \= rest position in world space \+ a lead along the velocity (`v · (dur · 0.6 + 0.05)`, capped at `0.45 R`) \+ a small per-step random jitter (up to `0.05 R`), clamped to 90% of the leg's full length from the hip.  
- **Step duration** `lerp(0.17, 0.062, clamp(speed/800)^0.7)` s, times a random 0.9 to 1.1 per step. About 150 ms when creeping, 95 ms walking, 62 ms flat out.  
- **Swing**: ease-in-out from the old spot to the (moving) target, plus an outward arc of `sin(π t) · 0.09 R` away from the hip and a slight `0.05 R` lift up the screen.  
- **Emergency step**: any planted foot further than 98.5% of full leg length from its hip steps at once, regardless of the gait.  
- Use a small seeded PRNG (mulberry32) for the jitter, so it looks natural but repeatable.

### Drawing (back to front)

1. **Silk thread**: from the top edge of the viewport down to the abdomen, `rgba(24, 22, 20, 0.55)`, 1 px, as a quadratic curve. Its top anchor follows the body's x with a 0.3 s lag, so the thread leans when the spider moves sideways.  
2. **Web lines**: thin teal `rgba(32, 178, 170, 0.36)`, 1 px, from the body center to each knee, and between neighboring knees on each side.  
3. **Legs**: `#5b5b5b`, 1.5 px, round caps and joins, hip to knee to foot.  
4. **Joint dots**: `#606060`, radius 2 px at each knee and foot (feet grow by up to 0.6 px while lifted).  
5. **Pedipalps**: two tiny feelers in front of the head, `#1c1c1c`, 1.6 px, points (0.40, ±0.08), (0.56, ±0.15), (0.68, ±0.12) in L, in the body's frame.  
6. **Abdomen**: ellipse centered at −0.86 L behind the body, radii 0.95 L by 0.40 L, filled with a vertical gradient `#2a2a2c` → `#0e0e0f` → `#050505`.  
7. **Head**: ellipse at \+0.16 L, radii 0.30 L by 0.26 L, `#141415`.  
8. **Highlight**: a soft white radial gradient (0.42 alpha at the center, 0.12 at 35%, 0 at the edge) clipped to the abdomen, fixed toward the screen's top-left, so it does not rotate with the body. It reads as glossy.

---

## 8\. Marks

The spider marks the words it walks over.

- **Reach**: every word whose center lies inside an ellipse around the body, **4.025 line heights** wide on each side and **2.3 line heights** up and down (measured in the paper's line height). That is the leg span.  
- Nothing is marked until the spider has moved faster than 30 px/s once, so it can sit on the page untouched.  
- Each word is decided **once**, the first time it is reached.  
- **Deterministic**: every random choice uses `rand01(seed, wordIndex, salt)` with `seed = FNV-1a hash of the arXiv ID` and a murmur3-style finalizer. Opening the same paper again marks the same words the same way.

### Which words

- Only **meaningful** words can get a normal mark: they have letters or digits, are not a lone letter, are not citations, and are not filler words (articles, prepositions, conjunctions, pronouns, helper verbs, connectors such as "the, of, and, we, also, however, thus, i.e., et al").  
- **Density** is the share of meaningful words that get marked.  
- Headings and the title are never marked.

### Styles and weights

| Style | Share | Look |
| :---- | :---- | :---- |
| box | 34% | thin dark outline, `inset 0 0 0 1.5px rgba(38,34,28,0.78)` |
| cyan | 24% | teal fill `#66d6cf`, applied as a **run** |
| bold | 9% | `-webkit-text-stroke: 0.6px currentColor` |
| orange | 10% | fill `#ef6c56`, dark text `#231410`, thin red-brown inset border |
| magenta | 8% | fill `#d93bb1`, white text |
| green | 8% | text `#22914a` \+ 0.35 px stroke |
| pink | 7% | text `#e2457c` \+ 0.35 px stroke |

- **Cyan runs**: 2 to 8 meaningful words in the same paragraph, sweeping left to right 28 ms apart. Filler words inside the run are skipped, not highlighted. A run stops at an already marked or special word.  
- Each mark starts after a small random delay (0 to 70 ms), so a passing spider leaves a ripple instead of a block.  
- **Pop-in** for shaped styles (box, cyan, orange, magenta): a shape the size of the word scales in under the text (`scale 0.35, opacity 0` → `1.12` at 65% → `1`, 120 ms, `cubic-bezier(0.2, 0.7, 0.3, 1)`), then the word's own class takes over and the shape is removed. Words broken across two lines skip the pop.

### Never move text

- Every word reserves its mark padding up front: `.w { padding: 1px 3px; margin: 0 -3px; border-radius: 4px; box-decoration-break: clone; }`. So adding a mark never shifts any text.  
- "Bold" is a text stroke, not a font weight change.

### Special marks

- **Key results**: a number followed by a metric (`28.4 BLEU`, `3.5 days`, `8 GPUs`) or with the unit attached (`92%`, `3.2x`). Metrics: BLEU, accuracy, F1, %, x, ×, params, parameters, GPU(s), day(s), hour(s). They are always marked, whatever the density: the number gets an orange box (`#f28c38`, bold stroke) and the metric bold orange-red text (`#e5533c`), with a short fade in. Normal text size, so nothing moves.  
- **Model name**: detect the paper's main model or method name. Score name-like words (acronyms or CamelCase with 2+ capitals, or a capital plus digits) in the title (6 points before a colon, 2 otherwise), and words introduced in the text by "we propose / introduce / present ..." or "called / named / dubbed X" (3 points each). Ignore words like We, The, Section, Figure, Table. The best score wins. The **first time** the spider reaches that word, it grows to 1.6x, bold, dark green `#1d5a2a` on a light green marker band (`#b5e7a0`), popping in (0.625 → 1.06 → 1, 200 ms). This is the only mark that reflows text: re-measure that paragraph and shift the words after it.

### Speed

- Measure every word box once into a **spatial grid** of 64 px cells, so finding the words near the spider is cheap.  
- Re-measure only when the page width changes or the model name reflows a paragraph (then measure just that paragraph and shift everything after it by the measured offset).  
- **Clear marks** resets every word and removes pending pops. Marking resumes only after the spider has walked 1.5 line heights away from where it stood, so clearing never instantly re-marks the words under it.

---

## 9\. Stage: loop, scrolling, auto crawl

One `requestAnimationFrame` loop: input → spider update → marks → scrolling → draw.

- `dt` is capped at 50 ms. A dev URL option `&timescale=0.25` runs the simulation in slow motion.  
- **No layout reads per frame.** Page offset, viewport size and line height are measured only when something resizes (ResizeObserver, fonts ready, panel toggle). `scrollTop` is tracked from scroll events and our own writes, never read in the loop.  
- **Mouse**: the target is the cursor, converted to page space every frame (scrolling moves the page under a still cursor) and kept 6 px inside the viewport. The spider only follows while the cursor is over the paper, so using the panel does not drag it to the edge.  
- **Spawn**: horizontally centered on the page, 38% down the viewport.  
- **Edge scrolling**: when the spider is in the top or bottom **15%** of the viewport and heading that way, scroll at up to **600 px/s**, ramping with depth into the zone (power 1.5). Write whole device pixels so the canvas and the text never disagree. After the user scrolls with the wheel, leave scrolling to them for 450 ms.

### Auto crawl (A)

The spider works through the paper on its own, hands-free:

- It covers the text **block by block** in reading order (authors line, every paragraph, every display equation; for equations only the formula's width). Headings are crossed on the way.  
- Inside each block it sweeps **left to right in bands** about **2.8 lines apart** (that spacing leaves no gaps, since marks reach 2.3 lines up and down), with a little random jitter per band.  
- Each sweep starts and ends 1% to 7% inside the block edges, with waypoints every 120 to 200 px that drift up and down (at most 0.9 lines) around the band's line, so it never looks like it follows a ruler.  
- At the end of a sweep it swings back to the left a little lower, through one loose midpoint so the return curves, slightly faster (x1.3). Now and then (15%) it pauses 0.15 to 0.45 s at the end of a sweep.  
- A virtual walker with a limited turning rate (`4 · (1 + 140 / max(dist, 20))` rad/s) steers through the waypoints, which turns the chain into soft curves. Pace: `240 + 280 · speed` px/s, slower in sharp turns and when arriving, with a slow "breathing" speed change and a gentle wobble. The walker is the target the spider follows, so the spider's own smoothing still applies.  
- It starts at the block and band under the spider. At the end of the paper it rests.  
- **Camera**: keeps the spider around 45% down the viewport (dead band ±10%), with the scroll speed itself eased (time constant 0.25 s, cap 420 px/s), so the view pans smoothly like a camera.  
- When the layout changes (resize, model name reflow) it keeps its place in the paper.  
- Moving the mouse (more than 2 px, ignoring the browser's synthetic move after a scroll) or pressing A again hands control back.

### Keys

| Key | Action |
| :---- | :---- |
| Mouse | The spider follows the cursor. Near the top or bottom 15% the page scrolls. |
| `Space` | Pause or resume following (no page jump) |
| `A` | Auto crawl on or off |
| `C` | Clean mode: hides the toolbar, the side panel, the scrollbar and the cursor. `C` or `Esc` exits. |
| `H` | Hide or show the side panel |
| `F` | Show the frame rate (fps and ms per frame) in a small dark box at the top-left |

Ignore keys while typing in an input, and when Ctrl, Cmd or Alt is held.

---

## 10\. Done when

- Pasting `https://arxiv.org/abs/1706.03762` opens "Attention Is All You Need" as a clean page with sections, math and a working footer. A second open is instant (cache).  
- The spider follows the mouse smoothly, legs stepping in alternating groups with feet planted between steps, knees always bent outward, silk thread leaning behind it.  
- Words under the legs get marked with the styles above, "28.4 BLEU" gets the orange key result, and "Transformer" gets the big green marker the first time the spider reaches it.  
- No text ever moves when a normal mark appears.  
- A in clean mode crawls the whole paper band by band with a smooth camera, and a mouse move takes over.  
- H slides the panel away and back. The frame rate stays at 60 fps on a normal laptop.  
- `npm run typecheck` passes.