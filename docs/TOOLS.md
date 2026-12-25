# Tool catalogue

Twenty-six tools. Checked on 8 December 2026 at commit `d681e31`; HEIC to JPG, the Password Generator, Unlock PDF and Sign PDF were added on 25 December 2026. The names and families come from each `manifest.ts`. Each tool's page is at `/<id>/`, and in Spanish, French, Hindi, Russian and Japanese at `/<lang>/<id>/` ([languages](ARCHITECTURE.md#languages)). Every tool has its screen words in `tools/<id>/i18n/<lang>.json` and its page text in `tools/<id>/content.<lang>.md`. No translation has been read by a person who speaks the language.

"Work" is what does the job. "Unit" tests run in Node. "Browser" tests are in `tests/e2e`.

Every tool is also covered by shared tests: [site.spec.ts](../tests/e2e/site.spec.ts) (page and security policy), [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts), [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) (the start button is on a phone's first screen) and [offline.spec.ts](../tests/e2e/offline.spec.ts) (every page opens with the server off). What each tool was made to do in a test, and what was not tried, is in the [validation report](VALIDATION-REPORT.md).

## PDF (16 tools)

All use MuPDF through [packages/pdf-engine](../packages/pdf-engine/src/index.ts). Function names below are in that file.

| Id | What it does | Work | Screen | Unit tests | Browser tests |
|---|---|---|---|---|---|
| [`pdf-studio`](../tools/pdf-studio/) | Arranges pages, then compresses, cleans and locks, with one save | `assemble`, `finishPdf` | shared (`organize`, with a finish panel) | [finish](../packages/pdf-engine/src/finish.test.ts), [index](../packages/pdf-engine/src/index.test.ts) | [pdf-studio](../tests/e2e/pdf-studio.spec.ts) |
| [`edit-pdf`](../tools/edit-pdf/) | Adds text, pictures and white boxes to pages | `addToPages` | [own](../tools/edit-pdf/ui.ts) | [edit](../packages/pdf-engine/src/edit.test.ts) | [edit-pdf](../tests/e2e/edit-pdf.spec.ts) |
| [`sign-pdf`](../tools/sign-pdf/) | Puts a signature on pages: drawn, typed or a photo of it, placed with a tap. The signature is a picture on the page, not a certificate. Built on Edit PDF's page view and box layer | `addToPages` | [own](../tools/sign-pdf/ui.ts), with [place.ts](../tools/sign-pdf/place.ts) for where it goes | [place](../tools/sign-pdf/place.test.ts), [edit](../packages/pdf-engine/src/edit.test.ts) | [sign-pdf](../tests/e2e/sign-pdf.spec.ts) |
| [`merge-pdf`](../tools/merge-pdf/) | Joins several PDFs | `assemble` | shared (`merge`) | [index](../packages/pdf-engine/src/index.test.ts), [keep](../packages/pdf-engine/src/keep.test.ts) | [merge-pdf](../tests/e2e/merge-pdf.spec.ts), [offline](../tests/e2e/offline.spec.ts) |
| [`split-pdf`](../tools/split-pdf/) | Pulls out pages or splits into several files | `assemble` | shared (`extract`) | [index](../packages/pdf-engine/src/index.test.ts), [pages](../packages/pdf-engine/src/pages.test.ts) | [split-pdf](../tests/e2e/split-pdf.spec.ts), [page-buttons](../tests/e2e/page-buttons.spec.ts) |
| [`organize-pdf`](../tools/organize-pdf/) | Moves, turns, removes and mixes pages | `assemble` | shared (`organize`) | [index](../packages/pdf-engine/src/index.test.ts), [keep](../packages/pdf-engine/src/keep.test.ts) | [organize-pdf](../tests/e2e/organize-pdf.spec.ts), [page-buttons](../tests/e2e/page-buttons.spec.ts), [screens](../tests/e2e/screens.spec.ts) |
| [`delete-pdf-pages`](../tools/delete-pdf-pages/) | Removes pages | `assemble` | shared (`delete`) | [keep](../packages/pdf-engine/src/keep.test.ts), [pages](../packages/pdf-engine/src/pages.test.ts) | [delete-pdf-pages](../tests/e2e/delete-pdf-pages.spec.ts), [page-buttons](../tests/e2e/page-buttons.spec.ts) |
| [`add-pages-to-pdf`](../tools/add-pages-to-pdf/) | Inserts another PDF or blank pages | `assemble` | shared (`insert`) | [index](../packages/pdf-engine/src/index.test.ts) | [add-pages-to-pdf](../tests/e2e/add-pages-to-pdf.spec.ts), [page-buttons](../tests/e2e/page-buttons.spec.ts) |
| [`rotate-pdf`](../tools/rotate-pdf/) | Turns pages and saves the turn | `assemble` | shared (`rotate`) | [index](../packages/pdf-engine/src/index.test.ts), [keep](../packages/pdf-engine/src/keep.test.ts) | [rotate-pdf](../tests/e2e/rotate-pdf.spec.ts), [page-buttons](../tests/e2e/page-buttons.spec.ts) |
| [`jpg-to-pdf`](../tools/jpg-to-pdf/) | Turns pictures into one PDF | `imagesToPdf` | shared (`from-images`) | [index](../packages/pdf-engine/src/index.test.ts) | [jpg-to-pdf](../tests/e2e/jpg-to-pdf.spec.ts) |
| [`pdf-to-jpg`](../tools/pdf-to-jpg/) | Saves pages as pictures | `renderPage` | shared (`to-images`) | [index](../packages/pdf-engine/src/index.test.ts), [render-turn](../packages/pdf-engine/src/render-turn.test.ts) | [pdf-to-jpg](../tests/e2e/pdf-to-jpg.spec.ts), [page-buttons](../tests/e2e/page-buttons.spec.ts) |
| [`compress-pdf`](../tools/compress-pdf/) | Makes a PDF smaller, or several at once into one ZIP | `compress` | [own](../tools/compress-pdf/ui.ts), several at once in [batch.ts](../tools/compress-pdf/batch.ts) | [compress](../packages/pdf-engine/src/compress.test.ts) | [compress-pdf](../tests/e2e/compress-pdf.spec.ts), [several](../tests/e2e/compress-pdf-many.spec.ts) |
| [`redact-pdf`](../tools/redact-pdf/) | Removes what is under the boxes you draw | `redact` | [own](../tools/redact-pdf/ui.ts) | [redact](../packages/pdf-engine/src/redact.test.ts) | [redact-pdf](../tests/e2e/redact-pdf.spec.ts) |
| [`remove-pdf-metadata`](../tools/remove-pdf-metadata/) | Lists and removes hidden details | `details`, `cleanDetails` | [own](../tools/remove-pdf-metadata/ui.ts) | [details](../packages/pdf-engine/src/details.test.ts) | [remove-pdf-metadata](../tests/e2e/remove-pdf-metadata.spec.ts) |
| [`protect-pdf`](../tools/protect-pdf/) | Adds or removes a password | `protect`, `unprotect` | [own](../tools/protect-pdf/ui.ts) | [protect](../packages/pdf-engine/src/protect.test.ts) | [protect-pdf](../tests/e2e/protect-pdf.spec.ts) |
| [`unlock-pdf`](../tools/unlock-pdf/) | Removes a password the visitor knows: the password is typed once and the copy is made at once. One job of Protect PDF with a page and a screen of its own | `unprotect` | [own](../tools/unlock-pdf/ui.ts) | [protect](../packages/pdf-engine/src/protect.test.ts), [keep](../packages/pdf-engine/src/keep.test.ts) | [unlock-pdf](../tests/e2e/unlock-pdf.spec.ts) |

The shared screen is [workspace.ts](../packages/pdf-engine/src/workspace.ts). The functions a screen may call are listed in [api.ts](../packages/pdf-engine/src/api.ts).

## Images (7 tools)

No outside engine, except Blur Image's "Find faces", which runs YuNet with ONNX Runtime Web from [packages/face-finder](../packages/face-finder/src/yunet.ts), fetched only when used ([finding faces](ARCHITECTURE.md#finding-faces)), and HEIC to JPG, which opens photos with libheif from [packages/heic-decoder](../packages/heic-decoder/src/index.ts), fetched when that tool opens ([opening HEIC photos](ARCHITECTURE.md#opening-heic-photos)). The rest of the code is our own, and the browser opens and writes pictures.

| Id | What it does | Work | Unit tests | Browser tests |
|---|---|---|---|---|
| [`image-studio`](../tools/image-studio/) | One workspace for several pictures: crop (free or a shape), turn, flip, straighten, adjust, hide a part, resize, then save one or all as a ZIP. Edits are a list of steps with undo and redo ([the two studios](ARCHITECTURE.md#the-two-studios)) | [steps.ts](../tools/image-studio/steps.ts) (steps, sizes, history, crop frame), [core.ts](../tools/image-studio/core.ts) (the dots; hiding is Blur Image's `hideRegions`), [cropbox.ts](../tools/image-studio/cropbox.ts) | [core](../tools/image-studio/core.test.ts) | [image-studio](../tests/e2e/image-studio.spec.ts) |
| [`remove-photo-location`](../tools/remove-photo-location/) | Shows what a JPG gives away and removes it | [core.ts](../tools/remove-photo-location/core.ts): `inspectPhoto`, `cleanPhoto` | [core](../tools/remove-photo-location/core.test.ts) | [remove-photo-location](../tests/e2e/remove-photo-location.spec.ts) |
| [`blur-image`](../tools/blur-image/) | Blacks out, blurs or pixelates boxes or ovals in a picture. "Find faces" puts an oval on each face it finds | [core.ts](../tools/blur-image/core.ts): `hideRegions`; [ui.ts](../packages/face-finder/src/ui.ts) with [yunet.ts](../packages/face-finder/src/yunet.ts) and [worker.ts](../packages/face-finder/src/worker.ts) | [core](../tools/blur-image/core.test.ts), [yunet](../packages/face-finder/src/yunet.test.ts) | [blur-image](../tests/e2e/blur-image.spec.ts), [blur-faces](../tests/e2e/blur-faces.spec.ts) |
| [`resize-image`](../tools/resize-image/) | Fits pictures to a size or a percent, or crops one to a size from a list ([templates.ts](../packages/tool-sdk/src/templates.ts)) with a crop frame | [imagetool.ts](../packages/tool-sdk/src/imagetool.ts), sizes from [imagemath.ts](../packages/tool-sdk/src/imagemath.ts), frame from [cropframe.ts](../packages/tool-sdk/src/cropframe.ts) and [cropmath.ts](../packages/tool-sdk/src/cropmath.ts) | [imagemath](../packages/tool-sdk/src/imagemath.test.ts), [cropmath](../packages/tool-sdk/src/cropmath.test.ts) | [image-tools](../tests/e2e/image-tools.spec.ts), [resize-templates](../tests/e2e/resize-templates.spec.ts) |
| [`passport-photo`](../tools/passport-photo/) | Cuts a photo to the passport size a country asks for, with a head guide and a print sheet | [countries.ts](../tools/passport-photo/countries.ts) (sizes and sources), [layout.ts](../tools/passport-photo/layout.ts) | [layout](../tools/passport-photo/layout.test.ts) | [passport-photo](../tests/e2e/passport-photo.spec.ts) |
| [`compress-image`](../tools/compress-image/) | Makes picture files smaller | [imagetool.ts](../packages/tool-sdk/src/imagetool.ts), sizes from [imagemath.ts](../packages/tool-sdk/src/imagemath.ts) | [imagemath](../packages/tool-sdk/src/imagemath.test.ts) | [image-tools](../tests/e2e/image-tools.spec.ts) |

| [`heic-to-jpg`](../tools/heic-to-jpg/) | Turns HEIC and HEIF photos into JPG or PNG, at full size and upright, one or many | [core.ts](../tools/heic-to-jpg/core.ts): `openPhoto`, with [heic-decoder](../packages/heic-decoder/src/index.ts) (libheif) and [heif.ts](../packages/heic-decoder/src/heif.ts); the screen is [imagetool.ts](../packages/tool-sdk/src/imagetool.ts) in its `convert` mode | [core](../tools/heic-to-jpg/core.test.ts), [heif](../packages/heic-decoder/src/heif.test.ts) | [heic-to-jpg](../tests/e2e/heic-to-jpg.spec.ts) |

Resize Image, Compress Image and Passport Photo do their work on the frame's page, using the browser's own picture functions. Their `core.ts` is empty. HEIC to JPG opens each photo in its worker, and the frame's page then writes the JPG the same way.

## Data (3 tools)

No outside engine. The Password Generator is the one tool that is not about a file; it sits here because the site has no family for it. Its passphrase words come from the EFF Long Wordlist, a data file in [third-party/eff-wordlist](../third-party/eff-wordlist/).

| Id | What it does | Work | Unit tests | Browser tests |
|---|---|---|---|---|
| [`json-formatter`](../tools/json-formatter/) | Formats, checks, minifies and repairs JSON | [core.ts](../tools/json-formatter/core.ts): `formatJson`, `repairJson` | [core](../tools/json-formatter/core.test.ts), with [JSONTestSuite](../third-party/JSONTestSuite/) files | [json-formatter](../tests/e2e/json-formatter.spec.ts) |
| [`csv-to-json`](../tools/csv-to-json/) | Converts CSV and JSON both ways | [core.ts](../tools/csv-to-json/core.ts): `csvToJson`, `jsonToCsv` | [core](../tools/csv-to-json/core.test.ts) | [csv-to-json](../tests/e2e/csv-to-json.spec.ts) |
| [`password-generator`](../tools/password-generator/) | Makes random passwords and passphrases, and estimates how hard a typed password is to guess ([passwords](ARCHITECTURE.md#passwords)) | [random.ts](../tools/password-generator/random.ts) (fair choices), [generate.ts](../tools/password-generator/generate.ts), [strength.ts](../tools/password-generator/strength.ts) with [common.ts](../tools/password-generator/common.ts), offered by [core.ts](../tools/password-generator/core.ts) | [core](../tools/password-generator/core.test.ts) | [password-generator](../tests/e2e/password-generator.spec.ts) |

## Not tools

- **Planned**: "Mark up a screenshot" and "Find private details" are step 3 of the [roadmap](ROADMAP.md). Since 8 December 2026 the site no longer names them: it shows only tools that work. The list in [site.ts](../apps/web/src/site.ts) is empty.
- **The hostile test tool** ([tools-test/hostile](../tools-test/hostile/)) is built only for tests.
