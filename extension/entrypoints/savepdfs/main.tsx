// "Download all submissions" into a folder picked in Settings: the
// background opens this page (lib/savepdfs.ts), since only an extension page
// can write with the folder's handle. It fetches the PDFs one after another
// and writes each as <ID>.pdf. Nothing here leaves the browser.

import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { downloadDir, type DirHandle } from '../../lib/downloaddir';
import { saveToFolder } from '../../lib/savepdfs';
import type { DownloadItem } from '../../lib/bulkdownload';
import type { Msg } from '../../lib/messages';
import '../welcome/style.css';

type State =
  | { kind: 'loading' }
  | { kind: 'allow'; dir: DirHandle; items: DownloadItem[] }
  | { kind: 'saving'; dir: string; done: number; total: number }
  | { kind: 'done'; dir: string; saved: number; failed: string[] }
  | { kind: 'error'; text: string };

function App() {
  const [st, setSt] = useState<State>({ kind: 'loading' });
  const job = new URLSearchParams(location.search).get('job') ?? '';
  // Each file written is reported once, for the manuscript's history.
  const report = (m: Msg) => void chrome.runtime.sendMessage(m).catch(() => undefined);
  const run = async (dir: DirHandle, items: DownloadItem[]) => {
    setSt({ kind: 'saving', dir: dir.name, done: 0, total: items.length });
    const r = await saveToFolder(items, dir, (done) => setSt({ kind: 'saving', dir: dir.name, done, total: items.length }), undefined, undefined, (id) => report({ type: 'folder-saved', job, id }));
    report({ type: 'folder-saved', job, id: null, last: true });
    setSt({ kind: 'done', dir: dir.name, ...r });
  };
  useEffect(() => {
    void (async () => {
      const key = `dljob:${job}`;
      const items = (await chrome.storage.session.get(key))[key] as DownloadItem[] | undefined;
      await chrome.storage.session.remove(key);
      if (!items?.length) return setSt({ kind: 'error', text: 'Nothing to download. Start again from the manuscript list in MC.' });
      const dir = await downloadDir();
      if (!dir) return setSt({ kind: 'error', text: 'No download directory is set. Set one in the side panel’s Settings tab.' });
      if ((await dir.queryPermission?.({ mode: 'readwrite' })) === 'granted') return run(dir, items);
      setSt({ kind: 'allow', dir, items });
    })();
  }, []);

  return (
    <div class="wrap">
      <h1>Downloading <span class="emc">submissions</span></h1>
      <div class="card">
        {st.kind === 'loading' && <p>Starting…</p>}
        {st.kind === 'allow' && (
          <>
            <p>Chrome needs your permission to save into <b>{st.dir.name}</b>.</p>
            <p>
              <button
                onClick={() => {
                  const { dir, items } = st;
                  void Promise.resolve(dir.requestPermission?.({ mode: 'readwrite' })).then((p) => {
                    if (p === 'granted') void run(dir, items);
                    else {
                      report({ type: 'folder-saved', job, id: null, last: true });
                      setSt({ kind: 'error', text: `Chrome didn’t allow saving into ${dir.name}.` });
                    }
                  });
                }}
              >
                Allow saving into {st.dir.name}
              </button>
            </p>
          </>
        )}
        {st.kind === 'saving' && <p>Saving {Math.min(st.done + 1, st.total)} of {st.total} into <b>{st.dir}</b>…</p>}
        {st.kind === 'done' && (
          <>
            <p>Saved {st.saved} {st.saved === 1 ? 'submission' : 'submissions'} into <b>{st.dir}</b>.</p>
            {st.failed.length > 0 && <p>Couldn&rsquo;t save {st.failed.join(', ')}. MC may have logged you out; log in and try again.</p>}
            <p class="muted">You can close this tab.</p>
          </>
        )}
        {st.kind === 'error' && <p>{st.text}</p>}
      </div>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
