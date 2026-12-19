// MID hover cards and the right-click Audit context on MC's pages (lib/midhover.ts).

import { installMidHoverViaRuntime } from '../midhover';
import type { Feature } from './feature';

export function midCards(): Feature {
  let uninstall: (() => void) | null = null;
  let pattern: string | undefined;
  return {
    id: 'midcards',
    onPage({ doc, settings }) {
      pattern = settings.idPattern;
      if (settings.midTooltips && !uninstall) uninstall = installMidHoverViaRuntime(doc, () => pattern, false);
      if (!settings.midTooltips && uninstall) {
        uninstall();
        uninstall = null;
      }
    },
    off() {
      uninstall?.();
      uninstall = null;
    },
  };
}
