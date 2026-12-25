# Testing

Checked against the code on 8 December 2026, at commit `d681e31`. What the last recorded run found is in the [validation report](VALIDATION-REPORT.md). Never report a test that was not run.

## Set-up, once

```
pnpm install
pnpm exec playwright install chromium webkit
```

The Firefox tests use a Firefox **installed on the computer**, not Playwright's own copy. Install Firefox in the ordinary way.

## The three checks

`pnpm check` runs all three, in this order.

| Command | What it covers | What it does not cover |
|---|---|---|
| `pnpm typecheck` | The types of the code that runs in the browser: tool SDK, PDF engine, tools, the test tool, and the offline worker on its own | The Astro site, the Node scripts, the unit test files, the browser tests |
| `pnpm test` | Unit tests in Node: every `*.test.ts` under `packages/` and `tools/` | Anything that needs a real browser. A sealed frame behaves differently from Node |
| `pnpm e2e` | Browser tests on the built site | Real phones, a real host |

**Unit tests** cover the PDF engine (including what must survive and what must be removed), the JSON formatter, CSV, blurring, photo details, opening HEIC photos with the real decoder, fair random choices and the password strength estimate, picture sizes, crop frames, the passport print layout, the exact wording of the security policies and the list of files in the offline copy.

**Browser tests** use each tool, save the result through the browser's own download, and open it again with a separate program ([inspect.mjs](../tests/inspect.mjs)). They also cover:

- [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts): the hostile tool tries to get data out.
- [offline.spec.ts](../tests/e2e/offline.spec.ts): the site with its server switched off.
- [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts): automatic checks with axe, keyboard use, touch sizes.
- [site.spec.ts](../tests/e2e/site.spec.ts): pages, security policies, search details, the homepage file box.
- [languages.spec.ts](../tests/e2e/languages.spec.ts): every page and tool page in each of the five other languages, `noindex` and `hreflang`, the language button and the hint, Merge PDF in each language, the tool search in Japanese and Hindi. One test opens every tool in every language (105 pages) in Chromium only, because it takes several minutes.

### Translations

`node scripts/i18n-check.mjs` lists, per language, the strings with no translation, translations no longer used, and page texts made from an older English page. `--todo <lang>` prints what is missing as JSON to fill in. `--strict` fails on any of it; run it before a build that is meant to be complete. It is not part of `pnpm check`. How to add strings and a language is in [Adding a tool](ADDING-A-TOOL.md), step 5b.

Screenshots of the languages: `pnpm build`, `node tests/make-fixtures.mjs`, then `node scripts/language-screenshots.mjs`. They go to `docs/design/screens/<size>/lang-*.png`.

Time and memory of Compress PDF with ten PDFs at once, at phone screen sizes: `pnpm build:test`, then `node tests/measure-compress-many.mjs` (add `one` for a single PDF, to compare). Memory is read in Chromium on Windows only. Measured on 23 December 2026 on the maintainer's computer: ten made-up PDFs of 2.6 MB each took 27 s (Chromium, Android size) and 22 s (WebKit, iPhone size); the browser peaked at 720 MB, against 699 MB for one of them alone.

**Port 4180 in use.** If another checkout already serves its own build there, the tests use that server and test the wrong site. On 8 December 2026 that produced 85 false failures (every language page a 404). Set `USETHISKIT_TEST_PORT` first, as described below.
- [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts): on the phone targets, each tool's start button is on the first screen.
- [pins.spec.ts](../tests/e2e/pins.spec.ts): pinned tools and the icon page.

`pnpm e2e` does three things: a **test build** (with the hostile tool), then makes the test files ([make-fixtures.mjs](../tests/make-fixtures.mjs)), then runs Playwright.

> **Afterwards run `pnpm build`.** The test build must not be looked at as the real site, photographed or published.

The tests serve the site at `127.0.0.1:4180`. If something already serves that port, it is used as it is. Logs and traces go to `test-results/`.

## Run it in two halves

