// Open MC's PDFs at a chosen zoom. Chrome's PDF viewer can't be scripted,
// and a #zoom= fragment only counts on the first load, but the viewer's zoom
// is its tab's zoom (manual, per tab), so the background sets that. The
// viewer sets its own fit-to-width zoom once the file has loaded, so for a
// few seconds after a PDF opens any zoom it sets is put back to ours; after
// that the person's own zooming is left alone. Only a per-tab zoom is ever
// changed: an origin-wide zoom would enlarge every MC page.

/**
 * How long after a PDF opens the viewer's own zoom is overridden. The viewer
 * fits the page once the file has loaded, which for a large PDF can come
 * after 4 seconds (0.9.20: was 4000).
 */
export const PDF_ZOOM_WINDOW_MS = 10_000;

/**
 * When the zoom is read back after a PDF opens. Chrome doesn't always report
 * the viewer's own fit as a zoom change (0.9.21 logs: the PDF showed at 100%
 * with no change event after ours), so it is checked as well (0.9.22).
 */
export const PDF_ZOOM_CHECKS_MS = [500, 1500, 3000, 6000];

export interface ZoomApi {
  setZoom(tabId: number, factor: number): Promise<void>;
  getZoomSettings(tabId: number): Promise<chrome.tabs.ZoomSettings>;
  getZoom(tabId: number): Promise<number>;
}

const perTab = (s: chrome.tabs.ZoomSettings | undefined) => s?.mode === 'manual' && s?.scope === 'per-tab';

export class PdfZoom {
  private until = new Map<number, { at: number; factor: number; opened: number }>();
  constructor(
    private api: ZoomApi,
    private now: () => number = Date.now,
    private note: (event: string, data: unknown) => void = () => {},
    private later: (fn: () => void, ms: number) => void = (fn, ms) => void setTimeout(fn, ms),
  ) {}

  /** A PDF opened in this tab; percent is the zoom wanted (0: leave Chrome's). */
  async opened(tabId: number, percent: number): Promise<void> {
    if (!percent) {
      // A PDF zoom set for an earlier PDF in this tab no longer applies.
      this.until.delete(tabId);
      return this.note('PDF opened', { pdfZoom: 0 });
    }
    const factor = percent / 100;
    this.until.set(tabId, { at: this.now() + PDF_ZOOM_WINDOW_MS, factor, opened: this.now() });
    const s = await this.api.getZoomSettings(tabId).catch(() => undefined);
    const set = perTab(s) ? await this.api.setZoom(tabId, factor).then(() => 'set', (e: unknown) => String(e)) : 'waiting for the viewer';
    this.note('PDF opened', { pdfZoom: percent, mode: s?.mode, scope: s?.scope, set });
    const opened = this.until.get(tabId);
    for (const ms of PDF_ZOOM_CHECKS_MS) this.later(() => void this.check(tabId, opened), ms);
  }

  /** Read the zoom back and put ours back if the viewer changed it unreported. */
  async check(tabId: number, opened?: { at: number; factor: number; opened: number }): Promise<void> {
    const want = this.until.get(tabId);
    // A newer PDF in the same tab has its own checks.
    if (!want || want !== opened || this.now() > want.at) return;
    const [s, now] = await Promise.all([this.api.getZoomSettings(tabId), this.api.getZoom(tabId)]).catch(() => [undefined, undefined]);
    if (now === undefined || !perTab(s) || Math.abs(now - want.factor) < 0.005) return;
    await this.api.setZoom(tabId, want.factor).then(
      () => this.note('PDF zoom checked', { from: Math.round(now * 100), to: Math.round(want.factor * 100), ms: this.now() - want.opened }),
      (e: unknown) => this.note('PDF zoom failed', String(e)),
    );
  }

  /** chrome.tabs.onZoomChange. */
  changed(z: { tabId: number; newZoomFactor: number; zoomSettings: chrome.tabs.ZoomSettings }): void {
    const want = this.until.get(z.tabId);
    if (!want) return;
    if (this.now() > want.at) {
      this.until.delete(z.tabId);
      return;
    }
    if (Math.abs(z.newZoomFactor - want.factor) < 0.005) return;
    if (!perTab(z.zoomSettings)) {
      // Numbers only: why a zoom was left alone, for the log.
      this.note('PDF zoom left', { to: Math.round(z.newZoomFactor * 100), mode: z.zoomSettings.mode, scope: z.zoomSettings.scope, ms: this.now() - want.opened });
      return;
    }
    void this.api.setZoom(z.tabId, want.factor).then(
      () => this.note('PDF zoom set', { from: Math.round(z.newZoomFactor * 100), to: Math.round(want.factor * 100), ms: this.now() - want.opened }),
      (e: unknown) => this.note('PDF zoom failed', String(e)),
    );
  }

  closed(tabId: number): void {
    this.until.delete(tabId);
  }
}
