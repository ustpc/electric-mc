// "+ Search" puts the cursor in MC's search box (lib/searchfocus.ts).

import { focusAfterToggle } from '../searchfocus';
import type { Feature } from './feature';

export function searchFocus(): Feature {
  return {
    id: 'searchfocus',
    start({ doc, clicks, current }) {
      clicks.add('act', (e) => {
        if (current()) focusAfterToggle(doc, e);
      });
    },
    onPage() {},
  };
}
