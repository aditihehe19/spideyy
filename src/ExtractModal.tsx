import { useState } from 'react';

export function hasChromeExtension(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.runtime?.id && !!chrome.runtime?.sendMessage;
}

/** Load the real floating spider overlay script onto the current page (used when testing outside extension context). */
export function launchLocalOverlay(): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve) => {
    const existing = document.getElementById('__spidey_overlay_root__') as (HTMLElement & { __spideyDestroy?: () => void }) | null;
    if (existing && typeof existing.__spideyDestroy === 'function') {
      existing.__spideyDestroy();
      resolve({ ok: true, message: 'Floating spider closed.' });
      return;
    }
    const s = document.createElement('script');
    s.src = new URL('./overlay.js', window.location.href).href + '?v=' + Date.now();
    s.onload = () => {
      s.remove();
      resolve({
        ok: true,
        message: 'Floating spider launched! Drag the dock, pick markers, or press Esc to close. (For other browser tabs, reload dist/ in chrome://extensions.)',
      });
    };
    s.onerror = () => {
      s.remove();
      resolve({
        ok: false,
        message: 'Could not load overlay.js. Make sure the file exists in public/overlay.js and try reloading.',
      });
    };
    document.head.appendChild(s);
  });
}

export async function sendSpideyToLastTab(): Promise<{ ok: boolean; message: string }> {
  if (!hasChromeExtension()) {
    return launchLocalOverlay();
  }
  try {
    const res = await chrome.runtime.sendMessage({ type: 'spidey:inject-last-tab' }) as { ok?: boolean; message?: string } | undefined;
    if (res?.ok) return { ok: true, message: res.message || 'Spider launched on your other tab! Switch back to see it crawl.' };
    // Fall back to launching the overlay right here if no eligible external tab is open
    if (res?.message && /No webpage tab found|internal\/PDF-viewer/i.test(res.message)) {
      return { ok: false, message: res.message };
    }
    return { ok: false, message: res?.message || 'Switch to a normal webpage tab and right-click → “Send Spidey here”.' };
  } catch (e) {
    return { ok: false, message: (e as Error)?.message || 'Reload Spidey in chrome://extensions and try again.' };
  }
}

export default function ExtractModal({ onClose, speed }: { onClose: () => void; speed: number }) {
  const isExt = hasChromeExtension();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const launchTab = async () => {
    setBusy(true);
    const res = await sendSpideyToLastTab();
    setStatus(res.message);
    setBusy(false);
    if (res.ok && !isExt) onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="z-card modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            <span className="badge-chip zap">Extract</span>
            Take Spider Anywhere
          </h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="modal-body">
          <p>
            Don’t want to upload your file here? Send the original glossy-black spider (keeping your current markers &amp; speed of {Math.round(speed * 100)}) right to wherever you’re reading:
          </p>

          <button className="z-btn on modal-action" onClick={launchTab} disabled={busy}>
            <span>
              <strong>
                {busy
                  ? 'Launching spider…'
                  : isExt
                    ? 'Send Spider to Webpage Tab'
                    : 'Launch Floating Spider Here'}
              </strong>
              <small>
                {isExt
                  ? 'Injects floating spider + mini-dock onto your last active tab (no upload)'
                  : 'Tests the real floating spider + draggable dock right on this page'}
              </small>
            </span>
            <span>→</span>
          </button>

          {!isExt && (
            <button className="z-btn modal-action" onClick={() => { navigator.clipboard?.writeText('chrome://extensions').catch(() => {}); setStatus('Copied chrome://extensions — open it, click Load unpacked, and select k:\\spidey\\dist to use Spidey on other tabs.'); }}>
              <span>
                <strong>Use Across Other Tabs (Extension)</strong>
                <small>Load <code>dist/</code> in <code>chrome://extensions</code> → click to copy URL</small>
              </span>
              <span>Copy</span>
            </button>
          )}

          <div className="modal-box">
            <div className="modal-box-head">
              <span>Local PDF / PPT Tab (file://)</span>
              <span className="badge-chip cyan">No upload</span>
            </div>
            <p>
              1. In <code>chrome://extensions</code> → Spidey → Details, switch on <b>Allow access to file URLs</b>.<br />
              2. Open your PDF/PPT/MD tab in Chrome and click the Spidey icon (or right-click → <b>Send Spidey here</b>).
            </p>
          </div>

          <div className="modal-dashed">
            <b>Outside Chrome (PowerPoint app, Acrobat, Notion):</b> double-click <code>k:\spidey\desktop\Start Spidey Roamer.bat</code> to launch the native transparent click-through Windows spider.
          </div>

          {status && <div className="modal-status">{status}</div>}
        </div>
      </div>
    </div>
  );
}
