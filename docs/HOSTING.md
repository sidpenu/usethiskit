# Hosting on Cloudflare Pages

How the site is put online, which Cloudflare settings must stay off, how to check a deploy and how to go back. Why this host: [hosting](HOSTING.md).

Cloudflare's documentation was read on 7 December 2026. Dashboard names change: if a button is not where this says, go by Cloudflare's current documentation, not by memory.

**Where things stand:** the site is at https://usethiskit.com (and https://www.usethiskit.com), attached on 9 December 2026, built from `main` by the Pages project `usethiskit`; https://usethiskit.pages.dev serves the same build and stays out of search engines. The check below passed on that deploy: all 326 files identical to a local build, headers as written, offline copy complete, Merge PDF and "Find faces" working, no cookie.

**Set on usethiskit.com when it was attached (9 December 2026):** Email Address Obfuscation off (it had rewritten the contact address and added a script); Web Analytics for the domain disabled (its automatic setup had added `static.cloudflareinsights.com` to every page); Network Error Logging off, and a response header transform rule, "Remove error-reporting headers (NEL)", that removes `nel` and `report-to` from every response, because Pages sends them even with the switch off; Browser Cache TTL set to "Respect Existing Headers" (the default of 4 hours had replaced `no-cache` on `/sw.js`). Speed Brain, Rocket Loader, Cloudflare Fonts, Early Hints and Bot Fight Mode were already off. `node scripts/check-deploy.mjs https://usethiskit.com` then passed every check: 341 files identical to a build of the same commit, no request to another host, no cookie. Email Routing forwards `support@usethiskit.com`; the domain's mail records are Cloudflare's.

**Seen on that deploy:** Cloudflare adds `nel` and `report-to` headers to `pages.dev` of its own accord. They ask a browser to report a failed request (not a successful one) to `a.nel.cloudflare.com`. Such a report would carry the page's address, not any file. A `pages.dev` address has no switch for it. On `usethiskit.com`, switch it off (table below).

## What is approved

A Pages project that builds from GitHub and serves on its free `*.pages.dev` address.

Each of these needs its own yes from the owner: attaching `usethiskit.com` or any DNS change, anything that costs money, adding a `LICENSE` file, making the repository public.

## The project settings

Make it under **Workers & Pages → Create application**. Cloudflare now puts Workers first there. Pages is the link at the bottom of that screen ("Get started" or "Continue to Pages"), then **Import an existing Git repository**.

| Setting | Value |
|---|---|
| GitHub access | "Only select repositories": the project's repository and nothing else. At release, the public repository |
| Production branch | `main` |
| Framework preset | None |
| Build command | `pnpm build` |
| Build output directory | `apps/web/dist` |
| Root directory | leave empty |
| Environment variable | `PNPM_VERSION` = `10.29.3` |
| Web Analytics | off |

