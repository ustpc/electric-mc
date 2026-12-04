// "Download all submissions" on MC's manuscript lists (lib/bulkdownload.ts).

import { removeDownloadAll, showDownloadAll, type DownloadResult } from '../bulkdownload';
import type { Msg } from '../messages';
import type { Feature } from './feature';

/**
 * Send a message and hand its answer back. A download-all batch is answered
 * twice: at once, and with the result when the PDFs are saved (a
 * download-all-done message to this tab).
 */
export function ask(m: Msg, done?: (r: DownloadResult | undefined) => void, rt: Pick<typeof chrome.runtime, 'sendMessage' | 'onMessage'> = chrome.runtime): void {
  try {
    if (m.type !== 'download-all') {
      rt.sendMessage(m).then(() => done?.(undefined), () => done?.(undefined));
      return;
    }
    const on = (x: Msg) => {
      if (x.type !== 'download-all-done' || x.job !== m.job) return;
      rt.onMessage.removeListener(on);
      done?.(x.result);
    };
    rt.onMessage.addListener(on);
    rt.sendMessage(m).catch(() => {
      rt.onMessage.removeListener(on);
      done?.(undefined);
    });
  } catch {
    done?.(undefined);
  }
}

export function downloadAllSubmissions(): Feature {
  return {
    id: 'download-all',
    onPage({ doc, settings }) {
      showDownloadAll(doc, settings.idPattern, ask);
    },
    off(doc) {
      removeDownloadAll(doc);
    },
  };
}
