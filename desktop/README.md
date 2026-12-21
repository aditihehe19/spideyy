# Spidey Desktop Roamer (Windows)

A lightweight, **zero-dependency** floating desktop spider that crawls transparently over **PowerPoint, Adobe Acrobat, PDF viewers, Notion, VS Code, Chrome, or any Windows app** — with true OS click-through so your clicks, scrolling, and typing pass straight through to the app underneath.

## Launch

Double-click **`Start Spidey Roamer.bat`** in this `desktop` folder (it works from wherever you put the project).

Or from a terminal:

```powershell
cd desktop
python spidey_roamer.py
```

## Floating Dock Controls

- **Drag `● SPIDEY`** to move the dock anywhere on screen.
- **`Follow` / `Auto`** — track your mouse cursor across all apps, or let Spidey roam on its own.
- **`Pause` / `Resume`** — freeze the spider in place.
- **`Mark`** — drop hollow comic highlighter frames (`pink`, `cyan`, `yellow`, `orange`) under the spider so text inside slides/PDFs stays readable.
- **Speed slider** — adjust crawl speed live.
- **`Sz:S / M / L`** — change spider size.
- **`Undo` / `Clr`** — undo the last highlight frame or clear all.
- **`–`** — collapse the dock into a tiny `● SPIDEY +` pill.
- **`✕`** — close Spidey Roamer completely.

## Global Hotkeys (work even while using PowerPoint / Acrobat)

| Hotkey | Action |
|---|---|
| `Ctrl + Alt + P` | Pause / resume |
| `Ctrl + Alt + M` | Toggle marker frames on/off |
| `Ctrl + Alt + C` | Clear all marker frames |
| `Ctrl + Alt + Q` | Quit Desktop Roamer |
