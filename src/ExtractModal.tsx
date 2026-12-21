import { useState } from 'react';

export function hasChromeExtension(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.runtime?.id;
}

/** Dev page only (no extension): run the real overlay right on this page, using the shared spider code. */
export async function launchLocalOverlay(): Promise<{ ok: boolean; message: string }> {
  try {
    const existing = document.getElementById('__spidey_overlay_root__');
    const { toggleOverlay } = await import('./overlay/overlay');
    await toggleOverlay();
    return { ok: true, message: existing ? 'Floating spider closed.' : 'Floating spider launched! Drag the dock, pick a marker, press Alt+X to close.' };
  } catch (e) {
    return { ok: false, message: 'Could not start the floating spider: ' + ((e as Error)?.message ?? 'unknown error') };
  }
}

export const TAKE_THERE_STEPS = 'Open any web page and click the Spidey icon in the toolbar (or right-click the page and choose “Send Spidey here”).';

/** Extension: Chrome only lets us add the spider to a page from that page, so we explain how. Dev page: launch it here. */
export async function takeSpiderToTab(): Promise<{ ok: boolean; message: string }> {
  return hasChromeExtension() ? { ok: true, message: TAKE_THERE_STEPS } : launchLocalOverlay();
}

export default function ExtractModal({ onClose, speed }: { onClose: () => void; speed: number }) {
  const isExt = hasChromeExtension();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const launch = async () => {
    setBusy(true);
    const res = await launchLocalOverlay();
    setStatus(res.message);
    setBusy(false);
    if (res.ok) onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="z-card modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Take the spider anywhere">
        <div className="modal-head">
          <h3>
            <span className="badge-chip zap">Extract</span>
            Take Spider Anywhere
          </h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="modal-body">
          <p>
            Read somewhere else? The same glossy-black spider can crawl over any web page, with your marker and speed settings (speed {Math.round(speed * 100)}) and nothing uploaded.
          </p>

          {isExt ? (
            <div className="modal-box">
              <div className="modal-box-head">
                <span>On any web page</span>
                <span className="badge-chip cyan">One click</span>
              </div>
              <p>
                1. Open the page you want to read.<br />
                2. Click the <b>Spidey icon</b> in the toolbar, or right-click the page and choose <b>Send Spidey here</b>.<br />
                3. Use the dock to pick colours. <b>Alt+P</b> pauses, <b>Alt+X</b> removes the spider. Space and Esc keep working on the site.
              </p>
            </div>
          ) : (
            <>
              <button className="z-btn on modal-action" onClick={launch} disabled={busy}>
                <span>
                  <strong>{busy ? 'Launching spider…' : 'Launch Floating Spider Here'}</strong>
                  <small>Try the real floating spider and draggable dock on this page</small>
                </span>
                <span>→</span>
              </button>
              <button className="z-btn modal-action" onClick={() => { void navigator.clipboard?.writeText('chrome://extensions').catch(() => undefined); setStatus('Copied chrome://extensions. Open it, turn on Developer mode, click Load unpacked and pick the dist folder to use Spidey on other tabs.'); }}>
                <span>
                  <strong>Use Across Other Tabs (Extension)</strong>
                  <small>Run <code>npm run build</code>, then load <code>dist/</code> in <code>chrome://extensions</code></small>
                </span>
                <span>Copy</span>
              </button>
            </>
          )}

          <div className="modal-box">
            <div className="modal-box-head">
              <span>Local PDF / PPT tab (file://)</span>
              <span className="badge-chip cyan">No upload</span>
            </div>
            <p>
              1. In <code>chrome://extensions</code> → Spidey → Details, switch on <b>Allow access to file URLs</b>.<br />
              2. Open your PDF, PPTX or Markdown file in Chrome and click the Spidey icon.
            </p>
          </div>

          <div className="modal-dashed">
            <b>Outside Chrome (PowerPoint app, Acrobat, Notion):</b> on Windows, double-click <code>Start Spidey Roamer.bat</code> in the <code>desktop</code> folder of this project for the click-through desktop spider.
          </div>

          {status && <div className="modal-status" role="status">{status}</div>}
        </div>
      </div>
    </div>
  );
}
