# Adding a tool

Checked against the code on 8 December 2026, at commit `d681e31`. Read [AGENTS.md](../AGENTS.md) first, and [Architecture](ARCHITECTURE.md) if the words "shell" and "sealed frame" are new.

Two real tools are the worked examples:

- **[CSV to JSON](../tools/csv-to-json/)**: a simple tool with its own logic and screen.
- **[Compress PDF](../tools/compress-pdf/)**: a PDF tool that uses the shared engine.

## The rules that apply

| Rule | What it means here |
|---|---|
| Files never leave the device | No `fetch`, no other host, no analytics, no font or engine from elsewhere |
| Every tool runs in the sealed frame | You do not choose. The build does it |
| Third-party code runs only in a worker | Import libraries from `core.ts`, never from `ui.ts`. Screens use no framework |
| Logic is separate from the screen | `core.ts` has no screen code. `ui.ts` asks the host to save, share and copy |
| Phones first | Works by touch, nothing depends on hover, nothing needs a Chrome-only feature |
| Check every dependency before adding it | Licence, what it pulls in, what it can do. Add it to [third-party/inventory.json](../third-party/inventory.json) **first** |
| Only finished tools get a page | A tool that is not ready is listed as "Planned" in [site.ts](../apps/web/src/site.ts), never linked |
| A PDF tool must not lose what is on the page | Notes, links and form contents survive. A removed page is really gone |
| Claims match the tests | The `tested:` line says what was run, and nothing that was not |

## Step 1. Pick the closest pattern

| Pattern | Examples | You write |
|---|---|---|
| Own logic and own screen | [csv-to-json](../tools/csv-to-json/), [json-formatter](../tools/json-formatter/), [blur-image](../tools/blur-image/) | `core.ts`, `ui.ts`, tests |
| PDF engine, own screen | [compress-pdf](../tools/compress-pdf/), [redact-pdf](../tools/redact-pdf/), [protect-pdf](../tools/protect-pdf/) | a function in the engine, `ui.ts`, tests |
| PDF engine, shared screen | [merge-pdf](../tools/merge-pdf/), [rotate-pdf](../tools/rotate-pdf/) | a few lines in `ui.ts` |
| Shared picture screen | [resize-image](../tools/resize-image/), [compress-image](../tools/compress-image/), [heic-to-jpg](../tools/heic-to-jpg/) (with a decoder in its worker) | a few lines in `ui.ts` |

Copy that tool's folder to `tools/<your-id>/`. The id becomes the page address and never changes once public ([addresses](SEARCH-GUIDE.md#addresses)). It must not be one of the `reservedSlugs` in [site.ts](../apps/web/src/site.ts).

A tool folder holds:

```
manifest.ts    what the tool is
core.ts        the processing. Runs in a worker
ui.ts          the screen
ui.css         the screen's own styles (optional)
content.md     the words on the tool's page
core.test.ts   unit tests, when the tool has logic of its own
```

## Step 2. `manifest.ts`

Pages, lists, the sitemap and the security policy are generated from this. The type is in [manifest.ts](../packages/tool-sdk/src/manifest.ts). From CSV to JSON:

```ts
export default defineTool({
  id: 'csv-to-json',
  name: 'CSV to JSON',
  family: 'data',
  icon: 'table',
  // blurb, title, description, heading, lead
  accepts: [CSV, JSON_FILE, TEXT],
  produces: [JSON_FILE, CSV],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  related: ['json-formatter'],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
```

| Field | What to put |
|---|---|
| `id` | Exactly the folder name. The build stops if they differ |
| `name` | Short name for lists |
| `family` | `pdf`, `image` or `data`. The type allows more, but only these three have a family page. A new family needs an entry in `site.ts` first |
| `icon` | A Phosphor icon name that is in the site's icon list (step 6) |
| `blurb` | One line for cards |
| `title` | The page title, task first. Up to 62 characters, and not used by another tool |
| `description` | 70 to 165 characters, and not used by another tool |
| `heading`, `lead` | The page's main heading and the sentence under it |
| `accepts` | File types the tool reads. The homepage uses this to offer your tool |
| `produces` | File types it saves. **The shell refuses to save any other ending** |
| `needs.wasm` | `true` only if the tool runs WebAssembly. It loosens the security policy by one word |
| `needs.assets` | Large engine files, such as MuPDF's |
| `status` | `ready`. (`test` is for the tools in `tools-test/`) |
| `related` | Ids of tools to suggest on the page |
| `license` | The licence of the tool's code. The files are marked `AGPL-3.0-or-later` for now ([licensing](LICENSING.md)) |
| `credits` | Other people's work the tool is built on. Shown on the page |

