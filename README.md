# Spidey (Chrome extension)

A spider crawls over what you read and marks up the words under its legs.
Works on **PDF**, **PowerPoint (.pptx)**, **text / Markdown** files and **arXiv** papers. No server needed.

## Install (2 minutes)

A ready-to-load build is in `dist/`.

1. Open `chrome://extensions` and switch on **Developer mode** (top right).
2. Click **Load unpacked** and pick this project's `dist` folder.
3. Pin the spider icon. Click it to open Spidey.

For the Latin Modern paper font (arXiv and text files), build once with internet access:
`npm install && npm run build` (this downloads the fonts and refreshes `dist/`, then press the reload arrow on the extension).

## Opening things

- **Drop a file** on the Spidey page, or click **Open file**. Works for any local file, no permissions needed.
- **Click the toolbar icon while a PDF, .pptx, .txt or .md tab is open** (including `file://` ones) and Spidey opens that file.
  For `file://` tabs, turn on **Allow access to file URLs** under the extension's Details page in `chrome://extensions`.
  For files on websites, Spidey asks once for permission to read that site.
- **Right-click a link** > "Open link in Spidey".
- On an **arXiv page**, the icon opens that paper. You can also paste a link or ID into Spidey.

## Keys

Space pause/resume · A auto crawl · C clean mode (Esc exits) · H side panel · F frame rate.

## Notes and limits

- PDFs: marks are highlights drawn over the page, so the original text stays readable. Scanned PDFs without a text layer
  have nothing to mark. Pages render as you scroll, so very long PDFs open instantly.
- PowerPoint: text, bullets, tables, pictures, colours and grouped shapes are drawn. Charts, SmartArt, animations and
  EMF/WMF images are not. Old `.ppt` and Word files are not supported (save as `.pptx` or PDF first).
- Everything is read in your browser. Nothing is uploaded anywhere (arXiv links fetch from arxiv.org only).

## Development

    npm install
    npm run watch      # rebuilds dist/ on every change; reload the extension to pick it up
    npm run dev        # or run the page at http://localhost:5173 (no extension APIs, no arXiv fetching)
    npm run typecheck
    npm run icons      # regenerate the toolbar icons

Layout: `src/docs/` (pdf, pptx, text readers), `src/arxiv/` (arXiv fetch + parser), `src/stage/` (animation loop,
auto crawl), `src/spider/` (the spider), `src/marks/` (marking engine), `public/` (manifest, background worker, icons).
