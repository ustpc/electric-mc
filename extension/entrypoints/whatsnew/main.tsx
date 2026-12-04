// Mount the extension's release-information page in its bundled document.
// The component first shows announcements shipped with the installed version.
// Public release history is downloaded only after an explicit button click.
// Keep this entry point small so the same component can be previewed locally.
// Neither opening this page nor installing an update makes a network request.
import { render } from 'preact';
import { App } from './app';
render(<App />, document.getElementById('app')!);