A PDF tool differs in two fields. From Compress PDF:

```ts
needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
```

## Step 3. `core.ts`: the work

`core.ts` exports an object called `api`. Each function takes one argument object and returns a result. The build wraps it in a worker. It must not touch the screen, the file picker or downloads.

CSV to JSON writes plain functions, then lists the ones the screen may call:

```ts
export const api = {
  toJson: (args: { text: string; header: boolean; values: boolean }) => csvToJson(args.text, { header: args.header, values: args.values }),
  toCsv: (args: { text: string }) => jsonToCsv(args.text),
};
```

- For a problem the visitor can understand, throw `new ToolError('code', 'A plain sentence.')`.
- A second argument offers `ctx.progress(fraction, note)` for long jobs.

Compress PDF's whole `core.ts` is one line:

```ts
export { api } from '@usethiskit/pdf-engine/api';
```

So a new PDF job goes into the engine:

1. Write the function in [pdf-engine/src/index.ts](../packages/pdf-engine/src/index.ts). Compress PDF's is `compress`.
2. Offer it in [pdf-engine/src/api.ts](../packages/pdf-engine/src/api.ts), wrapped in `guard` so a memory failure gets a plain message.
3. Test it there, as [compress.test.ts](../packages/pdf-engine/src/compress.test.ts) does.

