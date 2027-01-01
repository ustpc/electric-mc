import { describe, expect, it, vi } from 'vitest';
import { PdfZoom, PDF_ZOOM_CHECKS_MS, PDF_ZOOM_WINDOW_MS } from '../lib/pdfzoom';

const manual = { mode: 'manual', scope: 'per-tab' } as chrome.tabs.ZoomSettings;
const auto = { mode: 'automatic', scope: 'per-origin' } as chrome.tabs.ZoomSettings;

describe('PdfZoom', () => {
  it("puts the zoom back after the viewer's own fit, only for a few seconds", async () => {
    let t = 0;
    const api = { setZoom: vi.fn(async () => {}), getZoomSettings: vi.fn(async () => manual), getZoom: vi.fn(async () => 1.5) };
    const z = new PdfZoom(api, () => t, () => {}, () => {});
    await z.opened(7, 150);
    expect(api.setZoom).toHaveBeenLastCalledWith(7, 1.5);
    z.changed({ tabId: 7, newZoomFactor: 0.73, zoomSettings: manual });
    expect(api.setZoom).toHaveBeenCalledTimes(2);
    z.changed({ tabId: 7, newZoomFactor: 1.5, zoomSettings: manual });
    expect(api.setZoom).toHaveBeenCalledTimes(2);
    t = PDF_ZOOM_WINDOW_MS + 1;
    z.changed({ tabId: 7, newZoomFactor: 2, zoomSettings: manual });
    expect(api.setZoom).toHaveBeenCalledTimes(2);
  });

  it('never changes an origin-wide zoom, and does nothing when off', async () => {
    const api = { setZoom: vi.fn(async () => {}), getZoomSettings: vi.fn(async () => auto), getZoom: vi.fn(async () => 1) };
    const later: (() => void)[] = [];
    const z = new PdfZoom(api, () => 0, () => {}, (fn) => void later.push(fn));
    await z.opened(7, 150);
    z.changed({ tabId: 7, newZoomFactor: 1, zoomSettings: auto });
    expect(api.setZoom).not.toHaveBeenCalled();
    await z.opened(8, 0);
    z.changed({ tabId: 8, newZoomFactor: 0.7, zoomSettings: manual });
    later.forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 0));
    expect(api.setZoom).not.toHaveBeenCalled();
  });

  it('reads the zoom back and puts it back when the viewer changed it with no event', async () => {
    let t = 0;
    let zoom = 1;
    const notes: [string, unknown][] = [];
    const later: [() => void, number][] = [];
    const api = { setZoom: vi.fn(async (_: number, f: number) => void (zoom = f)), getZoomSettings: vi.fn(async () => manual), getZoom: vi.fn(async () => zoom) };
    const z = new PdfZoom(api, () => t, (e, d) => void notes.push([e, d]), (fn, ms) => void later.push([fn, ms]));
    await z.opened(7, 150);
    expect(later.map(([, ms]) => ms)).toEqual(PDF_ZOOM_CHECKS_MS);
    zoom = 1; // the viewer's fit, unreported
    t = 500;
    later[0]![0]();
    await vi.waitFor(() => expect(api.setZoom).toHaveBeenCalledTimes(2));
    expect(notes.at(-1)).toEqual(['PDF zoom checked', { from: 100, to: 150, ms: 500 }]);
    t = 1500;
    later[1]![0](); // already right
    await new Promise((r) => setTimeout(r, 0));
    expect(api.setZoom).toHaveBeenCalledTimes(2);
    await z.opened(7, 150); // a newer PDF: the old checks stop
    zoom = 1;
    later[2]![0]();
    await new Promise((r) => setTimeout(r, 0));
    expect(api.setZoom).toHaveBeenCalledTimes(3);
  });

  it('forgets an earlier PDF zoom when a PDF opens with PDF zoom off', async () => {
    const later: (() => void)[] = [];
    const api = { setZoom: vi.fn(async () => {}), getZoomSettings: vi.fn(async () => manual), getZoom: vi.fn(async () => 1) };
    const z = new PdfZoom(api, () => 0, () => {}, (fn) => void later.push(fn));
    await z.opened(7, 150);
    expect(api.setZoom).toHaveBeenCalledTimes(1);
    await z.opened(7, 0);
    z.changed({ tabId: 7, newZoomFactor: 1, zoomSettings: manual });
    later.forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 0));
    expect(api.setZoom).toHaveBeenCalledTimes(1);
  });
});
