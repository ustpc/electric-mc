# Electric MC website

Zola builds the public overview, brief user guide, complete release history and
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
  site build regenerates `data/releases.toml`; do not maintain a second release
  history. The newest heading must match the package version. These are source
  versions, including test builds, rather than a claim of Web Store availability.
- Edit `doc/Privacy Policy.md` for privacy decisions. Preparation generates
  `content/privacy.md`, making its planning-document links absolute GitHub URLs.
- The icon is copied from `extension/public/icon/128.png`. The other assets are
  local; no analytics, scripts, third-party fonts or external images are loaded.

The generated data, privacy page, icon and `public/` are ignored. Restart the
preview after changing an owning source outside `website/` so it is regenerated.
No real journal data, logs, captures or contents of `var/` belong on this site.

## GitHub Pages

`.github/workflows/pages.yml` runs `make site-check` on relevant pull requests
and pushes to `main`. It pins Zola and verifies the downloaded binary archive's
SHA-256. Pull requests build an artifact without deploying. A successful build
on `main` publishes `website/public/` through GitHub's Pages artifact deployment;
there is no generated `gh-pages` branch and no second publishing workflow.
Unrelated extension changes do not trigger a website deployment.

Initial setup: a repository administrator enables **Settings → Pages → Build and
deployment → Source: GitHub Actions**. The `github-pages` environment must permit
deployments from `main`. No personal access token or AWS credentials are needed;
the deployment job alone receives `pages: write` and `id-token: write`.

After merging, inspect the **Website** workflow for that exact commit and open
the home, guide, release notes and privacy pages at the production URL. A local
build or a successful pull-request build does not establish that Pages is live.
Manual runs also deploy only when the selected ref is `main`.
