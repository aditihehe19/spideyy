# Spidey (Chrome extension)

A spider crawls over what you read and marks up the words under its legs.
Works on **PDF**, **PowerPoint (.pptx)**, **text / Markdown** files, **arXiv** papers and **any web page**. No server needed.

## Install

`dist/` is a build output and is not stored in git, so build it once (Node 20+):

    npm install
    npm run build

Then:

1. Open `chrome://extensions` and switch on **Developer mode** (top right).
2. Click **Load unpacked** and pick this project's `dist` folder.
3. Pin the spider icon.

`npm run build` also downloads the Latin Modern paper font (arXiv and text files). If you are offline it still builds; those
documents just use a fallback serif until you build again with internet.

## What the toolbar icon does

- **On a normal web page:** puts the floating spider and its dock on that page (click again to remove it).
- **On an arXiv page, or a PDF / .pptx / .txt / .md tab:** opens that paper or file in the Spidey reader.
- **Anywhere else** (new tab, `chrome://` pages): opens the reader. You can also right-click the icon > *Open Spidey reader*.

Other ways in: drop a file on the reader, **Open file**, right-click a link > *Open link in Spidey reader*, or right-click a
page > *Send Spidey here*. For `file://` tabs turn on **Allow access to file URLs** in the extension's Details page.

## Reader keys

Space pause/resume · A auto crawl · C clean mode (Esc exits) · H side panel · F frame rate.
Click anywhere to THWIP the spider there, and click any word to paint it with the selected marker.

## Floating spider (on web pages)

Marks words with the browser's CSS Highlight API, so the page's own HTML is never changed. The dock picks the marker colour,
speed and how many words get marked; it inherits your reader settings. **Alt+P** pauses and **Alt+X** removes the spider.
Space, Escape and typing keep working normally on the site, and the page scrolls when the spider walks near its top or bottom edge.
Needs Chrome 105 or newer.

## Accessibility

In the reader's panel: **Calm motion** (no pops or flashes; on by default if your OS asks for reduced motion) and
**Colour-blind-safe marks** (Okabe-Ito colours, and every colour also gets its own underline pattern).

## Notes and limits

- PDFs: marks are highlights drawn over the page, so the original text stays readable. Scanned PDFs without a text layer
  have nothing to mark. Pages render as you scroll, so very long PDFs open instantly.
- PowerPoint: text, bullets, tables, pictures, colours and grouped shapes are drawn. Charts, SmartArt, animations and
  EMF/WMF images are not. Old `.ppt` and Word files are not supported (save as `.pptx` or PDF first).
- The floating spider cannot reach into iframes, closed shadow DOM or Chrome's built-in PDF viewer; use the reader for PDFs.
- Everything is read in your browser. Nothing is uploaded anywhere (arXiv links fetch from arxiv.org only).
- Permissions: `activeTab`, `scripting`, `contextMenus`, `storage` and arXiv hosts. There is no `tabs` permission, so Chrome shows no
  browsing-history warning.

## Desktop roamer (Windows)

A click-through spider for PowerPoint, Acrobat and other desktop apps. See `desktop/README.md`.

## Development

    npm run watch      # rebuilds dist/ on every change; reload the extension to pick it up
    npm run dev        # the reader as a normal page at http://localhost:5173 (no extension APIs, no arXiv fetching)
    npm test           # unit tests (vitest)
    npm run typecheck
    npm run icons      # regenerate the toolbar icons

Layout: `src/docs/` (pdf, pptx, text readers), `src/arxiv/` (arXiv fetch + parser), `src/stage/` (animation loop, auto crawl),
`src/spider/` (the spider), `src/marks/` (marking engine), `src/overlay/` (floating spider, built to `dist/overlay.js`
from the same spider code), `public/` (manifest, background worker, icons), `tests/`.