No tool calls MuPDF directly ([PDF engine](ARCHITECTURE.md#the-pdf-engine)).

## Step 4. `ui.ts`: the screen

`ui.ts` exports `mount(ctx)`. `ctx` has three things ([frame.ts](../packages/tool-sdk/src/frame.ts)):

- `root`: where to build the screen.
- `engine`: call your worker with `engine.call('toJson', {...})`.
- `host`: everything the frame may not do itself.

| Host | Use |
|---|---|
| `save`, `share` | Give the visitor a file. Call from a click |
| `copy` | Put text on the clipboard |
| `asset` | Get an engine file |
| `onFiles` | Receive files chosen on the homepage or dropped on the page |
| `primary` | Name the main button, so it can follow at the bottom of a phone screen |
| `busy` | Say that leaving now would lose work |
| `reveal` | Bring the tool back into view |
| `canShare`, `touch` | What the device is |

What CSV to JSON does, and a new screen should too:

- Builds the screen with `h()`, `button()` and `fileInput()` from [ui.ts](../packages/tool-sdk/src/ui.ts). That file also has `dropZone`, `notice`, `progressBar` and `resultCard`.
- Puts everything in an element with the class `work`. **The browser tests wait for `.work`.**
- Calls `host.onFiles`, `host.primary` and `host.busy`.
- Shows `host.share` only when `host.canShare` is true.
- Shows the line "Stays on this device. Never uploaded."
- Keeps the start button on a phone's first screen ([first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) checks it for every tool).

Inside the frame, use buttons, never `#` links ([security model](SECURITY-MODEL.md)). Controls are at least 44 px high on phones ([phones first](ARCHITECTURE.md#phones-first)).

For a PDF tool with its own screen, Compress PDF uses [onefile.ts](../packages/pdf-engine/src/onefile.ts). It starts the engine, opens one file and asks for its password. A tool using the shared PDF screen calls `mountPdfTool` with a mode, as [merge-pdf/ui.ts](../tools/merge-pdf/ui.ts) does.

**`scripts/scaffold-pdf-tools.mjs`** writes `manifest.ts`, `core.ts`, `ui.ts` and `ui.css` for eight shared-screen tools from its own table (not PDF Studio, which has an extra setting). If a file it would write differs from the one on disk, it writes nothing and names the files. So after editing one of those files by hand, change the table to match. To change the files from the table, edit the table and run it with `--force`.

**Styles.** A PDF tool's `ui.css` starts with `@import '@usethiskit/pdf-engine/workspace.css';`. Colours come from the variables in [theme.css](../packages/ui/src/theme.css), and spacing and sizes from [tokens.css](../packages/ui/src/tokens.css).

## Step 5. `content.md`: the words

A block of fields at the top, then the page's own text. See [csv-to-json/content.md](../tools/csv-to-json/content.md).

```yaml
---
updated: 2026-12-08
steps:        # title and text for each
goodToKnow:   # short sentences
questions:    # q and a for each
tested: What was really run, in one or two sentences.
---
```

**The index gate** ([gate.ts](../apps/web/src/lib/gate.ts)) lets search engines see the page only if:

- `updated` is a date.
- There are at least 3 steps, 2 "good to know" points and 3 questions.
- The text below the fields has at least 110 words.
- The page's text is not more than half the same as another tool's.
- The title and description fit step 2.

A page that fails is still built, with `noindex`. `pnpm build` prints each tool's verdict.

**The `tested:` line is read by visitors.** The gate does not require it. The project's rules do. Write only what was run, in one or two confident sentences. Do not list what was not tested there, and do not call the test files "made-up": record those limits in [the validation report](VALIDATION-REPORT.md). Follow the wording rules in [AGENTS.md](../AGENTS.md): plain words, no "100% secure", no "no ads".

## Step 5b. Other languages

The site is in English, Spanish, French, Hindi, Russian and Japanese ([languages](ARCHITECTURE.md#languages)). A new tool works in English alone: until it is translated, lists in other languages show it with an "In English" tag and link to the English page. To translate it:

1. **Mark the words in code.** Every sentence a visitor reads goes through `t('…')` from `@usethiskit/tool-sdk/i18n`, with `{name}` places for values: `t('Merge {n} files', { n })`. A word kept in a data list is marked with `msg('…')` and passed through `t()` where it is shown. A counted noun uses `plural(n, 'page')`; the plural forms live in `packages/tool-sdk/i18n/<lang>.json` under `plurals`. Never build a sentence from pieces: word order differs between languages.
2. **List what is missing.** `node scripts/i18n-check.mjs --todo fr` prints, per file, every English string that has no French yet.
3. **Translate the screen and the page fields** into `tools/<id>/i18n/<lang>.json`: `{ "strings": { "English": "translation" } }`. The six page fields of the manifest (`name`, `blurb`, `title`, `description`, `heading`, `lead`) are keyed by their English text like everything else. The tool gets a page in a language only when all six exist there.
4. **Translate the page text** into `tools/<id>/content.<lang>.md`, with the same steps, points and questions as the English, and `source:` set to the first 12 characters of the SHA-256 of the English `content.md` (the check prints it). The `tested:` line must say exactly what the English one says: no more was run in another language. YAML values must not contain a colon followed by a space; French typography puts a space before a colon, so reword there.
5. **Run the check again** until it reports nothing missing. `--strict` fails on anything missing, stale or with differing `{places}`.
6. **Run the build** and read the index gate lines: a translated title is at most 62 characters (31 in Japanese) and a description 70 to 165 (35 to 82 in Japanese).

To **add a language**, add it to [languages.ts](../apps/web/src/languages.ts) with `built: false`, add `apps/web/src/i18n/<lang>.json`, `packages/tool-sdk/i18n/<lang>.json` (with every plural the tools use, in the forms `Intl.PluralRules` gives that language) and `packages/pdf-engine/i18n/<lang>.json`, then each tool's files. Set `built: true` when the check reports nothing missing. Leave `checked: false` until a person who speaks the language has read every page: until then the pages say they were translated by a computer and stay out of search engines. A right-to-left language would also need the layout mirrored, which is not built.

## Step 6. Icons

- **On the site** (cards, page header): the manifest's `icon` must be in the list in [gen-icons.mjs](../packages/ui/scripts/gen-icons.mjs). If you add one, run `node packages/ui/scripts/gen-icons.mjs`.
- **Inside the frame**: only the icons in [frame-icons.ts](../packages/tool-sdk/src/frame-icons.ts).

## Step 7. Tests

**Unit tests** run in Node, without a browser. See [csv-to-json/core.test.ts](../tools/csv-to-json/core.test.ts) and [compress.test.ts](../packages/pdf-engine/src/compress.test.ts).

**A browser test** goes in `tests/e2e/<id>.spec.ts`. The shared steps are in [helpers.ts](../tests/e2e/helpers.ts):

| Helper | Does |
|---|---|
| `openTool` | Opens the page and waits for the frame |
| `chooseFiles` | Gives the tool files, working around Firefox |
| `saved` | Presses a button and catches the download |
| `inspectPdf`, `inspectImage`, `readPixels`, `readZip` | Open the result again and look inside |
| `watchNetwork`, `watchProblems` | Record any request and any browser error |

A good test does what [csv-to-json.spec.ts](../tests/e2e/csv-to-json.spec.ts) and [compress-pdf.spec.ts](../tests/e2e/compress-pdf.spec.ts) do: use the tool, read the saved file, and expect no requests and no errors.

**Test files are made by script**, never real documents. Add yours to [make-fixtures.mjs](../tests/make-fixtures.mjs). For a new file ending, add its type to `TYPES` in `helpers.ts`.

## Step 8. The lists a new tool must join

Found by searching for existing tool ids. Check again, because lists get added.

| File | What to add | Needed |
|---|---|---|
| [apps/web/src/site.ts](../apps/web/src/site.ts) | `toolOrder`. Remove the tool from `planned` if it was there | Always |
| [apps/web/src/site.ts](../apps/web/src/site.ts) | `popular`, the six large buttons on the homepage | Only if it replaces one of them |
| [scripts/scaffold-pdf-tools.mjs](../scripts/scaffold-pdf-tools.mjs) | Its table | Only a new shared-screen PDF tool you want it to write |
| [tests/e2e/helpers.ts](../tests/e2e/helpers.ts) | `TOOLS` (this also drives the site tests) | Always |
| [tests/e2e/accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) | Its own `TOOLS` list, a screen in use in `screens`, and the touch-size test | Always |
| [tests/e2e/site.spec.ts](../tests/e2e/site.spec.ts) | The homepage tests count the tools offered for a PDF and for a JPG | If the tool accepts PDF or JPG |
| [tests/e2e/page-buttons.spec.ts](../tests/e2e/page-buttons.spec.ts) | `PAGE_TOOLS` | If it shows PDF pages |
| [tests/e2e/pdf-studio.spec.ts](../tests/e2e/pdf-studio.spec.ts) | PDF tool pages link to PDF Studio, through `related` | PDF tools |
| [scripts/screenshots.mjs](../scripts/screenshots.mjs) | The page, and the tool in use | Always |
| Other tools' `manifest.ts` | Your id in their `related` | Where it helps |

No list is needed for the family page, the sitemap, the offline copy or the build. They find the tool by its folder. (`apps/web/src/data/tools.ts` is a leftover from the design stage. Nothing imports it.)

## Step 9. Check it

```
pnpm typecheck
pnpm test
pnpm build        # read the index gate lines
pnpm e2e          # makes a test build. Run in two halves, see Testing
pnpm build        # again, to get the real site back
```

Then take screenshots at desktop, iPhone and Android sizes, and look at them:

```
pnpm screenshots your-id
```

See [Testing](TESTING.md) for details.

## Step 10. Finish

- Add the tool to [Tool catalogue](TOOLS.md) and the [main read-me](../README.md).
- Update the [validation report](VALIDATION-REPORT.md) with what was run.
- If you made a real choice, such as a new engine, describe it in the pull request and update [ARCHITECTURE.md](ARCHITECTURE.md). A new message between frame and shell goes into `protocol.ts` and into [the doors](SECURITY-MODEL.md#the-doors), in the same change, and the hostile-frame test is run.
- The owner sees screenshots of a visual change before more is built on it. Commit only when the owner says the work is in a good state. Never push or publish without a yes.
