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
  if (m.type !== 'download-all') {
    try {
      rt.sendMessage(m).then(() => done?.(undefined), () => done?.(undefined));
    } catch {
      done?.(undefined);
    }
    return;
  }
  let settled = false;
  const finish = (result?: DownloadResult) => {
    if (settled) return;
    settled = true;
    try {
      rt.onMessage.removeListener(on);
    } catch {
      // Chrome already detached this content script after an extension reload.
    }
    done?.(result);
  };
  const on = (x: Msg) => {
    if (x.type === 'download-all-done' && x.job === m.job) finish(x.result);
  };
  try {
    rt.onMessage.addListener(on);
    rt.sendMessage(m).then((reply: { started?: boolean; error?: string } | undefined) => {
      if (reply?.started === true) return;
      finish(reply?.error ? { saved: 0, failed: m.items.map((i) => i.id), where: '', error: reply.error } : undefined);
    }, () => finish());
  } catch {
    finish();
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