- **Node** comes from the file `.node-version` (24.13.0). Astro needs 22.23.4 or newer. A build with 22.23.3 stops with an error.
- **pnpm** has no version file on Cloudflare's build machine, and its own default is older than ours (10.11.1), so the variable is set by hand. Keep it equal to `packageManager` in `package.json`.
- No API token or key is needed for any of this. Do not create one.
- Nothing may change files after the build: its last step records a fingerprint of every file ([offline copy](SECURITY-MODEL.md#the-offline-copy)).

Every push to `main` is then built and published by itself. The free plan allows 500 builds a month, 20,000 files and 25 MiB a file. On 7 December 2026 the build had 327 files, the largest 14.8 MB.

Pushes to other branches get preview addresses, which are public to anyone who has the link. Cloudflare marks them "do not index". To switch them off, or to put them behind a sign-in, see the project's settings.

## What the build already does for the host

- `_headers` carries the security headers. It has 7 rules (the limit is 100) and its longest line is far under the 2,000 characters allowed. Cloudflare reads the file and does not serve it.
- Where two rules set one header, Cloudflare joins the values with a comma. That happens to `/sw.js`, which then gets two security policies, both enforced. It is meant to.
- The rule for `https://:project.pages.dev/*` keeps the free address out of search engines. It does not match `usethiskit.com`.
- `404.html` at the top of the site is used for unknown addresses.
- No `_redirects` file is needed. Pages adds the closing slash to a page's address by itself, and no address has ever been public.
- Pages redirects every address ending in `.html` to the same one without it. That affects `404.html` and the tool frames under `/_tool/`. The page and the offline worker follow the redirect and check the bytes that arrive. It costs one extra request per frame.
- Pages adds `Access-Control-Allow-Origin: *` of its own accord. Every file here is public, so it gives nothing away.

## Settings that must stay off

These add a script, set a cookie, send reports elsewhere or rewrite pages. A rewritten page no longer matches its fingerprint, and then no browser keeps an offline copy.

On the free `pages.dev` address only the first applies. The rest are settings of a domain, and **must be checked before `usethiskit.com` is attached**. Several are on by default.

| Setting | Where | Why it must be off |
|---|---|---|
| Web Analytics | Pages project → Metrics; and the account's Web Analytics page | Adds a script to every page. For a domain behind Cloudflare, adding the site there switches the automatic script on |
| **Email Address Obfuscation** (on by default) | Domain → Security → Settings → Client-side abuse | Rewrites the contact address on every page and adds a script |
| Rocket Loader | Domain → Speed → Settings → Content Optimization | Changes how every script loads |
| Zaraz | Domain → Zaraz | Loads third-party tools. Never set one up |
| Bot Fight Mode, Super Bot Fight Mode, JavaScript Detections | Domain → Security → Settings → Bot traffic | Adds a script to pages and sets a cookie. With Bot Fight Mode on, the script cannot be switched off by itself |
| AI Labyrinth | Same place | Adds hidden links into the pages |
| **Speed Brain** (on by default on the free plan) | Domain → Speed → Settings → Content Optimization | Tells browsers to fetch pages in advance |
| **Network Error Logging** | A switch for the domain (Cloudflare's "Network Error Logging" page) | Asks visitors' browsers to send error reports to `a.nel.cloudflare.com` |
| Cloudflare Fonts | Domain → Speed → Settings | Rewrites pages. It only acts on Google Fonts, which we do not use |
| Bot Preference Sync (managed `robots.txt`) | Domain → AI crawler settings | Adds its own lines to our `robots.txt` |
| Under Attack Mode | Domain → Security | Shows a Cloudflare check with a script and a cookie. Only during a real attack, and knowingly |
| Cache Rules, Page Rules | Domain → Caching / Rules | Can serve old files after a deploy. Add none |

Also:

- **Early Hints** is always on for Pages and cannot be switched off. It only repeats `preload` links as headers, and our pages have none.
- **Auto Minify** is no longer among Cloudflare's content settings. If it ever shows, leave it off.
- **Automatic HTTPS Rewrites** changes `http://` links. Our pages have none, so it does nothing here.
- Do not add **Pages Functions** or a `_worker.js`. `_headers` is not applied to what they answer.

## Check a deploy

Build the **same commit** that was deployed, then:

```
pnpm build
node tests/make-fixtures.mjs
node scripts/check-deploy.mjs https://<project>.pages.dev
```

It changes nothing. It checks that every file served is byte for byte what the build made, that the headers match `_headers`, how unknown addresses and `/_headers` are answered, that the offline copy completes, that Merge PDF and "Find faces" work, that `/es/` opens, that Merge PDF works with the connection off, and that no cookie is set and no page asked another host for anything. It also prints every response header of one page: read them for `report-to`, `nel`, `speculation-rules` or `set-cookie`.

A build on Windows and one on Linux gave identical files (327 of 327, 7 December 2026), so a difference means the host changed something.

It does not see what a browser sends in the background on its own, such as error reports asked for by a header. It runs in Chromium only, on a computer. A real phone has to be tried by hand: open the site, wait for "Ready to use offline" at the foot of the page, switch on airplane mode, open it again, use a PDF tool and a picture tool, and change the language.

## Go back

**Workers & Pages → the project → Deployments**, the three dots next to an earlier production deployment, **Rollback to this deployment**. Deployments are kept for 30 days, and the 100 newest are always kept.

A browser that has the offline copy shows the version it has on the first page and the older one on the next ([offline copy](SECURITY-MODEL.md#the-offline-copy)). To remove the offline copy from every visitor, publish a `/sw.js` that deletes its copies and unregisters itself.

A rollback does not change the production branch: the next push is published again. Fix or revert the commit as well.
