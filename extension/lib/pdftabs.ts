// "Download all submissions" (lib/bulkdownload.ts) through MC's own pages.
// MC's View Submission link opens a page whose scripts make the PDF, so the
// PDF's address can't be had by asking for that page. Instead, as a person
// would, each one is opened in a background tab and left to MC; when a PDF
// shows up in that tab, or in a window it opens, the content script there
// says so ('pdf-opened'), its address is taken, and the tabs are closed.

type Tabs = {
  create(o: { url: string; active: boolean }): Promise<{ id?: number }>;
  remove(id: number): Promise<void>;
};

interface Wait {
  group: Set<number>;
  resolve: (url: string | null) => void;
}

export class PdfTabs {
  private waits = new Map<number, Wait>();

  constructor(private tabs: Tabs, private timeoutMs = 90_000) {}

  /** Open `url` in a background tab; resolves to the PDF address it ends at, or null on time-out. */
  async open(url: string): Promise<string | null> {
    const tab = await this.tabs.create({ url, active: false });
    if (tab.id === undefined) return null;
    const id = tab.id;
    const group = new Set([id]);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pdf = await new Promise<string | null>((resolve) => {
      this.waits.set(id, { group, resolve });
      timer = setTimeout(() => resolve(null), this.timeoutMs);
    });
    clearTimeout(timer);
    this.waits.delete(id);
    await Promise.all([...group].map((t) => this.tabs.remove(t).catch(() => {})));
    return pdf;
  }

  /** A new tab: one opened by a tab we're watching joins its group. */
  created(tab: { id?: number; openerTabId?: number }): void {
    if (tab.id === undefined || tab.openerTabId === undefined) return;
    for (const w of this.waits.values()) if (w.group.has(tab.openerTabId)) w.group.add(tab.id);
  }

  /** A PDF opened in `tabId`. True when it was one of ours. */
  pdfOpened(tabId: number, url: string | undefined): boolean {
    for (const w of this.waits.values()) {
      if (!w.group.has(tabId)) continue;
      w.resolve(url ?? null);
      return true;
    }
    return false;
  }

  /** Is this tab one we opened (or one it opened)? */
  owns(tabId: number): boolean {
    for (const w of this.waits.values()) if (w.group.has(tabId)) return true;
    return false;
  }
}
