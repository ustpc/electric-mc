# Electric MC website

Zola builds the public overview, brief user guide, What's New, release history and
privacy policy at `https://ustpc.github.io/electric-mc/`.

Install [Zola 0.22.1](https://github.com/getzola/zola/releases/tag/v0.22.1),
Node.js 22+ and Make, then run these from the repository root:

```sh
make site-check     # build, check Markdown links, inspect the generated artifact
make site-serve     # local Zola preview; stop with Ctrl-C
make site-build     # production output in website/public/
```

`ZOLA` optionally selects the Zola executable. `SITE_BASE_URL` optionally overrides
the production URL for `site-build` and `site-check`; it must include the desired
path prefix. Neither is a secret. Other project environment variables do not
affect the site. `site-serve` uses Zola's local URL, which it prints when ready.

## Content sources

- Edit `content/guide.md` for the guide and `templates/index.html` for the overview.
- Edit `extension/CHANGELOG.md` and bump `extension/package.json` together. Every
  site build regenerates `data/releases.toml` and `static/releases.json`; do not maintain a second release
  history. The newest heading must match the package version. These are source
  versions, including test builds, rather than a claim of Web Store availability.
- Edit `doc/Privacy Policy.md` for privacy decisions. Preparation generates
  `content/privacy.md`, making its planning-document links absolute GitHub URLs.
- Edit `data/announcements.json` for curated major-release summaries. The app
  bundles this same file for its offline What's New page. Versions and dates must
  match the changelog; keep newest first. Do not put full release history here.
- Check the public Chrome Web Store listing before updating `data/store.json`.
  Record its version, update date and the date checked. Source versions and store
  availability are separate; the build does not infer store approval from a tag.
- The icon is copied from `extension/public/icon/128.png`. All assets are local.
  The homepage loads only `image-viewer.js`; no analytics, third-party code,
  third-party fonts or external images are loaded. Artifact checks permit that
  one local module and reject other scripts or inline code.

The generated data, privacy page, icon and `public/` are ignored. Restart the
preview after changing an owning source outside `website/` so it is regenerated.
No real journal data, logs, captures or contents of `var/` belong on this site.

## Release information for the app

The public endpoints under `https://ustpc.github.io/electric-mc/` are:

- `whats-new/`: curated major-update summaries, shared with the bundled app page.
- `releases/`: complete Markdown release notes, with anchors such as `#v0.0.118`.
- `releases.json`: machine-readable UTF-8 JSON. This is generated data, not code.

Feed schema version 1 contains `schema_version: 1`, `source: {version, date}`,
`store: {version, updated, checked}`, and `releases`, newest first. Each release
has `version`, ISO `date`, `notes` (raw Markdown), and `highlights` (an array of
plain strings, empty for releases without a major announcement). Versions are
numeric `major.minor.patch` strings. The source record equals the first release;
store metadata records an observed listing, not a promise of current approval.
Consumers should reject unsupported schema versions. Additive fields may be
ignored; breaking changes require a new schema version and consumer update.

Settings → What's new opens the bundled app page without a request. Its
**Download release notes** button fetches the fixed public JSON URL with no
cookies, referrer or MC information. It validates the contract, limits responses
to 2 MiB with a ten-second timeout, and shows downloaded Markdown as plain text.
Errors remain visible and bundled notes stay available. No permissions or remote
executable code are added. Settings also links directly to the public pages.
GitHub Pages supplies public CORS headers; the app uses ordinary CORS fetches
rather than requesting another extension host permission.

## Synthetic screenshots

Clicking a homepage screenshot opens a native modal viewer. Close it with the
visible Close button, Escape, or a click outside the viewer. The browser manages
focus and returns it to the thumbnail. A bounds-checked fallback supplies outside
clicks where `closedby` is unavailable. Without JavaScript or native dialog
support, the original JPEG links remain usable.

The homepage screenshots are browser captures of the invented fixtures in
`examples/`, using the extension's actual restyling, buttons, arrows, radio-row,
search, AE-menu and queue-annotation functions. The notes and Seen views render
the real side panel with a local in-memory Chrome API adapter. No real MC page,
record, journal artwork or person's details is used. The legacy icons and page
chrome are illustrative; these are examples of behavior, not journal captures.
The radio form and document arrows follow the generic UI reference images
provided by the user; the reference captures themselves are not published.
Radio screenshots include a decorative cursor marker at the recorded click
position. Both select Minor Revision: the original requires clicking the circle;
the enhanced example clicks the row. The AE menu shows two AEs and two columnists,
plus a section head, with invented names and areas.
The Seen example docks the real panel against the right edge of a synthetic
journal page; it does not show the separate pop-out window.

After installing the extension's development dependencies, run `make site-demo`
and open `http://127.0.0.1:1112/?feature=fonts`. Features are `fonts`, `buttons`,
`arrows`, `width`, `radio`, `notes`, `search`, `team`, `actions` and `seen`.
Append `&after=1` for enhancements. For `radio`, click the Minor Revision circle
in the before view and the middle of its row in the after view;
choose E-MC notes or Seen in the real panel; open the Assign Associate Editor drop-down for `team`.
Capture at a 1280-pixel viewport, cropping to height 440 (620 for notes and team,
720 for the docked Seen view), and save JPEGs in `static/screenshots/`.
Use the same framing for each pair.
For `radio`, crop the control frame to 640 × 600 pixels; for `arrows`, crop its
frame and navigation to 640 × 220. These close-ups keep the controls legible.
The panel captures currently show source version 0.0.118 and invented January dates.

`make site-demo-build` builds without starting the server. Both targets write
only `.tmp/website-demo/`. Zola publishes only the screenshots, not the fixture
scripts or adapter. The fixtures require no environment variables, credentials,
MC connection or notes server. Stop the local server with Ctrl-C when finished.
`http://127.0.0.1:1112/releases.html` previews the app's real release reader;
its button downloads the generated feed from the local fixture server.
`make release-check` builds the extension and checks its bundled page and real
CORS transport in a fresh Chromium profile. It requires the extension's existing
Playwright Chromium installation. This local check does not establish that the
production feed has been deployed.

## GitHub Pages

`.github/workflows/pages.yml` runs `make site-check` on pull requests to `main`
changing `website/**` or the workflow itself. Automatic deployment runs only for
pushes to `main` changing `website/**`. It pins Zola and verifies the downloaded binary archive's
SHA-256. Pull requests build an artifact without deploying. A successful build
on `main` publishes `website/public/` through GitHub's Pages artifact deployment;
there is no generated `gh-pages` branch and no second publishing workflow.
Extension-only changes, including a version bump, changelog or privacy update,
do not trigger a website deployment. Include an appropriate `website/` change
(such as an announcement or checked store metadata) when publishing release
information, or explicitly dispatch **Website** on `main` to rebuild it.

Initial setup: a repository administrator enables **Settings → Pages → Build and
deployment → Source: GitHub Actions**. The `github-pages` environment must permit
deployments from `main`. No personal access token or AWS credentials are needed;
the deployment job alone receives `pages: write` and `id-token: write`.

After merging, inspect the **Website** workflow for that exact commit and open
the home, guide, What's New, release notes, JSON feed and privacy pages at the production URL. A local
build or a successful pull-request build does not establish that Pages is live.
Manual runs also deploy only when the selected ref is `main`.
