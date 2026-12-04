// "Download all submissions" on MC's manuscript lists (lib/bulkdownload.ts).

import { removeDownloadAll, showDownloadAll, type DownloadResult } from '../bulkdownload';
import type { Msg } from '../messages';
import type { Feature } from './feature';

/** Send a message and hand its answer back (the background replies when the PDFs are saved). */
function ask(m: Msg, done?: (r: DownloadResult | undefined) => void): void {
  try {
    chrome.runtime.sendMessage(m).then((r: DownloadResult | undefined) => done?.(r), () => done?.(undefined));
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
