# How UseThisKit is put together

New words are in the [glossary](GLOSSARY.md). Security is described in full in [SECURITY-MODEL.md](SECURITY-MODEL.md); the look and the wording in [DESIGN.md](DESIGN.md).

## The idea in four sentences

The site is a set of static pages. Each tool runs in a box on its page that the browser keeps off the network. The page hands your file into the box and takes the result back out. The heavy work happens in a worker inside the box.

## A tool page

```mermaid
flowchart TB
  subgraph page["Tool page (static HTML built by Astro). Trusted"]
    shell["Shell: shell.ts<br/>loads the tool, saves, shares, copies"]
    subgraph frame["Sealed frame: no network, no storage, no cookies"]
      screen["Screen: the tool's ui.ts<br/>our own code only"]
      subgraph worker["Worker: no page of its own"]
        core["Logic: the tool's core.ts"]
        engine["Engine: MuPDF, for PDF tools"]
      end
    end
  end
  site[("Our own site<br/>frame document, engine file")]
  site --> shell
  shell <-->|"a short list of messages"| screen
  screen <-->|"calls and results"| core
  core --> engine
```

| Part | What it is | Code | More |
|---|---|---|---|
| Page | One real HTML page per tool, at `/<id>/` | [ToolPage.astro](../apps/web/src/components/ToolPage.astro), [\[slug\].astro](../apps/web/src/pages/[slug].astro) | [Addresses](SEARCH-GUIDE.md#addresses) |
| Shell | The trusted script on that page | [shell.ts](../packages/tool-sdk/src/shell.ts) | [Security model](SECURITY-MODEL.md) |
| Sealed frame | The box. One document with its script, styles and font inside it | made by [build.mjs](../packages/tool-sdk/src/build.mjs) | [Security model](SECURITY-MODEL.md) |
| Screen | What the visitor sees and presses. Plain TypeScript, no framework | `tools/<id>/ui.ts`, [frame.ts](../packages/tool-sdk/src/frame.ts) | [No framework](#no-framework) |
| Worker | Where the processing runs, away from the screen | [worker.ts](../packages/tool-sdk/src/worker.ts), `tools/<id>/core.ts` | [The tool contract](#the-tool-contract) |
| Engine | Third-party code that does heavy work: MuPDF for PDF tools; ONNX Runtime Web with the YuNet model for "Find faces", fetched only when used and run in a second worker; libheif for HEIC to JPG, fetched when that tool opens | [packages/pdf-engine](../packages/pdf-engine/src/index.ts), [packages/face-finder](../packages/face-finder/src/worker.ts), [packages/heic-decoder](../packages/heic-decoder/src/index.ts) | [The PDF engine](#the-pdf-engine), [Finding faces](#finding-faces), [Opening HEIC photos](#opening-heic-photos) |

## What happens when someone uses a tool

1. The page loads. The shell fetches the tool's frame document and, for a PDF tool, the engine file. The engine comes with the page, not on first use, so the tool works if the connection then drops.
2. The shell puts the document into a frame (`srcdoc`) with the permission `allow-scripts` and nothing else.
3. The frame says `ready`. The shell answers with `init` and passes in the engine file.
4. The visitor chooses a file inside the frame. It can also be dropped on the page, in which case the shell passes it in.
5. The screen calls a function in the worker. The worker does the job and returns the result.
6. The visitor presses Download. The frame sends the result to the shell, and the shell saves it.

Every message between the frame and the shell is listed in [SECURITY-MODEL.md](SECURITY-MODEL.md#the-doors). The offline copy is described there too.

## The tool contract

A tool is one folder, `tools/<id>/`:

```
manifest.ts    what the tool is: name, page texts, file types, engine files, status, credits
core.ts        exports `api`: the functions its worker offers. Runs in a worker and in Node
ui.ts          exports `mount(ctx)`: the screen. Plain TypeScript
ui.css         optional. May @import a style sheet several tools share
content.md     the page's own text: steps, good to know, questions, what was tested, the body
content.<lang>.md, i18n/<lang>.json   the same in other languages
core.test.ts   unit tests, when the tool has logic of its own
```

- **Logic apart from the screen.** `core.ts` is plain functions, files and options in, files out. It can be tested without a browser and moved into an app later.
- **A tool never uses the browser's file features itself.** It asks the host (`packages/tool-sdk/src/frame.ts`): `save`, `share`, `copy`, `asset` (an engine file), `onFiles`, `primary`, `busy`, `reveal`. Today the host is the web page; an app could supply its own.
- **The manifest declares what the tool needs** (WebAssembly, engine files). The page's policy is made from it, not written by hand.
- **Pages, lists, the sitemap and search are made from the manifests.** A tool gets a page only when its manifest says `ready`; planned tools get none.
- **Shared screens.** Nine PDF tools use one screen ([workspace.ts](../packages/pdf-engine/src/workspace.ts)) in different modes. Resize Image, Compress Image and HEIC to JPG share a picture screen ([imagetool.ts](../packages/tool-sdk/src/imagetool.ts)); picture tools work with the browser's own picture functions in the frame.
- **Test files are made by script** ([make-fixtures.mjs](../tests/make-fixtures.mjs), [fixtures.ts](../packages/pdf-engine/src/fixtures.ts)). No real document is in the repository.

The steps to add one are in [ADDING-A-TOOL.md](ADDING-A-TOOL.md).

## No framework

Tool screens are plain TypeScript, with a small element helper (`h()`) and shared parts in [ui.ts](../packages/tool-sdk/src/ui.ts). A framework in a tool's screen would be third-party code in the frame's page, where only our own reviewed code may run. It also keeps each page light on a mid-range phone. The site's pages carry only our own small scripts (the file box, pinned tools, the tool search, the offline copy).

## Phones first

- Layouts are designed at phone width, then widened. Nothing may scroll sideways at 390 px.
- A bottom tab bar on phones, a top bar on wide screens. While a tool holds files, its main button takes over the bottom of the screen.
- Every control takes taps of at least 44 px. Nothing depends on hover. No drag and drop is required: the main action is a large "Choose a file" button.
- A finished file offers Share beside Download.
- Space is left for the notch and the home bar. Text fields are at least 16 px, so iPhones do not zoom.
- Nothing may depend on a feature only one browser has. A newer feature may improve a tool, with a fallback.
- Supported: the current and previous major versions of Safari on iOS, Chrome on Android, and desktop Chrome, Edge, Firefox and Safari.

Browser tests run on desktop Chromium, Firefox and WebKit and at iPhone 15 and Pixel 7 sizes. That is emulation, not a phone: no real phone has been used yet.

## The PDF engine

All PDF tools use MuPDF, compiled to WebAssembly (10.4 MB, 3.6 MB compressed), through [packages/pdf-engine](../packages/pdf-engine/src/index.ts). No tool calls MuPDF directly. It was chosen by test ([experiments/pdf-engines/RESULTS.md](../experiments/pdf-engines/RESULTS.md)): it repairs damaged files instead of silently dropping pages, it is many times faster on large files, and it can draw pages, which previews and PDF to JPG need. Its licence is the reason UseThisKit is AGPL ([LICENSING.md](LICENSING.md)).

**A PDF tool must not lose what is on the page.** The engine works in two ways:

- **Pages from one file** (remove, reorder, extract, rotate, split): a clean copy of the file is rearranged. Notes, links, form contents and bookmarks survive and follow their pages. A removed page is really gone, its text included.
- **Pages from several files** (merge, organize, add pages): pages are copied with their notes and web links; links between pages are re-made when both pages are kept; form boxes are drawn onto the page so their contents stay visible; bookmarks are dropped.

[keep.test.ts](../packages/pdf-engine/src/keep.test.ts) checks both, including that a removed page's text is nowhere in the saved file. Not kept when pages move: page labels (such as "iv") and reading-order tags. Results never keep a password unless the person asks for one (Protect PDF, PDF Studio).

### How Compress PDF works

Compress PDF **never turns pages into pictures**: that would lose selectable text, links, notes and form contents. It has one slider and no modes ([compress-steps.ts](../packages/pdf-engine/src/compress-steps.ts)):

- the pages' drawing instructions are written out again more compactly;
- each picture is sized by the dots per inch it is printed at (300, 220, 160 or 120 by step), averaged rather than sampled, and stored as JPEG or without loss, whichever is smaller; masks follow their pictures;
- embedded fonts are cut down to the letters used, except in a file with a form;
- after saving, every page of both files is drawn and compared. A copy whose text or lines moved, or whose pictures changed too much, is made again more gently, and if that fails no file is made.

Numbers are not rounded to fewer decimals, because that would change the shapes.

## Data tools

The JSON Formatter works on the text, token by token, and never converts a value, so large numbers, long decimals, key order, duplicate keys and escapes survive exactly; formatting and minifying change only white space. It is tested against the public JSONTestSuite ([third-party/JSONTestSuite](../third-party/JSONTestSuite/)) and with a round trip. CSV to JSON keeps codes and long IDs as written.

## Passwords

The Password Generator ([tools/password-generator](../tools/password-generator/)) opens no file and saves none. It makes passwords and passphrases, and estimates how hard a typed password is to guess. All of it is our own code and runs in the tool's worker.

- **Random choices** come from `crypto.getRandomValues` and nothing else. A whole number below `n` is drawn by throwing away the draws at the uneven top of the range and drawing again, so no value is favoured ([random.ts](../tools/password-generator/random.ts)). A password is drawn character by character from all the chosen characters; a draw that misses one of the chosen kinds is thrown away whole and made again, so every password that fits the rule is equally likely ([generate.ts](../tools/password-generator/generate.ts)).
- **Passphrases** draw each word from the EFF Long Wordlist (7,776 English words, CC BY 4.0). The list is a data file of its own, fetched with the tool's page like an engine file and handed to the frame; the tool refuses a list that is not exactly those 7,776 words.
- **The strength estimate** is ours, not a library ([strength.ts](../tools/password-generator/strength.ts)). It cuts a password into pieces a guesser would know (one of 410 common passwords written out by hand, an everyday word, a keyboard run, a run such as "abc", a date, a repeat) and pieces of random characters, costs each in bits, and takes the cheapest way to cover the whole password. Five levels, from "very weak" below 25 bits to "very strong" from 80. The time shown assumes ten billion guesses a second and says so. zxcvbn was considered and not taken: its lists are large and come from several sources ([inventory](../third-party/inventory.json)). The price is that ours knows no names, no words of other languages and no leaked passwords beyond its short list, so it can rate such a password too high.
- **A typed password stays in the frame.** It goes from the box to the tool's worker and back as a verdict. It is in no message to the page, the frame has no storage, and the box carries every mark that asks a browser not to save, fill or spell-check it. A password made by the tool leaves the frame only through the existing `copy` door, when Copy is pressed ([the doors](SECURITY-MODEL.md#the-doors)). No door was added.

## Finding faces

"Find faces" in Blur Image runs the YuNet model (MIT) with ONNX Runtime Web (MIT), WebAssembly, one thread, in a second worker inside the sealed frame. Its files (about 15 MB) are fetched from this site only when the button is first pressed, checked against their fingerprints, and kept offline after that. It suggests and the person decides: found faces appear as ovals they can remove, and taps can add more. A page may never say it finds every face. It has not yet been checked on photos of real people of every skin tone, age and lighting; until it is, it is not described as finished. The research behind the choice of model is in [LOCAL-AI-RESEARCH.md](LOCAL-AI-RESEARCH.md). Background removal is not built.

## Opening HEIC photos

An iPhone saves photos as HEIC, and only Safari can open them. HEIC to JPG therefore brings a decoder: libheif 1.23.7 with its HEVC decoder libde265 1.0.15 (both LGPL-3.0-or-later), compiled to WebAssembly and taken from the npm package `libheif-js`. It is wrapped by [packages/heic-decoder](../packages/heic-decoder/src/index.ts). Its worker side ([api.ts](../packages/heic-decoder/src/api.ts)) is the whole `core.ts` of HEIC to JPG and of Convert Image, so the decoder runs in those tools' workers and nowhere else.

- **One file, 1.46 MB (0.49 MB compressed), one thread.** It is marked on demand: the page fetches it from this site when HEIC to JPG opens, or when the first HEIC photo is added to Convert Image, checks it against its fingerprint and hands the bytes to the frame. No other page fetches it, and the offline copy keeps it only once the tool has been opened. A visitor who has never opened HEIC to JPG cannot use it offline; one who has, can.
- **No script made from text.** The build of libheif we ship was made with Emscripten's `DYNAMIC_EXECUTION` off, so it runs under the frame's policy, which allows WebAssembly and nothing like `eval`.
- **The decoder only opens.** It hands back the dots of the main picture, already turned upright (libheif applies the turn and the mirror the file records). The frame's page then writes the JPG or PNG with the browser's own picture functions, like the other picture tools. So nothing of the photo's hidden details (place, time, camera) can reach the result: only dots cross over.
- **What kind of file it is** is read from its first bytes by our own code ([heif.ts](../packages/heic-decoder/src/heif.ts)), so a JPG with a HEIC name is turned away in plain words before the decoder sees it.
- **Every browser uses the same decoder**, Safari included, so the result does not depend on the browser.

Known limits, recorded in the [validation report](VALIDATION-REPORT.md): a photo of more than 16 million dots is saved at 16 million, the most a phone's browser will draw ([imagemath.ts](../packages/tool-sdk/src/imagemath.ts)), and the tool shows both sizes; a photo in the wide colour range iPhones use (Display P3) is written without colour conversion, so very vivid colours come out a little calmer; of a Live Photo or a burst, only the main picture is saved; AVIF pictures are not opened (browsers open those themselves). The licence, and what it asks of us, is in [LICENSING.md](LICENSING.md).

## The two studios

- **PDF Studio** ([tools/pdf-studio](../tools/pdf-studio/)) is one workspace for a PDF: arrange pages, edit, sign, black out, compress, protect and remove hidden details, with one Export that does everything chosen. A rail of tools, a page canvas and a side panel on a computer; on a phone a dark editor that fills the screen, with the bars Image Studio has ([DESIGN.md](DESIGN.md#pdf-studio-on-a-phone)). Undo and redo for every page change.
- **Image Studio** ([tools/image-studio](../tools/image-studio/)) does the common picture jobs in one sitting: crop, turn, straighten, adjust, hide parts, resize, and save as JPG, PNG or WebP, for one picture or several. Each picture keeps the file as opened and a list of steps, so undo is exact and the saved file is made once, at full size. All the pixel work is our own code.

Both show only what they really do: no greyed-out buttons, no "coming soon". The single-purpose tools stay, because a page that does one thing answers a search for that thing best. Such a tool uses the studio's own part where it can: Crop Image puts Image Studio's crop frame ([cropbox.ts](../tools/image-studio/cropbox.ts), with the arithmetic of [steps.ts](../tools/image-studio/steps.ts)) on a screen that does nothing else, so both tools crop in exactly the same way.

## Full screen

Every tool page has a Full screen button. It is a layout of the page (`html.is-full`), not the browser's Fullscreen API, which iPhones lack and which ends when a page is left. It hides the site's header, the page text and the footer, and leaves one slim bar with Back, the tool's name and Exit. The choice is kept in this browser's storage on the device and applied before the first paint by one small inline script allowed by its hash ([fullscreen.ts](../apps/web/src/lib/fullscreen.ts)). Search engines and first-time visitors always get the normal page.

An editor can also fill a phone's screen by itself. A tool marked `phoneEditor: true` in its manifest (Image Studio, PDF Studio, the single-job picture tools: [DESIGN.md](DESIGN.md#the-picture-tools-on-a-phone), and the PDF tools that open a file: [DESIGN.md](DESIGN.md#the-single-job-pdf-tools-on-a-phone)) does that on a window under 64rem wide while it holds files: the page follows the tool's existing `busy` message, adds `html.is-editing` (the site's bars and text hidden, the tool pinned to the window, clear of the notch and the home bar) and pushes one history entry, so the phone's own Back returns to the normal page with the work still open ([shell.ts](../packages/tool-sdk/src/shell.ts)). No new message passes between the frame and the page, and nothing is stored.

## Languages

The site is in English, Spanish, French, Hindi, Russian and Japanese ([languages.ts](../apps/web/src/languages.ts)).

- English keeps the plain addresses; the others live under `/es/`, `/fr/`, `/hi/`, `/ru/`, `/ja/`. Nobody is redirected by browser language; a small hint offers the visitor's language.
- Every string is keyed by its English text. Page words are in `apps/web/src/i18n/<lang>.json`; a tool's words in `tools/<id>/i18n/<lang>.json` and its page text in `content.<lang>.md`. Missing words fall back to English. `node scripts/i18n-check.mjs` lists what is missing or stale.
- **A tool frame carries one language, chosen when it is built.** The frame never asks for its language, so no message was added for languages.
- A language is `noindex`, out of the sitemap and marked "Translated by a computer and not yet checked by a person" until a person who speaks it has read it (its `checked` switch).
- The offline copy keeps only the languages a visitor opened ([SECURITY-MODEL.md](SECURITY-MODEL.md#the-offline-copy)).
- Not built: right-to-left languages, and web fonts for Hindi, Russian and Japanese (they use the device's fonts).

## How the pages are made

Everything the site knows about a tool comes from its folder.

- [lib/tools.ts](../apps/web/src/lib/tools.ts) joins each built tool with its `content.md`.
- [site.ts](../apps/web/src/site.ts) holds what is not about one tool: the families (PDF, Images, Data), the display order, planned tools, reserved addresses and `repoUrl`, the address every "Source code" link uses.
- [lib/gate.ts](../apps/web/src/lib/gate.ts) is the index gate: a page with thin or copied text is built, but search engines are told to skip it ([SEARCH-GUIDE.md](SEARCH-GUIDE.md#the-index-gate)).
- Family pages, the icon page `/apps/` (where an installed copy opens) and the sitemap are made from the same list.
- **Pinned tools** come first in the tool shelf on the homepage, `/tools/` and `/apps/`. The pins are kept in the browser's storage on the device ([pins.ts](../apps/web/src/scripts/pins.ts)); a tool frame cannot read them. A visitor who has never changed a pin has the two in [default-pins.ts](../apps/web/src/lib/default-pins.ts).

## How a build is made

`pnpm build` runs three steps, in this order.

| Step | Command | What it does | Writes |
|---|---|---|---|
| 1. Tools | `pnpm build:tools` | Bundles each `core.ts` into a worker script and each `ui.ts` into a frame document, in each language. Copies engine files. Works out the fingerprints for the policies. Writes the licence notices | `apps/web/public/_tool/`, `_engine/`, `_ondemand/`, `licenses/`, `_headers`, `apps/web/src/generated/tools.json`, `THIRD-PARTY-NOTICES.txt` |
| 2. Site | Astro build | Makes the pages | `apps/web/dist/` |
| 3. Offline | `pnpm build:offline` | Lists and fingerprints every file in `dist` | `apps/web/dist/sw.js` |

- **Step 3 must be last.** A file changed afterwards no longer matches, and browsers then keep no offline copy.
- **`pnpm build:test`** also builds the hostile test tool. Never publish that build.
- **`pnpm dev`** runs step 1 once and starts Astro's development server, with no offline copy. After changing a tool's code, run `pnpm build:tools` again.
- `scripts/serve.mjs` serves `dist` with the headers from `_headers`, the way a static host would.

## Hosting

The site is static files on Cloudflare Pages, built from the repository on every push to the production branch. Its security depends on the host serving every file unchanged and sending the headers in `_headers`: features that rewrite pages or add scripts must stay off. Settings, the deploy check and how to roll back are in [HOSTING.md](HOSTING.md).

## Apps later

No app is built. Three rules keep one cheap to make: tools reach files only through the host, so an app can supply its own; everything (scripts, engines, fonts) is served by us and versioned, so an app can bundle it; pages make no assumption about the address they are served from. The sealed frame needs no second origin, so it works the same inside an app's web view. Today the site can be installed from a browser and works offline. The hostile-frame test would have to be run again inside any app wrapper.

## Limits worth knowing

- No real phone has been used. See the [validation report](VALIDATION-REPORT.md).
- An engine file comes from a package in `packages/pdf-engine`, `packages/face-finder` or `packages/heic-decoder`, from a file kept in the repository, or from a worker the build makes ([build.mjs](../packages/tool-sdk/src/build.mjs)). Files marked on demand go to `/_ondemand/`, are fetched only when the tool asks, and are kept offline only once used.