The whole suite no longer fits a ten-minute limit in one run on the owner's PC. Run the desktop targets first, which also makes the test build:

```powershell
pnpm e2e --project=chromium --project=firefox --project=webkit
```

Then the phone targets, on the same build:

```powershell
pnpm exec playwright test --project=iphone --project=android
```

## Two checkouts at the same time

A second checkout (a git worktree, say) must use a port of its own. Otherwise it is handed the first one's server and tests the wrong build. Set `USETHISKIT_TEST_PORT` before running ([playwright.config.ts](../playwright.config.ts)). In PowerShell:

```powershell
$env:USETHISKIT_TEST_PORT = '4190'
```

## The five browser targets

Set in [playwright.config.ts](../playwright.config.ts).

| Name | What it is |
|---|---|
| `chromium` | Desktop Chrome's engine |
| `firefox` | The installed Firefox |
| `webkit` | Safari's engine, on this computer. Not Safari on an iPhone |
| `iphone` | WebKit at the "iPhone 15" screen size, with touch |
| `android` | Chromium at the "Pixel 7" screen size, with touch |

**The two phone targets are not phones.** They are a computer set to a phone's screen size.

## Running less than everything

One unit test file:

```
node --test tools/csv-to-json/core.test.ts
```

One browser test file, with a fresh test build:

```
pnpm e2e tests/e2e/csv-to-json.spec.ts
```

One file on one target, without rebuilding (only if the last build was a test build, or the file does not need the hostile tool):

```
pnpm exec playwright test tests/e2e/csv-to-json.spec.ts --project=chromium
```

The second form tests whatever is in `apps/web/dist`. If you changed code, build first.

## Known limits of the test set-up in Firefox

These are limits of the test tool with this set-up, not known faults in UseThisKit. Each leaves something less certain.

| Limit | What the tests do instead |
|---|---|
| Playwright's own Firefox does not start on the owner's PC | Use the installed Firefox. Do not change a security setting to get around it |
| A file box inside the sealed frame cannot be filled | Put the files in by script and send the same event. A separate test shows the real file window opens |
| A mouse drag cannot be finished | Those drag tests are skipped in Firefox |
| A number box is added to, not replaced | `typeNumber` empties it first |
| An accessibility scan sometimes loses its tab | The scan is run again. The accessibility tests may be retried twice |
| The scan of the homepage, once the offline copy is made, crashes the browser every time | The page runs the same scanner itself (`scanFromInsideThePage`). What sets off the crash was not found |

Related: drawing a box (Redact PDF) is done with events made inside the page, in every browser (`drawBox`). Nobody has done it with a real finger.

Full detail is under "Limits of the test tool" in the [validation report](VALIDATION-REPORT.md).

## The last recorded numbers

From the [validation report](VALIDATION-REPORT.md), full run of **8 December 2026**. They were not re-run for this document.

- Unit tests: 177 of 177 passed.
- Browser tests: 1,090 runs. 1,007 passed, 83 skipped on purpose, 2 of the passes came on a second try, 0 failed.

That run includes Passport Photo, the new sizes in Resize Image, the oval in Blur Image and the shorter top of tool pages.

## Not tested at all

Real iPhones and Android phones, Safari on a Mac, sharing, installing the site, screen readers, speed, large files in a browser, real documents and photos, and a real host. The full list is in the [validation report](VALIDATION-REPORT.md).

## Screenshots

```
pnpm screenshots            # all
pnpm screenshots split      # only shots with "split" in their name
```

This makes a normal build, makes the test files and runs [screenshots.mjs](../scripts/screenshots.mjs). Pictures are written to [docs/design/screens](design/screens/) in three folders: `desktop` (Chromium, 1440 × 900), `iphone` (WebKit) and `android` (Chromium). They replace the pictures already there.

The owner reviews real screenshots at all three sizes before more is built on a visual change.

## Older checks

```
node experiments/sandbox/run.mjs       # the first hostile-frame experiment
node experiments/pdf-engines/run.mjs   # the PDF engine comparison
```
