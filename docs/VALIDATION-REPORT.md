# Validation report

7 December 2026, with the test numbers and nine tools added on 8 December 2026. Written at the end of Phase 5, for the owner's review at Stop 2.

This report says what was run, what it found, and what was **not** tested. Every number here comes from a run on the owner's PC that day. The logs are in `test-results/` (not committed).

## The short version

- **The PDF tools that show files or pages got a phone editor on 26 December 2026** (Merge, Split, Organize, Delete Pages, Add Pages, Rotate, PDF to JPG, Scan to PDF, JPG to PDF), on the branch `claude/pdf-tools-phone`. It has a section of its own below.
- **Compress, Protect, Unlock, Remove PDF Metadata and PDF to Text got the same phone editor on 26 December 2026**, with a section of their own below.
- **Edit, Redact, Sign and Watermark got the same phone editor on 26 December 2026**, and a press on its bars can no longer be lost. Both have sections of their own below.
- **Crop Image was added on 25 December 2026**, on the branch `claude/crop-image` cut from main at `d4f3b9a`, and has a section of its own below.
- **PDF to Text was added on 25 December 2026**, the sixth tool built on `claude/more-tools`, and has a section of its own below.
- **Watermark PDF was added on 25 December 2026**, the fifth tool built on `claude/more-tools`, and has a section of its own below.
- **Scan to PDF was added on 25 December 2026**, the fourth tool built on `claude/more-tools` (Crop Image, fourth in the list, waits for a rebase), and has a section of its own below.
- **Convert Image was added on 25 December 2026**, the third tool on `claude/more-tools`, and has a section of its own below.
- **Sign PDF was added on 25 December 2026**, the second tool on `claude/more-tools`, and has a section of its own below.
- **Unlock PDF was added on 25 December 2026**, the first of seven tools on the branch `claude/more-tools`, and has a section of its own below.
- **Password Generator was added on 25 December 2026**, after HEIC to JPG, and has a section of its own below.
- **HEIC to JPG was added on 25 December 2026** and has a section of its own below. The rest of this list is as written on 8 December.
- **Twenty-one tools work** (Passport Photo is the newest): Merge PDF, Split PDF, Organize PDF, Delete PDF Pages, Add Pages to PDF, Rotate PDF, JPG to PDF, PDF to JPG, Compress PDF, Redact PDF, Remove PDF Metadata, Protect PDF, Remove Photo Location, Blur Image, Resize Image, Compress Image, the JSON Formatter, CSV to JSON, PDF Studio, which does several of the PDF jobs in one sitting, and Edit PDF, which adds text, pictures and white boxes to pages. Each was driven through a real browser, and every file it produced was opened again and read back.
- **They work in three browser engines**: Chromium 159, Firefox 161 and WebKit 27.2 (Safari's engine), and at an iPhone and an Android screen size.
- **Nothing a tool opens can be sent anywhere.** A deliberately hostile tool tried 58 ways out on each of the five targets. Nothing arrived.
- **The tests found real faults**, which were fixed. The worst: the first version of the PDF engine silently dropped highlights, comments, links and filled-in form contents. They are listed below.
- **Nothing was tested on a real phone.** Every "iPhone" and "Android" result is a desktop browser set to a phone's screen size and touch input. This is the largest gap, and only the owner can close it.

## The page-grid PDF tools on a phone (26 December 2026, branch `claude/pdf-tools-phone`)

Nine tools share one screen ([workspace.ts](../packages/pdf-engine/src/workspace.ts)). Under 64rem wide, once a file is open, that screen now draws a dark editor that fills the phone: Back, the tool's name, a menu and Save on top; the files or the pages; at most one slim line; one bar of options ([DESIGN.md](DESIGN.md#the-single-job-pdf-tools-on-a-phone)). The bars are the studios' ([phonebars.ts](../packages/tool-sdk/src/phonebars.ts)); the full screen follows the existing `busy` message. No new dependency and no new door. A computer keeps its layout, and the same lists and settings are worked on both.

**Decisions.**

- **One press on Save saves.** The file is made 0.7 s after each change, so the press itself hands it to the browser. Pressed before that, Save says "Preparing…" and the result offers Download; nothing is saved after a wait.
- **A large job is not made after every tap:** more than 8 pictures, PDF to JPG beyond 8 pages at the Good size (2 at Print), or more than 300 pages. Those are made on the press.
- **After a one-press save the page comes back**, with the result card saying "Your PDF is saved", Download again and Share. The editor does not stay over a file that is already saved.
- **Arrange.** Where a tap marks or turns a page (Delete Pages, Split, PDF to JPG, Rotate), Arrange in the bar switches to picking, so pages can be moved and turned there too.
- **A page's number is under its button, not in it**, so what a screen reader says ("page 1 of file A") never differs from words on the button.

**What was run**, on the owner's PC, at the commit that holds this change alone:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 351 of 351 passed. [keep.test.ts](../packages/pdf-engine/src/keep.test.ts) is untouched |
| `pnpm build:test` | exit 0 |
| `pnpm build` | exit 0, run with the two later groups of tools on top of this commit, for the screenshots |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [pdf-tools-phone.spec.ts](../tests/e2e/pdf-tools-phone.spec.ts), the nine tools' own specs, [page-buttons.spec.ts](../tests/e2e/page-buttons.spec.ts) and [screens.spec.ts](../tests/e2e/screens.spec.ts), on the five targets | 190 passed, 170 skipped on purpose (the computer's layout on the two phones, the phone layout on the three computers) |
| [site](../tests/e2e/site.spec.ts), [full-screen](../tests/e2e/full-screen.spec.ts), [tool-edges](../tests/e2e/tool-edges.spec.ts), [sealed-frame](../tests/e2e/sealed-frame.spec.ts), [languages](../tests/e2e/languages.spec.ts) and [offline](../tests/e2e/offline.spec.ts), on the five targets | 288 passed, 6 skipped on purpose, 1 failed once: a language test on the iPhone target saw the offline worker's own check for a newer version. It opens no file and passed 3 of 3 when repeated alone |
| [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts), all of it, on the two phone targets | 270 passed, 12 skipped on purpose |
| accessibility.spec.ts on the five targets, before the fixes listed below | Chromium and WebKit: all passed. Firefox: 12 scans lost their page and passed when tried again ([testing](TESTING.md#known-limits-of-the-test-set-up-in-firefox)). The two phones: the findings below |

**What the new tests do.** On the two phone targets, every job of each tool is done through the bar and the saved file is read back by a separate program: files merged in a new order under a typed name; pages picked, typed as ranges, split one by one and every few pages into a ZIP; pages moved, turned, deleted and mixed from two files, with a blank page; pages removed by tap and by number, and never all of them; pages added before a picked page; pages turned right and left, all at once, and the turns undone; pages saved as JPG and PNG at two sizes; pictures and scans made into a PDF in each look and on A4. They also check that the editor fills the screen with nothing of the computer's layout drawn, that Save says what is missing when there is nothing to save, that a file not yet made is prepared and then offered for download without being saved behind the visitor's back, Back with and without a change, the menu, the keyboard in the bar, and that no word in the bars is cut in any of the six languages.

**Found by the tests and fixed.**

- **The editor stayed 420 px tall on the Android target**, four runs in five: the frame grows when the page hides its own bars, and Chromium told the frame so 1.5 s late. The editor now follows the window's height itself, and is drawn only once that height has stopped changing ([phone-height.ts](../packages/pdf-engine/src/phone-height.ts)), so its bars never move under a finger.
- **A label in the slim line was cut in Russian** ("Страниц в каждом файле"). The number in Split's "Every N" line no longer has a label of its own; the pressed option says what it is for.
- **The accessibility scan refused the page buttons:** the visible "A1" was not part of the spoken name "page 1 of file A". The number moved under the button.
- **The phone test of tap sizes** opens every tool in every state and was near its time limit. It is now seven tests, one for each family of tools.
- Two offline tests and one site test read something on the page that the editor covers while a file is open; they now close the editor first, or wait for the pages.

**Not tested.** No real phone: both "phones" are desktop browsers set to a phone's screen and touch. The whole browser suite was not run for this change. No PDF larger than 80 pages was opened in the phone editor.

Screenshots are in [docs/design/pdf-tools-phone](design/pdf-tools-phone/) (states 01 to 20).

### The follow-up: a press on the bars always lands

A press made the moment the editor showed could be lost: the editor was drawn, then resized when the phone's window settled, and a button moved from under the finger. The editor now stays out of sight until the window's height has been still for 200 ms ([phone-height.ts](../packages/pdf-engine/src/phone-height.ts)), nothing in it scrolls smoothly, and what is drawn inside a bar button never takes the press from the button.

| Check | Result |
|---|---|
| `pnpm build:test` | exit 0 |
| [pdf-tools-press.spec.ts](../tests/e2e/pdf-tools-press.spec.ts), the nine tools, on WebKit in a 900 × 700 window and on the iPhone target | 18 of 18 passed: 360 fresh loads, a bar button pressed as soon as it showed, every press took effect within 3 s |
| [pdf-tools-phone.spec.ts](../tests/e2e/pdf-tools-phone.spec.ts) with eleven more tests, on the two phone targets | 70 passed, 2 skipped on purpose, 2 failed: a new test pressed a Delete button that Split's Arrange bar does not have. The test was rewritten and passed on both phones |
| The Scan to PDF scans and the 44 px tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts), on the two phone targets | 18 passed, 2 skipped on purpose |

The eleven tests cover what the computer's tests covered and the phone's did not: files that cannot be used or are damaged, work with the server off, a sideways photo, a file that is not a picture, a page moved and saved, the keyboard alone, a document of 78 pages, and previews drawn only near the screen.

## The one-page PDF tools on a phone (26 December 2026, branch `claude/pdf-tools-phone`)

Edit, Redact, Sign and Watermark use the same dark editor through one shared shell ([phone-shell.ts](../packages/pdf-engine/src/phone-shell.ts)): the page fills the middle, a pager sits on its corner, and each tool's choices are one bar with at most one slim line. No new dependency and no new door. A computer keeps its layout.

**What was run**, on the owner's PC, at the commit that holds this change and the follow-up:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 351 of 351 passed. [keep.test.ts](../packages/pdf-engine/src/keep.test.ts) is untouched |
| `pnpm build:test` and `pnpm build` | exit 0 |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [pdf-page-tools-phone.spec.ts](../tests/e2e/pdf-page-tools-phone.spec.ts), on the two phone targets | First run: 19 passed, 5 failed, the three findings below. After the fixes: 24 passed, 2 skipped on purpose |
| pdf-tools-press.spec.ts, thirteen tools, on WebKit and the iPhone target | 26 of 26 passed (520 presses). The four tools of this change again after the last fix: 8 of 8 (160 presses) |
| The specs of Edit, Redact, Sign and Watermark, on the five targets | 112 passed, 48 skipped on purpose |
| [text-box.spec.ts](../tests/e2e/text-box.spec.ts), [size-first.spec.ts](../tests/e2e/size-first.spec.ts) and the two phone specs with them, on the five targets | 263 passed, 204 skipped on purpose, 8 failed on the phones: a helper asked whether the editor was showing while it was still out of sight. The helper now waits; the specs it failed in pass (the row above) |
| accessibility.spec.ts, all of it, on the two phone targets | 276 passed, 12 skipped on purpose |
| accessibility.spec.ts on Chromium, Firefox and WebKit | 319 passed, 106 skipped on purpose. 7 Firefox scans lost their page and passed when tried again ([testing](TESTING.md#known-limits-of-the-test-set-up-in-firefox)) |
| [full-screen](../tests/e2e/full-screen.spec.ts), [sealed-frame](../tests/e2e/sealed-frame.spec.ts), [first-screen](../tests/e2e/first-screen.spec.ts), [screens](../tests/e2e/screens.spec.ts), [tool-edges](../tests/e2e/tool-edges.spec.ts) and [site](../tests/e2e/site.spec.ts), on the five targets | 262 passed, 107 skipped on purpose, 1 failed: a site test on the iPhone target, for the helper's reason |
| [languages](../tests/e2e/languages.spec.ts) and [offline](../tests/e2e/offline.spec.ts), on the five targets | All 110 tests ran and 1 failed: an offline test on the Android target, for the helper's reason. The run stopped before it printed its totals |
| site and offline again on the two phone targets, with the helper | 40 of 40 passed |

**Found by the tests and fixed.**

- **Edit's page ran under the top bar on the iPhone target.** Edit's own style for its page was loaded later and won over the editor's size for it. The editor's rule is now the stronger one.
- **A new signature sat a little above the middle of the page.** It is now placed in the middle.
- **The Russian name in Redact's top bar was cut.** "Redact" is now "Скрыть" in Russian, on the computer's button too.

**What differs from a computer.** Split's Arrange bar on a phone has no Delete: a page that is not wanted is left unpicked.

**Not tested.** No real phone. The whole browser suite was not run. The follow-up commit was not run on its own after three test files were corrected in it; they ran with this change on top.

Screenshots are in [docs/design/pdf-tools-phone](design/pdf-tools-phone/) (states 21 to 29), from the real build of this commit.

## The PDF tools with one setting, on a phone (26 December 2026, branch `claude/pdf-tools-phone`)

Compress, Protect, Unlock, Remove PDF Metadata ("Clean") and PDF to Text use the same dark editor through the shared shell ([phone-shell.ts](../packages/pdf-engine/src/phone-shell.ts)). A page of the PDF fills the middle; the one setting is the slim line (the slider and the new size, the password); PDF to Text shows the words in place of the page. No new dependency and no new door. A computer keeps its layout.

**What was run**, on the owner's PC, at the commit that holds this change, on main at `48e9a40`:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 351 of 351 passed. [keep.test.ts](../packages/pdf-engine/src/keep.test.ts) is untouched |
| `pnpm build:test` and `pnpm build` | exit 0 |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [pdf-form-tools-phone.spec.ts](../tests/e2e/pdf-form-tools-phone.spec.ts), on the two phone targets | First run: 16 passed, 2 skipped on purpose, 6 failed: the finding below, and a test that looked for "Password" and also found the button "Hide the password". After the fixes: 22 passed, 2 skipped on purpose |
| [pdf-tools-press.spec.ts](../tests/e2e/pdf-tools-press.spec.ts), all eighteen tools, on WebKit in a 900 × 700 window and on the iPhone target | First run: 35 of 36 passed, with the five tools of this change among them. In Sign PDF on the iPhone target, the fifth load's press was never made: see below. Sign PDF alone, eight more times on the iPhone target: 8 of 8 (160 presses). The whole file again: 36 of 36 (720 presses) |
| The specs of Compress (three files), Protect, Unlock, Remove PDF Metadata and PDF to Text, with [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts), on the five targets | 188 passed, 99 skipped on purpose, 3 failed: one test on the three computers found two boxes of one class where it expected one. The test now names its box; Remove PDF Metadata's spec again on the five targets: 12 passed, 8 skipped on purpose |
| [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts), all of it, on the two phone targets | 282 passed, 12 skipped on purpose |
| accessibility.spec.ts on Chromium, Firefox and WebKit | 303 passed, 115 skipped on purpose. 23 Firefox scans lost their page and passed when tried again ([testing](TESTING.md#known-limits-of-the-test-set-up-in-firefox)) |
| [site](../tests/e2e/site.spec.ts), [sealed-frame](../tests/e2e/sealed-frame.spec.ts), [screens](../tests/e2e/screens.spec.ts), [full-screen](../tests/e2e/full-screen.spec.ts), [first-screen](../tests/e2e/first-screen.spec.ts) and [tool-edges](../tests/e2e/tool-edges.spec.ts), on the five targets | 263 passed, 107 skipped on purpose |
| [languages](../tests/e2e/languages.spec.ts) and [offline](../tests/e2e/offline.spec.ts), on the five targets | 106 passed, 4 skipped on purpose |

**Found by the tests and fixed.**

- **PDF to Text offered Save for a scanned PDF of several pages.** The page marks ("--- Page 1 ---") counted as words, so a press saved a file that held marks and nothing else. A PDF with no words now has nothing to save, and Save says so, as on a computer.

**The press that was never made.** In one run of the stress test, the test tool waited 234 s to press Sign PDF's "Type" button on the iPhone target and never pressed it. The recording of the screen shows the editor fully drawn, with the button in its place, and no change on the screen during the wait. No press was sent, so none was lost; why the tool held the button to be not ready is not known. It did not happen again in 880 further presses. The test now gives up such a press after 10 s and reports where the button was then and half a second later, what was at its middle, whether it and the editor were in sight, and whether the frame was still being given animation frames.

**Not tested.** No real phone. The whole browser suite was not run.

Screenshots are in [docs/design/pdf-tools-phone](design/pdf-tools-phone/) (states 30 to 35), from the real build of this commit.

## Crop Image (25 December 2026, branch `claude/crop-image`)

A new tool with a screen of its own and no work for its worker. The visitor opens one picture, a frame lies on it, and the part inside the frame is saved as a new file of the same kind. No new dependency and no new door.

**What is reused, and from where.** The frame is Image Studio's own, imported from where it is today: `createCropBox` from [tools/image-studio/cropbox.ts](../tools/image-studio/cropbox.ts), which brings `dragCorner`, `startFrame` and `cropInside` of [steps.ts](../tools/image-studio/steps.ts) and the shared [cropmath.ts](../packages/tool-sdk/src/cropmath.ts). No file of Image Studio was changed, moved or renamed. The frame's looks (about fifteen lines of CSS) are repeated in [ui.css](../tools/crop-image/ui.css), because Image Studio's style sheet holds them together with the whole editor; they move to one place when the frame moves into the tool SDK.

**Decisions.**

- **One picture at a time.** Each picture needs its frame in a different place. The page says that Image Studio keeps a crop for each of several pictures.
- **Nine shapes:** Free, 1:1, the upright 4:5, 3:4, 2:3 and 9:16, and the wide 4:3, 3:2 and 16:9. A picture opens free with the frame around all of it, and the main button stays off until the frame is smaller than the picture.
- **The part is copied dot for dot** by the browser from the opened picture, with no smoothing, and saved as the kind the picture was: a PNG exactly, a JPG or WebP at quality 0.92. A browser that cannot write WebP saves a PNG, names it so and says so.
- **On a phone the tool stays in the page** and is not the dark editor that fills the screen: the picture comes first, up to 55% of the screen's height, the shapes are one row of small drawings that scrolls sideways, and there is one main button. On a computer the picture is on the left and the choices beside it.
- **A very large picture** (over the size a phone can draw) is cropped from a smaller copy, as in the other picture tools, and the screen says at what size.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 350 of 350 passed. 9 are new, in [shapes.test.ts](../tools/crop-image/shapes.test.ts) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [crop-image.spec.ts](../tests/e2e/crop-image.spec.ts) on the five targets | 45 of 45 passed |
| crop-image.spec.ts, [image-studio.spec.ts](../tests/e2e/image-studio.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts), [offline.spec.ts](../tests/e2e/offline.spec.ts) and [site.spec.ts](../tests/e2e/site.spec.ts) together, on the five targets, before the one change of colour described below | 280 passed, 10 skipped on purpose |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) and [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) whose names mention Crop Image or crop-image | 17 passed, 3 skipped on purpose (the phone-only first-screen test on the desktop targets) |
| The phone test "at least 44 px tall" in accessibility.spec.ts, on the two phone targets | 2 of 2 passed |

**What the new tests do.** In the browsers: a corner dragged inward gives a PNG whose 240,000 dots each equal the original's dot at that place, with no request and no error; each shape gives the largest frame of that shape, a fixed shape stays that shape under a dragged corner, and a square is cut from the middle; the keyboard resizes and moves the frame and the saved part is where the frame was; a turned phone photo is cropped upright, stays a JPG and carries no camera details; see-through parts of a PNG stay see-through; a WebP stays a WebP where the browser writes one and is a named PNG with a note where it cannot; back from the result the frame is where it was; a file that is not a picture is refused in plain words; and the layout is beside the picture on a computer and picture, one row of shapes, one button on a phone. The unit tests cover the list of shapes, the saved kind and name, a frame around the whole picture, the largest frame of each shape, the part of a very large picture a frame stands for, and how tall the picture is drawn.

**Found by the tests and fixed.** The accessibility scan refused the name of the chosen shape: accent blue on the tinted ground was too faint. The name is now in the darkest ink and only the small drawing is blue. The scan passed on all five targets after that; the 290-test run above was made just before this change, which touched one colour rule, and crop-image.spec.ts was run again after it (45 of 45).

**Not tested.** No real phone, and no real finger: the drags in the tests are pointer events made in the page. No picture over the size a phone can draw was cropped in a browser; that path is covered by a unit test of the arithmetic only. No photograph from a camera, only pictures made for the tests. The whole browser suite was not run for this change.

Screenshots at three sizes are in [docs/design/crop-image](design/crop-image/).

## PDF to Text (25 December 2026, branch `claude/more-tools`)

A new tool with a screen of its own and one new function in the PDF engine (`readWords`, appended to [index.ts](../packages/pdf-engine/src/index.ts)). The visitor opens a PDF and its words are in a box at once: all pages together, with or without a line naming each page, or one page at a time. Copy uses the existing `copy` door; Download saves a UTF-8 `.txt` file. No new dependency and no new door.

**Decisions.**

- **No OCR, and said plainly.** A page that has no words and shows a picture is reported as a picture. For a PDF made only of such pages the screen says, as information and not as an error, that it is made of pictures of pages and that a picture holds no words; it offers nothing to copy. In a PDF that mixes typed and scanned pages, the words of the typed pages are shown with one line naming the picture pages.
- **How a picture page is told:** the page has no letters at all, and MuPDF finds at least one picture on it. A page with any letters is treated as a page of words, so a scan that already carries hidden words from another program gives those words.
- **The words are given as the PDF stores them.** Nothing is guessed or corrected; only spaces at line ends and runs of empty lines are tidied. The page says that tables and columns can come out mixed, because a PDF stores positions and not reading order.
- **The text file** is UTF-8 with the line ends Windows expects, and no mark at its start.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 341 of 341 passed. 12 are new: 7 in [words.test.ts](../packages/pdf-engine/src/words.test.ts) (the engine), 5 in [words.test.ts](../tools/pdf-to-text/words.test.ts) (the tool) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [pdf-to-text.spec.ts](../tests/e2e/pdf-to-text.spec.ts), [pdf-to-jpg.spec.ts](../tests/e2e/pdf-to-jpg.spec.ts), [watermark-pdf.spec.ts](../tests/e2e/watermark-pdf.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) and [offline.spec.ts](../tests/e2e/offline.spec.ts) together, on the five targets | 215 passed, 10 skipped on purpose (keyboard tests on the two phones and tap-size tests on the three desktop targets). 50 of them are the new file: 10 tests on 5 targets |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) and [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) whose names mention PDF to Text | 22 passed, 3 skipped on purpose (the phone-only first-screen test on the desktop targets) |
| The phone tests "every PDF tool" in [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts) and "at least 44 px tall" in accessibility.spec.ts, on the two phone targets | 4 of 4 passed |

**What the new tests do.** The engine: the words of three pages come out page by page; a PDF of two pictures gives no words and two picture pages; a typed page, a scanned page and a typed page are told apart; an empty page has no words and is not called a picture; three lines stay three lines in reading order; tidying leaves no spaces at line ends and one empty line at most. The tool's own sums: what kind a document is, counting words, joining pages with and without page lines, listing page numbers for a sentence, and the bytes of the text file. In the browser: a three-page PDF shows all its words at once with "9 words on 3 pages"; the downloaded `alpha.txt` holds exactly what the box shows; Copy says "Copied", and in Chromium the clipboard is read back and matches; no request is made. Without page lines the text is unbroken. One page at a time, on a 12-page file: the box, Copy and the file `long-page-5.txt` hold page 5 only. A one-page PDF has nothing to choose. A scanned PDF of two pages, and one of a single page, get the calm line, no error, no box and no Copy. A PDF with a scanned page in the middle names page 2 as a picture, gives the words of pages 1 and 3, and offers nothing to copy for page 2 alone. A locked PDF asks for its password first; a picture named as a PDF is turned away by name. Everything can be done with the keyboard. The tool works with the connection off. On phones every control is at least 44 px tall.

**Limits.**

- **The test PDFs are simple:** one short line a page, or three lines. Real documents with columns, tables, footnotes, right-to-left writing or letters stored without a way back to their characters were not tried; the order and the letters are whatever MuPDF's text extraction gives.
- **A scan with a few stray letters** (a stamped page number added by a program, say) counts as a page of words, and only those letters are shown, without the note about pictures.
- The clipboard was read back in Chromium only.
- The largest test file has 80 pages elsewhere in the suite; here the largest is 12. A very long document puts all its words in one box, which was not timed.

**Not run:** the whole browser suite (only the files named above); a real phone; a real scanned document; a screen reader on the box of words.

**Screenshots:** [docs/design/pdf-to-text](design/pdf-to-text), 18 pictures at desktop, iPhone and Android sizes, taken from the real build.

## Watermark PDF (25 December 2026, branch `claude/more-tools`)

A new tool with a screen of its own and a new function in the PDF engine. The visitor opens a PDF, types the words, chooses place (middle, top, bottom, all over), slant (up, flat, down), size, strength and colour, sees a page with the words on it, and saves. No new dependency and no new door.

**How the words get on the page** ([index.ts](../packages/pdf-engine/src/index.ts), `watermark`). MuPDF first makes the words as a text note, which gives them the right letters and, on a page stored turned, the right way up. That drawing is then put into the page's own contents once for each copy, turned about the middle of its letters, under a setting that makes it see-through, and the note is deleted. So the words are **real text that is part of the page**: they can be selected and searched, and are not a note a reader can drag away. What was on the page is wrapped and left as it was; nothing is removed. Where the copies go and how large they are is worked out by plain sums in [watermark-place.ts](../packages/pdf-engine/src/watermark-place.ts). The saved file is opened again: it must have the same pages and the words must be readable on every page, or no file is made.

- **Words the engine has no letters for** (anything but Latin writing) go on as a sharp picture of the words drawn by the browser, placed and turned the same way. The result screen says so.
- **The page on screen is the engine's own drawing** of the page with the watermark (`watermarkPreview`, on a copy that is thrown away), not an imitation in the browser. What is shown is what is saved.
- **Every page gets the watermark.** There is no choice of pages; the page text tells how to mark part of a document with Split PDF and Merge PDF.
- **It marks, it does not lock.** The page says in a question that someone with PDF editing software can remove a watermark, and points to Protect PDF for a password. A locked PDF opened here with its password is saved without the lock, as Edit PDF does.

**A fault the tests caught before it was ever saved.** On a page stored turned, MuPDF writes a text note upright but puts a picture stamp on as the page is stored. The first version would have put a picture of words on sideways on such pages. A unit test with a picture whose left half is dark and right half light showed it; the engine now lays the picture out as the page is stored and turns it upright.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 329 of 329 passed. 18 are new: 11 in [watermark.test.ts](../packages/pdf-engine/src/watermark.test.ts), 6 in [watermark-place.test.ts](../packages/pdf-engine/src/watermark-place.test.ts), 1 in [keep.test.ts](../packages/pdf-engine/src/keep.test.ts) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [watermark-pdf.spec.ts](../tests/e2e/watermark-pdf.spec.ts), [edit-pdf.spec.ts](../tests/e2e/edit-pdf.spec.ts), [sign-pdf.spec.ts](../tests/e2e/sign-pdf.spec.ts), [protect-pdf.spec.ts](../tests/e2e/protect-pdf.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) and [offline.spec.ts](../tests/e2e/offline.spec.ts) together, on the five targets | 260 passed, 10 skipped on purpose (keyboard tests on the two phones and tap-size tests on the three desktop targets, in the new file and in Sign PDF's). 45 of them are the new file: 9 tests on 5 targets |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) and [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) whose names mention Watermark PDF | 17 passed, 3 skipped on purpose (the phone-only first-screen test on the desktop targets) |
| The phone tests "every PDF tool" in [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts) and "at least 44 px tall" in accessibility.spec.ts, on the two phone targets | 4 of 4 passed |

**What the engine tests do.** Each result is drawn again and searched for the watermark's colour. On pages stored upright, on their side either way, and upside down: flat words in the middle are in the middle (within 2%) and lie flat, the page is the same size and still says what it said, and the words are text on it; "up" rises to the right and "down" falls, at 45 degrees. Top and bottom are near their edge and the same distance from it. "All over" covers the page with as many copies as the report says. Faint is fainter than medium and medium than strong. Every page of four gets a long line of words, fitted to the page, and the file that is open is not changed. The preview is a JPEG of the asked width and changes nothing. No words, and unknown letters without a picture, are refused in plain words. A picture of words lies the right way round on all four kinds of page. The keep test: with a watermark in the middle and all over, notes are still notes, links still links, the form box still holds its text, the bookmarks are the same, every word the pages said is still there, and no note is left behind by the watermark. The sums: every copy lies on the page for five page shapes, four lengths of words, three sizes, three slants and three places; long words are made smaller, never larger; "all over" is even and never more than 60 copies.

**What the browser tests do.** Words typed once are on all three pages of the saved PDF as text beside what the page said, red dots in the middle of each page at 45 degrees, no note left; the page on screen shows them before saving; no request is made. Flat at the top, flat at the bottom and all over are where they should be in the saved file. A suggested word fills the box; the page on screen follows the pager; clearing the words clears it. A long line fits on a page lying on its side. Notes, links, a form box and bookmarks survive. Japanese words go on as a picture, the result says so, and the page's own text is unchanged. Everything can be done with the keyboard. The tool works with the connection off. On phones every control is at least 44 px tall.

**Not run:** the whole browser suite (only the files named above); a real phone; a PDF made by another program with pages that have unusual boxes (a crop box smaller than the page) or a page scaled by a "user unit"; very large documents (the largest test file has 4 pages; the preview makes a fresh copy of the open file each time it is drawn, which was not timed on a file of hundreds of pages); printing the result; other PDF readers than MuPDF (the see-through setting is standard, but only MuPDF drew the results here).

**Screenshots:** [docs/design/watermark-pdf](design/watermark-pdf), 18 pictures at desktop, iPhone and Android sizes, taken from the real build.

## Scan to PDF (25 December 2026, branch `claude/more-tools`)

A new tool on JPG to PDF's screen (the shared PDF screen in its `from-images` mode): photos of paper pages become one PDF, in order, with turn and reorder. What it adds is the choice of a look: **Grey** (chosen at the start), **Black and white**, or **Colour**, which leaves each photo as it is. No new dependency and no new door.

**How the look is made, and what it does not do.** It came cheaply from plain sums on the dots of a picture ([scanlook.ts](../packages/pdf-engine/src/scanlook.ts), 58 lines, our own): the photo's colour is dropped, and its light is spread from its own ink (the level of the darkest 2 in 100 dots) to its own paper (the level 7 in 10 dots stay under), so the paper turns white and the writing dark. Black and white adds a steep step in the middle. The levels are worked out once for the whole photo. So the tool **does not straighten a page photographed at an angle and cannot remove a shadow or even out uneven light**: a darker corner stays darker. The page says both in one plain line and has a question about a dark corner. Straightening was out of scope by the brief.

- The small pages on screen are made with the same sums, so they show the look that will be saved.
- A picture with a look is drawn again by the browser, upright, and stored as a JPG (grey) or a PNG (black and white). In Colour a JPG or PNG goes into the PDF untouched, as in JPG to PDF.
- The shared PDF screen ([workspace.ts](../packages/pdf-engine/src/workspace.ts)) got one option, `scanLook`. Without it nothing changes for the tools that use that screen.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 311 of 311 passed. 6 are new ([scanlook.test.ts](../packages/pdf-engine/src/scanlook.test.ts)) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate, which also compares it with JPG to PDF's page, in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [scan-to-pdf.spec.ts](../tests/e2e/scan-to-pdf.spec.ts), [jpg-to-pdf.spec.ts](../tests/e2e/jpg-to-pdf.spec.ts), [merge-pdf.spec.ts](../tests/e2e/merge-pdf.spec.ts), [organize-pdf.spec.ts](../tests/e2e/organize-pdf.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) and [offline.spec.ts](../tests/e2e/offline.spec.ts) together, on the five targets | 217 passed, 3 skipped on purpose (the tap-size test on the three desktop targets). 40 of them are the new file: 8 tests on 5 targets |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) and [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) whose names mention Scan to PDF or JPG to PDF | 17 passed, 3 skipped on purpose (the phone-only first-screen test on the desktop targets) |
| The phone tests "every PDF tool" in [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts) and "at least 44 px tall" in accessibility.spec.ts, on the two phone targets | 4 of 4 passed |

**The test "photos"** are three drawn pages of 600 by 800 dots (`page-1.png` to `page-3.png`, made by [make-fixtures.mjs](../tests/make-fixtures.mjs)): yellowish-grey paper that is 12% darker at the bottom, 3, 6 or 9 dark blue lines of writing, a red stamp, and a little grain on every dot as a camera's picture has. No real photo of a real page was used.

**What the new tests do.** The unit tests: Colour changes nothing; the paper and ink levels of a page are found; Grey leaves no colour, white paper, black ink and a middle grey for the red stamp; Black and white leaves no grey at all on that page; a picture of one flat colour is not torn apart; three million dots take under two seconds. In the browser, each saved page is drawn by a separate program and its dots are counted. Three photos become one PDF of three pages of the right size, with no coloured dot, more than 6 in 10 dots light, and more dark dots on each later page (3, 6, 9 lines), so the order is the one shown; no request is made. Colour keeps the red and blue; Black and white leaves under 2 in 100 dots between black and white; for one page the grey PDF is smaller than the colour one and the black-and-white one under a third of the grey one. The small page on screen has no colour in Grey and in Black and white and has colour in Colour. Reorder, turn and A4 give the pages asked for. A photo stored on its side gives the same page in Grey as in Colour, and the camera and place it names are in the Colour PDF and not in the Grey one. A text file is left out by name. The tool works with the connection off. On phones every control is at least 44 px tall.

**Not run:** the whole browser suite (only the files named above); a real phone and its camera; a real photo of a real page (creased paper, a shadow, a page at an angle, handwriting in pencil); a 12-megapixel photo (the largest test picture has 0.5 million dots; a look needs about four bytes of memory for each dot while it is worked out).

**Two faults found on the way.**

- A French sentence in Convert Image's page text held " : " in a list line, which the page-text format reads as a name and a value: that line showed as "[object Object]" on the French page from commit `5952254` until this one. It is reworded here.
- **The same fault is on Compress PDF's page in all six languages, from before this work**: its "good to know" line that begins "The copy is opened again and checked" contains "the original: outside pictures", and shows as "[object Object]". Not fixed here, because it is outside this task; it is one reworded line in each of six files.

**Screenshots:** [docs/design/scan-to-pdf](design/scan-to-pdf), 18 pictures at desktop, iPhone and Android sizes, taken from the real build.

## Convert Image (25 December 2026, branch `claude/more-tools`)

A new tool on the shared picture screen in its `convert` mode, the mode made for HEIC to JPG. It takes JPG, PNG, WebP and HEIC pictures and saves each as JPG, PNG or WebP at its full size, one picture or many as a ZIP. The browser opens and writes the pictures; a HEIC photo is opened by the worker HEIC to JPG uses. No new dependency and no new door.

**What changed outside the tool's own folder.**

- **The shared picture screen** ([imagetool.ts](../packages/tool-sdk/src/imagetool.ts)) takes the list of kinds to offer and the name of the ZIP. Where the browser cannot write WebP and hands back a PNG, the screen now says so in one line; the file was already named for what it is. With PNG chosen, the words at the ends of the quality slider are now hidden with the slider (they stayed on screen in HEIC to JPG too).
- **The HEIC worker moved into its package** ([api.ts](../packages/heic-decoder/src/api.ts)), with its eight sentences and their translations, so that both tools use one worker and one set of words. HEIC to JPG's `core.ts` now points there; its unit tests are unchanged and pass.
- **In Convert Image the HEIC opener is fetched when the first HEIC photo is added**, not when the tool opens, so a visitor converting a PNG never downloads 1.4 MB for nothing. A visitor needs a connection for their first HEIC photo; after that it works with the connection off.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 305 of 305 passed. None is new: the tool has no logic of its own to test outside the browser |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate, which also compares it with HEIC to JPG's and Compress Image's pages, in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing, nothing stale in the tools |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [convert-image.spec.ts](../tests/e2e/convert-image.spec.ts), [heic-to-jpg.spec.ts](../tests/e2e/heic-to-jpg.spec.ts), [image-tools.spec.ts](../tests/e2e/image-tools.spec.ts), [size-first.spec.ts](../tests/e2e/size-first.spec.ts), [resize-templates.spec.ts](../tests/e2e/resize-templates.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) and [offline.spec.ts](../tests/e2e/offline.spec.ts) together, on the five targets | 306 passed, 4 skipped on purpose (the tap-size test on the three desktop targets; the second half of the WebP test in Firefox, see below). 50 of them are the new file: 10 tests on 5 targets |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) and [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) whose names mention Convert Image or HEIC | 24 passed, 6 skipped on purpose (phone-only first-screen tests on the desktop targets). Run before the one-line style change described above |
| "at least 44 px tall" in accessibility.spec.ts, on the two phone targets | 2 of 2 passed. Run before the same style change |

**What the new browser tests do.** A JPG is saved as a PNG of the same width and height, read back by a separate program; no request is made, and the HEIC opener is not fetched. A PNG whose left half is see-through becomes a JPG with that half white, and a PNG with that half still see-through and the other half's colour exact. WebP: where the browser writes it, the file starts as a WebP file does, and given back to the tool it opens at the same size with the see-through half still see-through; where the browser cannot write it, the screen says so and a PNG is saved. A WebP opens. A HEIC photo stored on its side comes out upright, and the opener is fetched only then. The slider gives a larger JPG at one end and a smaller one at the other, at the same size in dots. A JPG, a PNG and a HEIC are saved together as `converted-pictures.zip`, each under its name with the new ending. A photo that names a camera and a place gives a JPG and a PNG that hold neither. A text file is turned away by name; a JPG with a HEIC name is converted all the same. With the connection off, JPG and HEIC are still converted once one HEIC photo was opened. On phones every control is at least 44 px tall.

**Limits.**

- In Firefox the test tool cannot hand a file from the disk to the sealed frame, so giving the saved WebP back to the tool is tested in the four other targets only.
- Which of the test browsers write WebP was not recorded per browser: the test takes whichever path the browser offers. Safari on a real device was not tried.
- A saved WebP is not read by a separate program (the PDF engine used for that does not read WebP); it is read back by the browser.
- Colour: a picture in a wide colour range is written by the browser as the browser sees fit. Not measured.
- The largest test picture has 1 million dots. A picture above 16 million dots is saved at 16 million, by the same rule as the other picture tools; that path was not run here.

**Not run:** the whole browser suite (only the files named above); a real phone; AVIF, GIF, BMP or TIFF (the tool does not take them).

**Screenshots:** [docs/design/convert-image](design/convert-image), 12 pictures at desktop, iPhone and Android sizes, taken from the real build.

## Sign PDF (25 December 2026, branch `claude/more-tools`)

A new tool with a screen of its own, built on Edit PDF's page view and box layer and on the engine function Edit PDF uses (`addToPages`). The visitor opens a PDF, makes a signature (drawn with a finger or a mouse, typed, or a photo of it), taps the page where it belongs, and saves. Nothing in the engine or in the box layer changed. No new dependency and no new door.

**Decisions.**

- **A picture of a signature, and said so.** The page and the result screen say that the signature is a picture on the page, as if a printed copy had been signed and scanned. The words "digital signature", "certified" and "legally binding" are not used as claims; one question says plainly that this is not a certificate-based signature.
- **A photo is placed as it is, with its paper.** Edit PDF does not remove a white background, so neither does this tool; the page tells the visitor to use clean white paper. A drawn or typed signature has no background at all.
- **A typed signature uses lettering the device already has** (a sealed frame loads no fonts). It can look different on another device, and the page says so; the preview is the very picture that is placed.
- **The signature always keeps its shape.** The box layer lets a box be pulled to any shape; after every change the tool brings it back to the signature's own ([place.ts](../tools/sign-pdf/place.ts)).
- **"Put on every page"** copies the page's signatures to all other pages at the same spot, kept as parts of the page so that pages of another size get the signature in its own shape.
- **The signature is kept for the next PDF of the same visit, in memory only.** Nothing is written to storage.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 305 of 305 passed. 5 are new ([place.test.ts](../tools/sign-pdf/place.test.ts)) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate, which also compares it with Edit PDF's page, in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [sign-pdf.spec.ts](../tests/e2e/sign-pdf.spec.ts), [edit-pdf.spec.ts](../tests/e2e/edit-pdf.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) and [offline.spec.ts](../tests/e2e/offline.spec.ts) together, on the five targets | 200 passed, 5 skipped on purpose (the keyboard test on the two phones, the tap-size test on the three desktop targets). 60 of them are the new file: 12 tests on 5 targets |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) and [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) whose names mention Sign PDF | 27 passed, 3 skipped on purpose (the phone-only first-screen test on the desktop targets) |
| The phone tests "every PDF tool" in [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts) and "at least 44 px tall" in accessibility.spec.ts, on the two phone targets | 4 of 4 passed |

**What the new browser tests do.** The saved PDF is drawn by a separate program and searched for colour ([inspect.mjs](../tests/inspect.mjs), new mode `colour`): the test PDFs are black on white, so a blue signature is found by its colour. A signature drawn in blue and tapped onto the page at its middle is in the saved file with its middle within 2% of that point, a little over a quarter of the page wide, in the shape that was drawn; the other pages have no colour and no picture; the text of every page is unchanged; no request was made, and local storage, session storage and cookies are as before. A typed name shows in the preview and is in the saved file where it was put. A square coloured picture chosen as the "photo" is placed square, 0.28 of the page wide; a text file is refused by name. "Put on every page" on a three-page file, with the signature then removed from page two, gives pictures on pages one and three at the same spot, though page three was never looked at. On a page lying on its side the signature has the same shape. Pulling the box taller or narrower from the keyboard leaves its shape within 5%; arrow keys move it; Delete removes it. Notes, links, a form box and bookmarks survive. The signature is offered again for the next PDF. A locked PDF is opened with its password first. Everything can be done with the keyboard by typing the signature. The tool works with the connection off. On phones every control is at least 44 px tall, with a long typed name too.

**Not run:** the whole browser suite (only the files named above); a real phone and a real finger (the lines are drawn by pointer events made in the page); a pen or a stylus; how the typed signature looks on devices other than this PC's three browsers; a real photo of a signature on paper; a screen reader. Drawing cannot be done from the keyboard: typing is the keyboard way, and the test covers that.

**Screenshots:** [docs/design/sign-pdf](design/sign-pdf), 18 pictures at desktop, iPhone and Android sizes, taken from the real build.

## Unlock PDF (25 December 2026, branch `claude/more-tools`)

One job that Protect PDF could already do, given a page and a screen of its own because people look for it by name. The visitor chooses a locked PDF and types its password once; the copy without a password is made at once, with no second button. A PDF that opens without a password is left alone and the tool says so. The engine function is the one Protect PDF uses (`unprotect`); nothing in the engine changed. No new dependency and no new door.

**Two decisions.**

- **It needs the password, and says so.** The page states in one sentence that it removes a lock the visitor can already open and does not guess passwords or break into files.
- **A PDF that opens freely but forbids printing or copying is not changed.** Such a file has rules for the reader and no password to type, so "remove the password you know" does not describe it. The tool tells the visitor there is nothing to remove, and the page has a question about it.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 300 of 300 passed. 1 is new, in [keep.test.ts](../packages/pdf-engine/src/keep.test.ts) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate, which also compares it with Protect PDF's page, in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [unlock-pdf.spec.ts](../tests/e2e/unlock-pdf.spec.ts), [protect-pdf.spec.ts](../tests/e2e/protect-pdf.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) and [offline.spec.ts](../tests/e2e/offline.spec.ts) together, on the five targets | 182 passed, 3 skipped on purpose (the tap-size test on the three desktop targets). 45 of them are the new file: 9 tests on 5 targets |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) and [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) whose names mention Unlock | 22 passed, 3 skipped on purpose (the phone-only first-screen test on the desktop targets) |
| The phone tests "every PDF tool" in [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts) and "at least 44 px tall" in accessibility.spec.ts, on the two phone targets | 4 of 4 passed |

**What the new tests do.** The unit test locks a PDF that has notes, links, a filled form box and bookmarks, removes the password, and compares what a reader finds in the result with the original: the same, and no lock left in the file. (The older test with that name compared the page text only.) In the browser: the right password gives a copy named `…-unlocked.pdf` that a separate program opens without a password, with the same text; the page made no request. Four wrong passwords in a row, among them the right one in capitals and with a space after it, are each refused in plain words and no file is offered; the right one then works. Enter sends the password. A locked PDF with notes, links, a form box and bookmarks keeps them. A PDF with no password gets the calm message and no Download button. A picture named as a PDF and an empty file are turned away by name. The tool works with the connection off. On phones every control is at least 44 px tall.

**Not run:** the whole browser suite (only the files named above); a real phone; a PDF locked by a bank or by another program than MuPDF (the test files are locked by our own engine, AES-256); older kinds of lock (RC4, AES-128); a PDF that only forbids printing.

**Screenshots:** [docs/design/unlock-pdf](design/unlock-pdf), 15 pictures at desktop, iPhone and Android sizes, taken from the real build.

## Password Generator (25 December 2026, branch `claude/password-generator`)

A new tool, and the first that takes no file: it makes a password or a passphrase of random words, and says how strong a password is and why ([passwords](ARCHITECTURE.md#passwords)). Everything happens in the sealed frame. No new door was added: Copy uses the existing `copy` door, and a password typed into the checker goes into no message at all.

**Three decisions.**

- **Our own strength estimate, not a library.** zxcvbn 4.4.2 and its successor @zxcvbn-ts are MIT-licensed and good, but bring about 8.5 MB of word lists unpacked for a tool whose whole frame is 123 KB. Ours is one file of 229 lines that can be read in one sitting ([strength.ts](../tools/password-generator/strength.ts)).
- **The EFF Long Wordlist** (7,776 words) for passphrases, shipped unchanged as a data file of 106 KB beside the tool. The EFF's copyright page gives its material under CC BY 4.0 International (read on 25 December 2026; older notes say CC BY 3.0 US, which asks the same of us: name the source). It is in the inventory and the notices.
- **Family: Data.** No new family was added. Whether the site wants a "Security" family is the owner's decision.

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 299 of 299 passed. 25 are new ([core.test.ts](../tools/password-generator/core.test.ts)) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing. The 10 stale strings in the site's own words are as before |
| `node packages/tool-sdk/src/notices.mjs --check` | the notices match the inventory |
| [password-generator.spec.ts](../tests/e2e/password-generator.spec.ts) on the five targets | 50 passed, 5 skipped on purpose (the keyboard test on the two phones, the tap-size test on the three desktop targets) |
| [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) on the five targets | 75 of 75 passed |
| [offline.spec.ts](../tests/e2e/offline.spec.ts) on the five targets | 45 of 45 passed, after the change to the test described below |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts), [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) and [site.spec.ts](../tests/e2e/site.spec.ts) whose names mention a password | 32 passed, 3 skipped on purpose (the phone-only first-screen test on the desktop targets) |

**What the unit tests do.** The random choice is fed chosen numbers and shown to throw away the ones that would favour some characters, and over many draws every character comes up about equally often. No source file of the tool contains `Math.random`. At every length from 8 to 64 the password has exactly that length. For all fifteen ways of choosing the four kinds of character, every chosen kind is present and no other kind is. With look-alikes left out, none of `0 O o 1 l I |` ever appears. The word list must hold exactly 7,776 different words or it is refused. Well-known passwords, and the same ones with a capital, a digit or letters swapped for numbers, are rated very weak; each reason (too short, common, keyboard run, counting run, date, repeat, dictionary word) is named when it applies.

**What the browser tests do.** A password is there on arrival and no request is made. Each switch does what it says. Copy puts the password on the clipboard (read back in Chromium; in the other browsers the test checks the page was asked and said "Copied"). A passphrase has the number of words asked for, all from the list, joined as asked. The checker rates `password`, `qwertyuiop`, `aaaaaaaaaaaa`, `14/02/1987` and others, each with its reason, and rates longer random passwords higher. **While a password is typed into the checker:** the page makes no request, the frame sends the page nothing but its size, button and busy messages, none of which holds the typed text, and local storage, session storage, cookies and the browser's databases are the same before and after. The box asks the browser not to fill, save, correct or capitalise it. The tool works with the connection off. Everything can be done with the keyboard alone. The automatic accessibility checks find nothing, and on phones every control is at least 44 px tall.

**One fault the tests found in a test.** Five tests in offline.spec.ts counted every file in `/_engine/` as "the PDF engine" and failed, because the word list now sits in that folder. The offline worker was right: it keeps the small word list with the other small files and still downloads the large engine once. The test now counts the `.wasm` file only.

**Limits, recorded here and not on the page.**

- **The strength estimate is an estimate.** It knows 410 common passwords and the 7,776 list words. It knows no names, no words of other languages and no list of leaked passwords, so it is generous to a password built on them: `MyDogRex2019` is rated Fair and `Tr0ub4dor&3` Strong. The "time to guess" assumes ten billion guesses a second, and the page says so.
- A password made here and then pasted into the checker is now and then rated one step lower than the maker showed, when chance put a pattern such as `5678` in it. In the unit test at least 180 of 200 twelve-character passwords must be rated Strong, and none below Fair.
- **Password managers.** The box carries the attributes that ask the common managers to leave it alone. No real password manager was installed to see whether it obeys.
- **The clipboard** was read back in Chromium only. What other apps on a device do with the clipboard is outside the tool.
- Passphrase words are English only; the page says so in every language.

**Not run:** the whole browser suite (only the files named above); a real phone; the other languages beyond the build and its index gate; a screen reader.

**Screenshots:** [docs/design/password-generator](design/password-generator), 15 pictures at desktop, iPhone and Android sizes, taken from the real build.

## HEIC to JPG (25 December 2026, branch `claude/heic-to-jpg-78292d`)

A new tool: HEIC and HEIF photos in, JPG or PNG out, one photo or several as a ZIP. The photo is opened by libheif (WebAssembly) in the tool's worker; the browser writes the result ([opening HEIC photos](ARCHITECTURE.md#opening-heic-photos)). The licence check and the patent question are in [LICENSING.md](LICENSING.md#heic-and-patents).

**What was run**, on the owner's PC, after the last change to the code:

| Check | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm test` | 274 of 274 passed. 14 are new: 9 open the two small test photos with the real decoder in Node ([core.test.ts](../tools/heic-to-jpg/core.test.ts)), 5 read what kind of file a file is ([heif.test.ts](../packages/heic-decoder/src/heif.test.ts)) |
| `pnpm build:test` and `pnpm build` | exit 0. The page passes the index gate in English and the five other languages |
| `node scripts/i18n-check.mjs --strict` | exit 0, nothing missing. It reports 10 stale strings in the site's own words, which were there before this work |
| [heic-to-jpg.spec.ts](../tests/e2e/heic-to-jpg.spec.ts), [sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) and [offline.spec.ts](../tests/e2e/offline.spec.ts) together, on the five targets | 165 of 165 passed. 45 of them are the new file: 9 tests on each target |
| [image-tools.spec.ts](../tests/e2e/image-tools.spec.ts), [size-first.spec.ts](../tests/e2e/size-first.spec.ts), [resize-templates.spec.ts](../tests/e2e/resize-templates.spec.ts) (the screen HEIC to JPG shares with Resize Image and Compress Image was changed) | 95 of 95 passed |
| The tests in [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts), [first-screen.spec.ts](../tests/e2e/first-screen.spec.ts) and [site.spec.ts](../tests/e2e/site.spec.ts) whose names mention HEIC | 12 passed, 3 skipped on purpose (phone-only tests on the desktop targets) |

**What the new browser tests do.** A HEIC photo of 64 by 48 dots becomes a JPG of 64 by 48, read back with a separate program, its four coloured quarters in place. The page made no request while converting, and the browser reported no error. The HEIC names a camera and a place; the JPG holds neither, and no block of hidden details at all. A photo stored on its side with the note to turn it, as a phone held upright stores one, comes out upright (48 by 64, and a larger one 640 by 852 with the sky at the top). PNG keeps the colours within the decoder's own exactness. The slider gives a larger file at one end and a smaller one at the other, at the same number of dots. Two photos are saved as one ZIP under their own names. A JPG is turned away at the door; a JPG that only has a HEIC name is let in, looked at, and refused in plain words, while the real photo beside it is converted. With the connection switched off after the page loaded, a photo is still converted. Compress Image and Resize Image tell a visitor with a HEIC photo to use this tool.

**The decoder under the page's policy.** The frame's policy allows WebAssembly and no script made from text. The decoder started and ran under it in Chromium, Firefox and WebKit, which is the check that it needs no `eval`.

**The test photos** are five small HEIC files made once by [heic-fixture.py](../tests/heic-fixture.py) from pictures our own scripts draw (four coloured quarters; three drawn landscapes). No real photo was used.

**Not tested:**

- **A photo taken by a real iPhone**, or by any camera. Real photos are stored as a grid of tiles, in ten-bit colour on newer phones, with a depth map, a gain map for bright screens and sometimes several pictures in one file. libheif is written for these, but none was opened here. This is the largest gap, and one real photo from the owner's phone would close most of it.
- **Colour.** iPhone photos use a wider colour range (Display P3). The tool writes the decoder's values without converting them, so vivid colours come out a little calmer. This was reasoned from how the parts work, not measured. The page says so in one line.
- **Large photos.** The largest test photo has 0.6 million dots. A usual iPhone photo has 12 million and takes about 50 MB of memory while open; several at once were not tried, on a computer or a phone. A photo above 16 million dots is saved at 16 million, by the same rule as the other picture tools; that path was not run with a HEIC.
- **Speed.** How long a 12-megapixel photo takes to open in WebAssembly was not timed.
- A real phone, picking HEIC photos from an iPhone's library (an iPhone may hand a website a JPG instead), and Share.
- The whole browser suite. A separate session runs it. In particular the shared tests that open every tool ([screens](../tests/e2e/screens.spec.ts), [tool-edges](../tests/e2e/tool-edges.spec.ts), [languages](../tests/e2e/languages.spec.ts), the touch-size test in accessibility) were not run with the new tool, and [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts) does not list it: it downloads its decoder when it opens, without the ring.
- The tool in the five other languages, beyond the build making their pages. No translation was read by a person who speaks the language.
- A slow or failed download of the decoder, and a first use with no connection (the tool then says the download did not work).
- Damaged files beyond a photo cut short at five places and one with noise in its data, in Node.

## The offline copy: two rare faults found (8 December 2026)

Two faults had come once per full run for two days and never on a repeat. Both were made to happen on purpose, then settled. The details and the evidence are in [offline copy](SECURITY-MODEL.md#the-offline-copy).

| Fault | Cause | Change | Proving test, before → after |
|---|---|---|---|
| The PDF engine downloaded twice on a first visit to a PDF tool (Chromium, Android, and a Firefox engine request in `edit-pdf.spec.ts` and `languages.spec.ts`) | The page awaited a look into the browser's caches before it began to fetch the engine. In Firefox that look took 0.86 s in one trace. When the page finished loading meanwhile, the offline worker was let start and fetched the engine too | The page starts the engine's fetch first (`shell.ts`, the change on the branch `fix/engine-once`) | New test in `offline.spec.ts` (the look always ends after the page has loaded; the engine takes 3 s): **40 of 40 failed** before (2 downloads, 3 in Chromium), **40 of 40 passed** after, on the five targets, 8 runs each |
| Firefox: "A ServiceWorker intercepted the request and encountered an unexpected error" in `pins.spec.ts` | Not a fault of the worker. The test left Split PDF while the copy was still passing it the engine, and Firefox reports that cancelled transfer with this message. A page that cancels its own engine fetch gets it every time, in Firefox only, however the worker answers (four ways were tried) | The Pin test waits for the engine before leaving. A new test checks that a cancelled transfer harms nothing | The Pin test in Firefox: **5 of 40 failed** before, **40 of 40 passed** after, with no such error, on a quiet machine. An earlier 80-run attempt, made while another checkout ran its own browser tests, never showed the error either, but 7 runs failed in other ways during that load: 5 went over the 60 s limit (in one, every step had passed, just slowly), and 2 saw the page fetch its own icons during the check that pinning talks to nobody |

Also changed: the worker now treats a copy the browser cannot read as no copy, and lets the site answer. That was not tested on its own.

What was run after the changes, on all five targets: `offline.spec.ts`, `sealed-frame.spec.ts`, `pins.spec.ts`, `languages.spec.ts` and `ready-ring.spec.ts` together: 266 passed, 13 skipped on purpose (phone-only or mouse-only tests, and the every-tool language test, which runs in Chromium only), **1 failed**: in Firefox, "Merge PDF works in es" showed no file rows within 15 s. That test then passed 20 of 20 runs (each of the five languages 4 times). Its trace was overwritten by the repeat, so its cause is not known. The new test that cancels the engine half way also passed 40 of 40 on the five targets. A first run of the five files had failed it in WebKit, which does not stop such a transfer at all; the test now only notes whether the transfer stopped. `pnpm typecheck` and `pnpm build:test` exited 0

**Not tested:** the whole suite (a separate session runs it after merging). A tool opened in place from the homepage on a first visit, which may still download the engine twice if the worker is making the copy at that moment. A real phone.

## Languages: six languages, every page and every tool (8 December 2026)

Built on the branch `claude/hungry-yalow-2b001e`, with `dev` merged into it, not yet merged back. Decided in [languages](ARCHITECTURE.md#languages). English, Spanish, French, Hindi, Russian and Japanese: every page of the site and all 21 tools, screens and page texts. **No language but English has been read by a person who speaks it.** Every translated page says so in one line, carries `noindex` and is left out of the sitemap.

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm test` | Clean; 253 of 253 |
| `pnpm test` | 209 of 209 passed |
| `node scripts/i18n-check.mjs --strict` | Nothing missing, stale, or with differing `{places}`, in any of the five languages |
| Browser tests, desktop half (Chromium, Firefox, WebKit), whole suite | 686 passed, 74 skipped on purpose, 12 Firefox accessibility scans passed on their second try (the known fault below), **11 failed**. Nine were the tool search in all three engines: a script edit had stripped the backslashes from its letter pattern, so it found nothing. Fixed; the tool search and language tests then passed on all three (46 passed, 2 skipped on purpose). One was `offline.spec.ts` in Chromium, which saw the PDF engine downloaded twice on a first visit; that file then passed 21 of 21 runs. One was `edit-pdf.spec.ts` in Firefox, which saw an engine request during the test; that file then passed 15 of 15 runs. Cause of those two not found then; found on 8 December, see "The offline copy: two rare faults found" |
| Browser tests, phone half (iPhone and Android profiles), whole suite | 507 passed, 16 skipped on purpose, **1 failed**: on the Android profile, `/ru/apps/` was 11 px wider than the screen, because the Russian word "Форматирование" did not fit its app icon. Fixed; the language and accessibility tests then passed on both phone profiles (164 passed, 4 skipped) |
| After the last change (the footer's "Contact" column, translated) | Language, site and tool-search tests on Chromium and Android: 53 passed, 1 skipped |
| Hostile-frame test | Passed on all five targets in the whole-suite runs. No message was added between a frame and the shell |
| `pnpm build` | 175 pages: 30 in English (with the "not found" page) and 29 in each other language. No test tool in it |

The whole suite was **not** run again from start to finish after the three fixes. What was run after them is listed above.

What the language tests check (`tests/e2e/languages.spec.ts`), on all five targets unless said:

- Every page of the site and every tool page exists in each of the five languages, says its language in `<html lang>`, has its own canonical address, `hreflang` links to itself, its English page and `x-default`, `noindex`, and the "translated by a computer" line. The site's pages are also checked not to be wider than the screen. English pages stay indexable and name no translated page. The sitemap has none.
- Merge PDF works in each of the five languages: its heading, its button and its page count are in that language; two PDFs in, one out, its five pages read back; nothing is asked of any server after the page has loaded.
- Every tool opens in every language with its screen in that language (105 tool pages). **Chromium only**, because it takes several minutes.
- The language button offers every language on every page, keeps the visitor on the same page, remembers the choice in this browser only, and sends nothing. A page with no translation (only the test tool now) offers each language's homepage.
- The hint, in Spanish for a Spanish browser and in Japanese for a Japanese one; it moves nobody and stays closed once closed.
- The tool search finds tools by their Japanese and Hindi names, and by the English word, from the Japanese and Hindi pages.
- Pins are shared between languages. A file chosen on the Spanish homepage opens the Spanish tool.
- Offline (`offline.spec.ts`): an English-only visitor keeps the shared and English files and nothing of the other five languages, and none of the on-demand face-finder files; a visitor who opens `/es/` first keeps the shared files and Spanish only, and Merge PDF in Spanish works with the server switched off; English then Spanish keeps both, and the engine is fetched once.
- Accessibility (`accessibility.spec.ts`): `/es/`, `/es/privacy/`, `/fr/tools/`, `/hi/`, `/ru/privacy/`, `/ja/`, `/es/merge-pdf/` with its tool, and an English page with the hint and the language list open.

Screenshots at desktop, iPhone and Android sizes are in `docs/design/screens/*/lang-*.png` (`node scripts/language-screenshots.mjs` after `pnpm build`): the language choice, the hint, the Spanish homepage and Merge PDF, and for French, Hindi, Russian and Japanese the homepage and one tool, plus the Russian icon page.

**Not tested:**

- **Nobody who speaks Spanish, French, Hindi, Russian or Japanese has read the translations.** They were written by Claude. Mistakes in meaning, tone and grammar are expected, most of all in Hindi and Japanese.
- No right-to-left language; none is built.
- Hindi, Russian and Japanese fonts on real phones. The test browsers on this PC drew them with Windows' own fonts; an old Android phone may lack some Devanagari or Japanese letters.
- Each tool doing its whole job in every language. Only Merge PDF was used start to finish in all five; Compress Image and Blur Image were opened in Spanish; the rest were opened and their language checked, in Chromium only.
- Search engines reading the `hreflang` links: nothing is deployed.
- A real phone, as for everything else.
## Image Studio: Find faces and its tile (8 December 2026, branch `claude/image-studio-faces`)

Find faces in Image Studio's Blur & Hide ([finding faces](ARCHITECTURE.md#finding-faces), [the two studios](ARCHITECTURE.md#the-two-studios)), shared with Blur Image through `packages/face-finder/src/ui.ts`; Image Studio's tile filled like PDF Studio's (`standout`). Not merged.

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm test`, `i18n-check` | Clean; 253 of 253; nothing missing or stale in five languages |
| `tests/e2e/studio-faces.spec.ts` (new, 4 tests) | Passed on the five targets. Drawn faces (made-up drawings, no real person): four ovals in the right places, the Oval shape chosen, the saved PNG black at each face and unchanged far from them, only the finder's three files fetched, from this site; the same after a mirror; a picture without faces says so, and a tap then places an oval; on phone sizes the picture stays on the screen; after one use it works again with the server switched off, with nothing downloaded twice |
| `blur-faces`, `sealed-frame` (hostile frame), `offline`, `ready-ring` specs | Passed on the five targets (227 tests in the run with studio-faces, which then had one test changed, below) |
| `image-studio`, `first-screen`, `pins` specs | 137 passed, none failed |
| Accessibility: Image Studio's and Blur Image's scans, 44 px, keyboard | 40 passed |
| Screenshots | `docs/design/faces/`: desktop, iPhone and Android, with ovals, the "none found" answer, and the tool shelf |

**Found on the way:** the first version of one new test turned the picture a quarter before looking. No faces were found: the finder looks for upright faces, and a quarter turn lays them on their side. That is how the finder works, not a fault of the new code; the test now uses a mirror, and [the two studios](ARCHITECTURE.md#the-two-studios) says it.

**Not tested:** photos of real people (the check on consented photos of real people in [finding faces](ARCHITECTURE.md#finding-faces) still stands for both tools), a real phone, pictures over 12 million dots in Image Studio, other languages on the screen.

## Image Studio between a phone and a computer (8 December 2026, branch `claude/image-studio-sizes`)

The in-between layout of [the two studios](ARCHITECTURE.md#the-two-studios) ("Between a phone and a computer"). Not merged.

| Check | Result |
|---|---|
| `pnpm typecheck` | Clean |
| Measured with a script (not kept) | Every tool's panel at 360, 412 (Pixel 7), iPhone 15, 560, 650, 768, 900, 1024, 1280 and 1920 px wide, and 650, 900, 1280 at 600 px tall, in the normal page and full screen: no button in a panel taller than 52 px (before: up to 175 px at 650 and 768). The picture's box is 51 to 67% of the tool from 650 to 1024 px wide (before: 28 to 43%), and the picture reaches its box's edges one way |
| `tests/e2e/image-studio.spec.ts` (15 tests, 2 new) and `first-screen.spec.ts` | 108 passed on the five targets, none failed (the skips are tests for the other kind of screen). New: at 650 and 900 px wide, with each of the seven tools open, no button in the panel is taller than 56 px, the picture's box is at least half of the tool, and the picture fills its box one way. Firefox hung when a running test resized the window, so the width is set when the browser starts |
| Accessibility: Image Studio's scans, touch sizes of at least 44 px, the keyboard test | 30 passed on the five targets |
| Screenshots | `docs/design/sizes/`: before and after at 650 px (normal, full screen, full screen 600 px tall), 900 px, iPhone and 1280 px |

**Not tested:** the installed desktop app itself (its window was imitated by a browser window of the same width); a real phone on its side or a real tablet; the other languages in the narrow column; the rest of the browser suite.

## Image Studio on a phone (8 December 2026, branch `claude/image-studio-phone`)

The phone layout of [the two studios](ARCHITECTURE.md#the-two-studios) ("Phone layout"). Not merged.

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm test` | Clean; 253 of 253 |
| `tests/e2e/image-studio.spec.ts` (13 tests, 2 new) and `first-screen.spec.ts` | 102 passed on the five targets, none failed (the skips are tests for the other kind of screen). New: on iPhone and Android sizes the picture, the panel and the tools are inside the visible screen with each of the seven tools open, and the picture does not move while the Warmth slider is dragged by a finger (events made in the page); on Android a drag by the test tool's pointer moves a slider with the picture still on the screen |
| Accessibility: Image Studio's five scans, touch sizes of at least 44 px, the keyboard test | 30 passed on the five targets |
| `i18n-check` | Nothing missing or stale (two new short names: Crop, Hide) |
| Screenshots | `docs/design/phone/`: every tool at iPhone and Android size, full screen, a phone on its side, Russian and Hindi, and the computer |

**Not tested:** a real phone and a real finger; the on-screen keyboard (the test browsers have none; the layout does not depend on the window's height, so it should not jump); the real height Safari and Chrome leave on a real phone (worked out from the screen, and checked only in the test browsers); the rest of the browser suite.

## Image Studio, first version (8 December 2026, branch `claude/image-studio-ec39e6`)

Plan in [the two studios](ARCHITECTURE.md#the-two-studios). Finished for merging at the owner's "yes, finish it", after merging `dev` (PDF Studio workspace, full screen for tool pages). Not merged.

| Check | Result |
|---|---|
| `pnpm typecheck` | Clean |
| `pnpm test` | 253 of 253 passed, 23 of them in `tools/image-studio/core.test.ts`: turn, flip, crop, straighten, resize and each adjustment against hand-worked dots, the order of steps, undo and redo, a covered part overwritten, the preview scaled like the full picture, the crop frame's corners |
| `tests/e2e/image-studio.spec.ts`, 11 tests | Passed on all five targets: 1:1 crop saved at exactly 800 × 800 with the right dots; leaving Crop keeps the frame; a corner dragged by touch; turn and mirror; Black and white and Warmer; Black out; undo, redo, Start over; two pictures in one ZIP; Compress makes a smaller JPG; a phone photo saved upright with no Exif; full screen (nothing runs off the side, the picture grows on a computer, Exit gives back the usual size). No request and no browser error in the first and the last |
| The picture tools and shared pages: `blur-image`, `blur-faces`, `image-tools`, `resize-templates`, `passport-photo`, `remove-photo-location`, `site`, `ready-ring`, `first-screen`, `languages` (with `image-studio`) | Desktop targets: 225 passed, 72 skipped by the files themselves, none failed. Phones: 192 passed, 6 skipped, none failed |
| Accessibility scans of Image Studio's five screens | 25 of 25 passed on all five targets, none retried |
| The two Firefox scans that failed before (Adjust, Resize) | Explained and fixed in the test. Both screens found their control with Playwright's `getByLabel`; in Firefox, after that call inside the sealed frame, the test tool's link to Firefox fails ("WeakMap key null must be an object", in Firefox's remote agent) and the browser shuts down during the scan. The same screens found by id scan clean, 5 runs of 5. The page was never at fault |
| `node scripts/i18n-check.mjs` | Nothing missing or stale in es, fr, hi, ru, ja. Translations written by Claude, not checked by a native speaker |
| `pnpm build` | Clean. Image Studio passes the index gate and is in the sitemap |
| Full screen measured | 1440 × 900: the picture already fills the window. 1920 × 1200: a tall picture grows from 560 to 750 px high in full screen and stays 560 in the normal page |

Screenshots: `docs/design/screens/{desktop,iphone,android}/image-studio-*.png` and `docs/design/full-screen/image-studio-{normal,full}-{desktop,narrow,iphone,android}.png`.

**Not run:** the rest of the browser suite (PDF tools, data tools, `full-screen.spec.ts`, `pins`, `tool-search`), the hostile-frame test (no new message between frame and shell), `offline.spec.ts`. **Not tested:** real photos, a real phone, pictures over 12 million dots, Image Studio offline, the translations read by native speakers.

## Compress PDF shrinks more kinds of PDF (8 December 2026, branch `claude/compress-more-73b15a`)

The owner tried a real 8-page PDF of 2.23 MB: the tool said "No smaller" at every point, and a well-known online PDF service made it 1.62 MB. **Why:** 85% of the file (1.99 MB) is the pages' drawing instructions. It carries no fonts: every letter is drawn as curves (about 179,000 curve commands), and every number is written with six decimals, most of them zeros. Its 193 pictures are only 296 KB, and 187 of them were under the 4,096-byte floor. The old compressor only stored large pictures again, so it had nothing to work on. Diagnosed with a local script that printed structure only; nothing of the document is in the repository or the logs.

What changed (`packages/pdf-engine/src/index.ts`, "making a PDF smaller"; decided in [PDF engine](ARCHITECTURE.md#the-pdf-engine)):

- Every setting writes the drawing instructions out again with MuPDF's own rewriter, which writes numbers without trailing zeros, and packs them again at the strongest Flate setting.
- Pictures are sized by how large they are printed: 300, 220, 160 and 120 dots per inch at the four steps, by the largest use of a picture drawn more than once, and still at most 2400 to 1100 dots across.
- Each picture is stored as JPEG or without loss (Flate with PNG predictors), whichever is smaller. Tiny pictures usually come out smaller without loss.
- A picture with a soft mask is shrunk with its mask by the same factor. Stencil masks, colour-key masks and shared masks are left alone, with their pictures.
- Embedded fonts are cut down to the letters used (MuPDF's `subsetFonts`), except in a file with a form.
- The check after saving now also draws every page of both files and compares them. Outside pictures, no more than 1 dot in 100,000 (at least 2) may move by more than 24 of 255; inside pictures, colours may change by 16 on average at most. A copy that fails is made again without the rewrite and without cutting fonts, and if that fails too, no file is made.
- When even the strongest setting saves less than 2%, the screen puts the slider away and says why, from what the file's bytes are spent on.

One real document (not in the repository), sizes only, on the development PC (Node 24, the same MuPDF build the site uses):

| Slider | Size | Saved | Time, fresh file | Time, file already open | Check |
|---|---|---|---|---|---|
| Before | 2,340,870 bytes | | | | |
| 0 | 1,803,795 | 22.9% | 3.3 s | 2.8 s | Passed |
| 25 | 1,629,194 | 30.4% | 3.7 s | 3.1 s | Passed |
| 50 | 1,583,403 | 32.4% | 3.8 s | 3.7 s (first run, includes the study of the file) | Passed |
| 75 | 1,558,740 | 33.4% | 3.6 s | 3.1 s | Passed |
| 100 | 1,545,357 | 34.0% | 3.6 s | 3.1 s | Passed |

That service's 1.62 MB (about 1,620,000 bytes) is beaten from slider 25 on. What is left: about 1.5 MB is still the drawing of the letters as curves, already written compactly; only fewer decimals would shrink it further, which changes the shapes, so it was not done.

The made-up files (built by `packages/pdf-engine/src/fixtures.ts`), bytes after at each slider point:

| File | Before | 0 | 25 | 50 | 75 | 100 |
|---|---|---|---|---|---|---|
| Letters drawn as curves, 3 pages | 243,910 | 216,860 | 216,860 | 216,860 | 216,860 | 216,860 |
| A 2400-dot photo drawn 2 inches wide | 142,946 | 142,898 | 14,078 | 8,581 | 6,361 | 5,299 |
| The same, drawn twice (2 and 4 inches) | 142,961 | 142,912 | 32,857 | 14,661 | 9,350 | 7,087 |
| A photo with see-through parts | 593,959 | 593,834 | 75,304 | 47,178 | 31,783 | 23,089 |
| 200 tiny pictures | 171,060 | 165,752 | 73,067 | 63,108 | 57,385 | 54,294 |
| A fully embedded font | 45,941 | 44,097 | 10,694 | 10,694 | 10,694 | 10,694 |
| The same, with a form (font kept whole) | 46,058 | 44,157 | 44,157 | 44,157 | 44,157 | 44,157 |
| A black-and-white scan and a colour-key picture (left alone) | 480,958 | 200,343 | 200,343 | 200,343 | 200,343 | 200,343 |
| 40 pages of text | 13,949 | 6,070 | 6,070 | 6,070 | 6,070 | 6,070 |
| Notes, links, a form field and bookmarks | 2,612 | 1,570 | 1,570 | 1,570 | 1,570 | 1,570 |
| One 3000 × 2000 picture filling its page | 14,944,375 | 14,944,323 | 1,829,827 | 415,015 | 119,708 | 41,234 |

Every one passed the check. The black-and-white file shrinks at 0 only because its test data was written as hexadecimal text, which any save packs.

| Check | Result |
|---|---|
| `pnpm typecheck` | Clean |
| `pnpm test` | 221 of 221 passed, `keep.test.ts` included. 12 tests are new in `compress.test.ts` |
| `tests/e2e/compress-pdf.spec.ts` and `tests/e2e/pdf-studio.spec.ts`, with a fresh test build | 65 passed on all five targets, including a new test: a file no setting can shrink puts the slider away, says why, and offers no download |
| `node scripts/i18n-check.mjs` | Nothing missing or stale in any language. The new sentences and the page text were translated by Claude and not read by a speaker |

**Not run:** the rest of the browser suite (a lighter session runs it after merging), the hostile-frame test (no message between frame and shell was added), screenshots of the new message, and `pnpm build` of the real site. **Not tested:** real scans, real photo-heavy files, files with real forms or real embedded fonts, any real file but the owner's one, time on a phone, and how other PDF readers show the rewritten files (the check draws pages with MuPDF only).

## Find faces in Blur Image (7 December 2026, branch `claude/blur-all-faces-357143`)

See [finding faces](ARCHITECTURE.md#finding-faces). Not merged at the time. **Not finished for the public**: the check on consented photos of real people has not been done.

| Check | Result |
|---|---|
| `pnpm typecheck` | Clean |
| `pnpm test` | 199 of 199 passed, 22 of them new: 21 for the face arithmetic (`packages/face-finder/src/yunet.test.ts`) and 1 for the offline worker's second list |
| `tests/e2e/blur-faces.spec.ts`, 7 tests | Passed on all five targets. Four drawn faces get four ovals in the right places and the saved PNG is black at each face and untouched elsewhere; six small faces in a 4,000 × 3,000 photo are found; a picture without faces says so and a tap then places an oval; pressing twice covers nothing twice; only the three finder files are fetched, all from this site; after one use it works with the server switched off; a new version keeps the finder without fetching it again; a damaged finder file is refused and not kept |
| Whole browser suite, desktop half (Chromium, Firefox, WebKit) | 590 passed, 69 skipped on purpose, 12 Firefox accessibility scans passed on their second try (the known fault below), **4 failed**. Three were the same fault in `offline.spec.ts`, a test reading `sw.js`: the build wrote the Blur Image page's size, exactly 27,000 bytes, as `27e3`, which the test's pattern did not read. The pattern was fixed and the test then passed on all three engines. The fourth: `pins.spec.ts` in Firefox saw one console error, "A ServiceWorker intercepted the request and encountered an unexpected error", for an empty address. It did not happen again in 4 more runs of that file, and it comes from the part of the offline worker that answers for files kept in advance, which this work did not change. Cause not found then; found on 8 December, see "The offline copy: two rare faults found" |
| Whole browser suite, phone half (iPhone and Android sizes) | 436 passed, 14 skipped on purpose, 0 failed |
| Hostile-frame test | Passed on all five targets, now also asking through the new door for files that are not its own |
| `pnpm build` | Clean. The normal build has no test tool in it |

Made-up test pictures only: cartoon heads drawn by `tests/faces-fixture.mjs`. **Not tested:** real photos of real people, and so how often faces are missed across skin tones, ages, glasses, head coverings, lighting or crowds; a real phone (speed, memory, iPhone Safari holding the runtime and a large photo); a real host and its compression; photos over 12 million dots. Time on this PC and the download size are in [finding faces](ARCHITECTURE.md#finding-faces).

## What was run

| Check | Command | Result |
|---|---|---|
| Type check of the browser code | `pnpm typecheck` | Clean. It found one fault first (see below) |
| Unit tests | `pnpm test` | 177 of 177 passed |
| Browser tests, five targets | `pnpm e2e` | 1,090 runs: **1,007 passed, 83 skipped on purpose, 2 of the passes came on a second try (both Firefox accessibility scans), 0 failed**. Run in two halves, desktop targets and phone targets, because the whole suite no longer fits the ten minutes one run is given here |
| The real site builds | `pnpm build` | 30 pages. All twenty-one tool pages pass the index gate. The gate first refused the three newest for descriptions that were too long, and they were shortened |
| The real site has no test tool in it | part of `pnpm e2e`, and checked by hand on the final build | Confirmed |

The browser tests are about 180 tests, each run on five targets: desktop Chromium, desktop Firefox, desktop WebKit, the "iPhone 15" profile (WebKit, 393 px wide, touch) and the "Pixel 7" profile (Chromium, 412 px wide, touch).

These numbers are from the full run of 8 December 2026, made after Passport Photo, the sizes list of Resize Image, the ovals of Blur Image and the compact top of tool pages were merged. Nothing was changed in the code after it. Before this run, one Resize Image test failed about four times in ten on the iPhone target with a WebKit "ResizeObserver loop" error. The frame now reports its height without a ResizeObserver, and the same tests then passed 60 times out of 60. The real build and the new tools' screenshots were made afterwards. The other screenshots are from 7 December. The hand check of page widths below was not repeated for the ten new pages.

After that run, Find faces in Blur Image and two Passport Photo changes (one 4 × 6 inch print sheet with cut lines, and a starting country) were merged. A second full run on that code gave: unit tests 203 of 203; desktop targets 605 passed and 1 more on a second try; phone targets 434 passed and 2 failed. Both failures were one fault: Passport Photo's file button was below a phone's first screen. The file box was moved above the country list. Then only four test files were run again on all five targets (first screen, Passport Photo, accessibility, Find faces): 401 passed, 1 more on a second try, 68 skipped on purpose, 0 failed. The whole suite was not run a third time. The table above still shows the earlier run.

One check was run once by hand and is not part of the suite: all 15 pages were opened at 320, 360, 768, 834, 1024 and 1920 px wide in Chromium and WebKit, with the tools empty, and none was wider than the screen.

**The 20 skipped runs** are tests that do not apply to a target: mouse and keyboard tests on the two phone profiles (14), the touch-target test on the three desktop targets (3), and three mouse-drag tests in Firefox (see "Limits of the test tool").

In the run of 7 December one accessibility scan in Firefox passed only when run again. See "Limits of the test tool". On 8 December this happened more often: between 2 and 9 of the Firefox scans in each full run, and always only those, each on a different page from run to run, and each passed on its second try. The development server was running on the same PC during these runs, which may be why.

## What each tool was made to do

Every result was saved through the browser's own download, then opened by a separate program that reads the file back (`tests/inspect.mjs`).

| Tool | Tested in the browser |
|---|---|
| Merge PDF | Two files joined in a changed order and named. The same with the connection switched off. A locked file: wrong password refused, right password accepted, result has no password. A picture renamed to .pdf, an empty file and a cut-short file each explained. Sort by name, remove a file, go back, start again. Mouse drag to reorder (not Firefox) |
| Organize PDF | Move a page with Move and a slot, turn one, remove one, save: order and turn confirmed. Pages from two files mixed, a blank page added. Cancel a move, also with Escape. Mouse drag (not Firefox) |
| Add Pages to PDF | A second PDF inserted before page 2 and a blank page at the end: all six pages in the right place. A blank page takes the size of the page before it. An added page can be removed again |
| Delete PDF Pages | Pages marked by tap and by typed ranges, the rest kept in order. Refuses to remove every page. Explains a page number that does not exist. Notes, links and bookmarks kept on the pages that stay. Shift and click marks a run of pages |
| Split PDF | Chosen pages into one PDF. Every page as its own file, as a ZIP and one at a time. A 12-page file split every 5 pages into 5, 5 and 2 |
| Rotate PDF | One page, then all pages, turns confirmed in the saved file. Undo. A file with notes, links, a form box and bookmarks kept all of them |
| JPG to PDF | A JPG, a PNG and a photo marked "taken sideways": three pages of the right size and direction. A4 with reorder and a turn. A WebP picture. A text file refused with a reason |
| PDF to JPG | Three pages as JPGs in a ZIP, with the right size in pixels. One chosen page as a small PNG |
| Remove Photo Location | A made-up photo with a place, a time, a phone name and a hidden small copy: each is shown, the saved copy holds none of that text, and it still opens as a picture of the same size. Three photos saved as one ZIP, and a photo with nothing hidden comes back byte for byte. A PNG is refused with a reason. **Not tested with a photo from a real phone** |
| Blur Image | A black box on a made-up PNG: in the saved file every dot under the box is pure black and every other dot is unchanged. Pixelate: only squares of one colour are left under the box. A phone photo comes out upright, as a JPG, with none of its hidden details. A box moved, resized and removed with the keyboard, and one drawn with the mouse (not Firefox). A file that is not a picture is explained. **Not tested: drawing with a finger, and very large photos** |
| Compress PDF | A made-up scan: the size and the saving in percent are shown for the chosen point on the slider, pressing harder saves more, an estimate marked "About" is shown while the slider moves and gives way to the exact size, a preview shows the compressed page with the original to compare and pages to step through, and the saved file has exactly the saving shown, with the page the same size. A text PDF shrinks at the first step with its text unchanged. A PDF that cannot shrink says so and offers no download. **Not tested: scans from a real scanner or phone, so real savings will differ** |
| The page buttons | Move, turn and remove are present on every page in Organize, Delete Pages, Split, Rotate, Add Pages and PDF to JPG. A moved and a turned page are saved that way in Delete Pages and Rotate. A turned page comes out as a turned picture in PDF to JPG. The tests found that Rotate and Delete Pages did not switch on their Save button after these buttons were used, and that was fixed |
| PDF Studio | Pages from two files arranged, one turned and one removed, then saved with all three boxes ticked: the result needs its password, opens with it, has the pages in order, carries none of the hidden details and is smaller. With no box ticked the details are kept. Each box alone. The choices survive going back to the pages. Every PDF tool page links to it |
| Edit PDF | Text typed on two pages is in the saved file on those pages, as real text and not as a note. A white box leaves the words under it in the file, as the tool says. A picture chosen once and placed with a tap, and text in Hindi added as a picture of the words. An item added without tapping, then removed, and an empty text not saved. A locked PDF asks for its password. Taps and drags are made inside the page. **Not tested: other PDF readers, a real phone, and how closely the letters on screen match the saved ones** |
| PDF Studio, the size and the Preview | With Compress ticked, the new size and a green saving appear under the slider, and change with the slider and the pages. Preview shows the result page by page without leaving the screen, and closes when something changes |
| Pinned tools | A tool pinned on its page becomes the first screen of the homepage and is still there after a reload. Pinning makes no request to anywhere. Tools chosen in the tick list on the homepage, and the usual six back when none is chosen. The page the installed site opens on shows every tool as an icon with pinned ones first, and is kept out of search engines and the sitemap. **Not tested: installing the site and opening it from a home screen, and whether Safari keeps the pins** |
| Dragging a page with a finger | A page dragged by its move button to an earlier and to a later place, with a copy following the finger and the target marked. The events are made inside the page. **Not tested with a real finger** |
| Redact PDF | An oval takes the words inside it. Boxes drawn on two pages of a made-up PDF: the covered words are gone from the saved file and the rest is kept. A locked file opened with its password, redacted, saved without one. A filled form box under a cover is removed while the notes and links of another page stay. The boxes changed after a first result. A picture file refused. The boxes are drawn by events made inside the page, as a finger would, because the test tool cannot drag in Firefox. **Not tested: a real finger, scanned documents, right-to-left writing** |
| Remove PDF Metadata | A made-up PDF with a title, author, program names, dates and an attached file: all listed, and none in the saved copy. Attached files kept when unticked. A PDF with nothing to remove reported as fine |
| Protect PDF | A locked copy needs its password and opens with it. Mismatched passwords and a comma refused. A known password removed. Notes, links, a form box and bookmarks still there in a locked copy. **Not tested: opening the locked copies in other PDF readers** |
| Crop Image | A corner dragged inward saves exactly that part of a PNG, dot for dot. Each of eight fixed shapes gives its largest frame and keeps its shape while dragged. The keyboard moves and resizes the frame. A phone photo stays an upright JPG without its hidden details, see-through parts stay see-through, and a WebP stays a WebP or becomes a named PNG |
| Resize Image | A 640 by 400 picture set to a longest side of 320 comes out 320 by 200, and a PNG stays a PNG. By percent, a phone photo comes out upright at half size without its hidden details. A picture that needs no resizing is not offered for download. Two results saved as one ZIP. In Firefox the test tool does not clear a number box inside the sealed frame, so the tests empty it first. **Not tested: large photos from real phones** |
| Compress Image | The sizes follow the slider while it moves, and the rows never go blank. A point further right gives a smaller JPG with the same number of dots, and the saving shown equals the saving of the saved file. Two pictures saved as one ZIP, a PNG becoming a JPG. **Not tested: photos from real phones. How a picture looks at each step was judged by eye only** |
| HEIC to JPG | Small HEIC photos made for the tests become JPG files of the same width and height, upright, without the camera name and place the HEIC carried. PNG on request. Two photos as one ZIP. A JPG, and a JPG named as HEIC, refused in plain words. Still works with the connection off once the page has loaded. **Not tested: a photo from a real iPhone, a 12-megapixel photo, colour, speed** |
| Convert Image | JPG, PNG, WebP and HEIC pictures saved as another kind at the same width and height. See-through parts white in a JPG and kept in a PNG and a WebP. Several as one ZIP. The camera and place of a photo not carried over. Works with the connection off. **Not tested: a 12-megapixel photo, Safari on a real device, colour** |
| Password Generator | Passwords of the length and kinds of character asked for, look-alikes left out on request, passphrases of list words. Well-known weak passwords rated very weak with the reason. Nothing requested, sent to the page or stored while a password is typed. Works with the connection off. **Not tested: a real password manager, a real phone** |
| Unlock PDF | A locked PDF, its password typed once, becomes a copy that opens without one, with the same pages, notes, links, form contents and bookmarks. Wrong passwords refused. A PDF without a password left alone. Works with the connection off. **Not tested: a PDF locked by another program, older kinds of lock** |
| Sign PDF | A drawn, a typed and a photographed signature placed with a tap and found in the saved PDF at that spot, in its own shape, on one page or on all. Notes, links, form contents and bookmarks kept. Nothing requested or stored. Works with the connection off. **Not tested: a real finger on a real phone, a real photo of a signature** |
| Scan to PDF | Drawn test pages become one PDF, a page for each in the order shown, turned as asked. In Grey and in Black and white the saved pages hold no colour and the paper is white; Colour keeps the photo as it is. Works with the connection off. **Not tested: a real photo of a real page, a phone's camera, a 12-megapixel photo** |
| Watermark PDF | Words typed once are on every page of the saved PDF where the settings put them, as real text, see-through, on pages stored upright and turned. Notes, links, form contents and bookmarks unchanged. Works with the connection off. **Not tested: another PDF reader, pages with unusual boxes, a document of hundreds of pages** |
| PDF to Text | The words of every page in order, all pages or one at a time, copied and downloaded as shown. A PDF of scanned pages is told to be pictures with no words, and a scanned page among typed ones is named. Works with the connection off. **Not tested: documents with columns or tables, a real scan, right-to-left writing** |
| CSV to JSON | A table becomes JSON with a code with leading zeros and a 20-digit ID kept as text. A file with semicolons opened and saved under its name. JSON becomes a table with a long number copied as written. An unclosed quote and a single value explained |
| JSON Formatter | A 20-digit number kept exact through format and minify. A mistake explained with line and column, and repaired. A file opened and saved under its own name |

Also tested: with an 80-page file the main button follows at the bottom of the screen, and the result is scrolled into view. Only pages near the screen get a preview drawn.

## The promise: files never leave the device

`tests/e2e/sealed-frame.spec.ts`. A test-only tool plays a tool that has turned hostile. A server run by the test, on another address, records anything that arrives. So does the site's own test server.

| On each of the five targets | Attempts | Arrived |
|---|---|---|
| From the tool's page, no click needed | 33 | 0 |
| From the tool's worker, where third-party engines run | 13 | 0 |
| After a real click (pop-ups, forms, sending the page elsewhere, downloads) | 12 | 0 |
| Bare connections opened to the outside server | | 0 |
| Packets by WebRTC or WebTransport | | 0 |

The frame could not read the page around it, cookies, or anything stored for the site. The page was never sent elsewhere, no window opened, nothing downloaded.

The attack is run a second time with the offline copy in place and the page opened through the offline worker, which is how most visits will run. Same result on all five targets: 33 and 13 attempts, nothing arrived. The hostile tool also tries to find the offline worker, to register one of its own in its place, and to list or add to the offline copy. Every one of these is refused in all three engines, and the list of what the copy holds is the same after the attack as before.

Separately, the Merge PDF test switches the connection off after the page has loaded and merges two files. It passes on all five targets. That is the "airplane mode" proof the site offers visitors.

## The offline copy

Added on 7 December 2026 ([offline copy](SECURITY-MODEL.md#the-offline-copy)). After one visit the browser holds a checked copy of the whole site, and the foot of each page says "Ready to use offline". `tests/e2e/offline.spec.ts` gives each test a server of its own, so the test can switch it off.

| Test, on each of the five targets | Result |
|---|---|
| Visit once, wait for the note, **switch the server off**. Open all 15 pages. Merge two PDFs and read the saved result back. Choose a file on the homepage and reach the tool. Open an address without its last slash, and one that does not exist | Passed. Every page still carried its security policy |
| What the browser kept is exactly the worker's list: every file on it, and nothing else | Passed |
| A new build is published while a page is open. The open page goes on unchanged. The next page opened comes from the new build, the old copy is deleted, and the 10 MB engine is not downloaded again | Passed |
| One page is changed after the build, as a host that rewrites pages would do. No copy is kept, not even half of one, the engine is never fetched, and the site works from the server as before | Passed |
| A first visit that lands on a PDF tool asks the server for the engine once | Passed |
| The worker's own file is served so that it is always checked for a newer one, and may fetch from its own site only | Passed |

These are five tests (the first two rows are one). All five were then run four times over on all five targets at once, 100 runs, to look for faults that only show under load. That is how fault 12 below was found. After the fixes: 100 of 100.

An experiment came first, before any of it was built: a bare page and a bare worker in all three engines, to see whether the idea works under a policy as strict as the site's. It does, with one word added to the policy ([security model](SECURITY-MODEL.md)).

Also checked once by hand, not part of the suite: the Edge 158 and Chrome 158 installed on this PC both accept the built site in their own "can this be installed?" check.

**What this does not show.** It shows that the routes tried are closed in these three engines today. It cannot show that no other route exists. DNS look-ups could not be observed. Malware on the device, or a browser extension that reads pages, is outside what any website can prevent.

## Faults the tests found, all fixed

1. **The PDF engine dropped what was not printed on the page.** Highlights, comments, links and the contents of filled-in forms were lost on every operation. A merged, filled-in form came out blank. The engine was rewritten to keep them ([PDF engine](ARCHITECTURE.md#the-pdf-engine)), with eleven tests in `packages/pdf-engine/src/keep.test.ts`.
2. **Removing a form's page could have left that page inside the file.** Putting the form list back after rearranging would have kept a removed page reachable. The list is now pruned first, and a test searches the saved file, compressed parts included, for the removed page's text.
3. **No PDF tool worked in a browser at first.** The engine tried to work out its own address and failed inside the sealed frame. The unit tests had passed, because Node is not a sealed frame. Only the browser tests showed it.
4. **A file chosen on the homepage did not reach the tool in WebKit.** The browser would not keep the file between two pages. The tool's page now replaces the homepage in place, and the file stays in memory.
5. **On the iPhone profile the bottom action bar covered buttons.** The page now keeps scrolled-to items clear of the bars at the screen edges.
6. **In Firefox, "split every N pages" ignored the number typed.** It now reacts to every keystroke.
7. **On the homepage, the list of tools for a chosen file was cut off**, and the file box stayed on screen above it.
8. **The JSON Formatter could show the word "null"** when a mistake was on an empty line. Found by the type check.
9. **Phone layout:** the page grid jumped from two columns to one when Move was pressed. Touch targets were 36 px high and are now at least 44 px.
10. **Accessibility:** see the next section.
11. **The offline copy could not be registered at all.** The site's own security policy refused it, in all three engines. Found by an experiment before anything was built. One word was added to the policy, and a unit test now pins the policy's wording.
12. **A new version of the site sometimes did not take over** in Chromium. It failed about one full run in two and never on its own. A browser lets the old worker stop before the new one takes over. The page was asking the old worker a question at that very moment, which woke it, and Chromium then waited about 30 seconds for it to go quiet. My first explanation, that the previous page still counted as open, was wrong, and the fix built on it was removed. Logging inside the worker showed the real cause. The page now stays silent while a switch is under way. After that the whole Chromium set passed six times in a row.
13. **The PDF engine was downloaded twice** on a first visit that landed on a PDF tool: once by the page and once for the offline copy. That is 3.6 MB wasted on a phone. The page now leaves the engine where the offline worker looks first, and the worker checks it like any other file.

Added on 8 December 2026: **a "ResizeObserver loop" error in WebKit**, once in about three full runs, when a tool changed height. The frame answered a size change inside the same pass. It now reports its height one drawing later (`packages/tool-sdk/src/frame.ts`). It added no message between frame and shell.

Also on 8 December 2026: **one full run never ended.** Every test had reported, but the test tool hung while closing down, with three test browsers left open, and printed no summary. The counts for that run were read from its per-test lines. It has not happened since the suite was split into two halves. The cause was not found.

## Accessibility

Automatic checks with axe-core 4.14 (WCAG 2.1 A and AA rules), on all five targets. At the time of the full run the suite scanned 8 site pages (the homepage once more with the offline note showing), 20 tool pages with the tool empty, and 29 tool screens in use or showing a result. **No problems are reported in the final run.** The suite has since grown to 21 tool pages and 31 screens. What the newer scans found is not recorded here.

What it found on the way, all fixed:

- Green text on its pale green background had a contrast of 4.49 to 1. The rule is 4.5. It is now 5.7.
- The coral, blue and other tool-family colours were used for small text on their own tints at about 3.5 to 1. Each family now has a darker shade for text.
- The hidden file boxes inside tools had no name.
- A code sample on the homepage scrolled sideways on phones and could not be reached by keyboard.
- One button's spoken name did not contain its visible words.

Also tested: a tool can be used with the keyboard alone (mark a page, remove it, download the result). On the two phone profiles, every button and field is at least 44 px high in the tool screens the test measures (19 at the time of the full run, 21 in the suite now).

**Automatic checks are a floor.** They catch perhaps a third of real accessibility problems. No screen reader was used: not VoiceOver, not TalkBack, not NVDA.

## Limits of the test tool

These are limits of Playwright with this setup, not known faults in UseThisKit. Each leaves something less certain than a plain pass, so they are spelled out.

- **Playwright's own Firefox does not start on this PC.** The installed Firefox 161 is used instead. No security setting was changed.
- **In Firefox, the test tool cannot fill a file box inside the sealed frame.** The call never returns. In Firefox the tests put the file into the same box by script and send the same event. A separate test confirms that pressing "Choose PDF files" opens Firefox's real file window from inside the frame. So in Firefox the two halves are tested, but not a person choosing a file from start to finish.
- **In Firefox, the test tool cannot finish a mouse drag.** The drag starts (the browser fires `dragstart`) and then nothing more is delivered. Mouse-drag reordering is confirmed in Chromium and WebKit only. Moving with the buttons is confirmed everywhere.
- **In Firefox, an accessibility scan sometimes loses its tab** ("Target page, context or browser has been closed"). It happened in about 1 scan in 14. Those scans are run again, up to twice. In the final run, 1 of the 27 Firefox scans needed it, and it then completed with no problems reported. It never happened in Chromium or WebKit.
- **In Firefox, one accessibility scan crashes the browser when the test tool runs it.** It is the scan of the homepage once the offline copy has been made. Firefox reports "a content process crashed". It happens every time, with a window and without one, and whether or not the offline worker takes over the open page. It does not happen when the page runs the very same scanner by itself: five runs out of five finished, with no problems reported. So in Firefox that scan is done by the page itself. A crash like this is a fault in Firefox or in the way the test tool drives it. What sets it off was not found, so it cannot be ruled out that something else could set it off for a visitor. Nothing else in the Firefox tests crashed, and those tests use every tool with the offline worker active.
- **WebKit, as run by the test tool, behaves like a private window.** It keeps no stored files between pages. That is how fault 4 was found. Whether an ordinary Safari window behaves the same was not tested, and no longer matters for that feature.

## Not tested

Stated plainly, because a missing test is not a pass.

**Devices and browsers**

- **No real iPhone, no real Android phone, no tablet.** Not one tap on real glass.
- No Safari on a Mac or an iPhone. WebKit on Windows is the same engine, but not the same browser.
- No Edge, no Samsung Internet, no older browser versions.

**Things only a real phone can show**

- **Sharing.** The Share buttons appear only where a device can share files. No test browser can, so the buttons were never shown and never pressed.
- **Saving a file on an iPhone**, and where it ends up.
- **Picking photos from a phone's library**, including iPhone photos in HEIC format.
- **Memory.** How large a PDF a phone can handle before the tab gives up.
- Installing the site, on a phone's home screen or on a computer. The files for it are in place and the offline copy works in the test browsers. Nobody has pressed Install, and an installed copy has never been opened.
- Whether a phone's browser keeps the offline copy. Safari is known to clear what a site has stored after about a week without a visit, unless the site was added to the home screen.

**Files**

- **Every test file is made by a script.** No real scan, no PDF saved from Word or a browser, no bank statement, no signed document, no form made in Acrobat was used.
- **Large files in a browser.** The largest file used in a browser test has 80 pages and is 27 KB. The engine was timed on larger files outside the browser, in Node, on this PC: two 60-page scans of 45 MB each merged in 130 ms, two 1,500-page files merged in 441 ms, and a 1,500-page file was split into 1,500 files in 11 seconds. A phone will be slower, by an amount nobody has measured.
- PDF to JPG at Print size on a long document.

**Other**

- **Speed.** No Lighthouse run, no measurement on a slow phone or a slow connection. The PDF tools download a 10.4 MB engine file (3.6 MB compressed) when their page opens.
- Screen readers.
- **The offline copy on a real host.** Every test used the local test server. A real host compresses files and adds headers of its own, and one that rewrites pages would stop the copy from being made. This has to be checked after the first deploy.
- The offline copy on a slow or broken connection, and what a browser does with it when the device runs short of space.
- Search engines. Nothing is deployed, so nothing about indexing or ranking has been observed.
- An automatic check of dependency licences. `third-party/inventory.json` is kept by hand.
- The original starter (since removed) was not re-tested.

## Numbers

Counts are from the code on 8 December 2026. Sizes were measured on 7 December 2026, when there were nine tools, and have not been measured again.

| | |
|---|---|
| Pages in a normal build | 30: 21 tool pages, 3 family pages and 6 others |
| Site scripts, styles and fonts | 121 KB |
| A PDF tool's sealed frame | 217 KB, screen, worker and styles in one document |
| The JSON Formatter's frame | 96 KB |
| The PDF engine file, shared by all 14 PDF tools | 10.4 MB, 3.6 MB compressed |
| Whole built site | 13 MB |
| The offline copy | 42 files, 12.8 MB, about 4.4 MB compressed. Its worker file is 10 KB |

## How to repeat

```
pnpm install
pnpm check          # type check, unit tests, browser tests. About fifteen minutes. See docs/TESTING.md for running the browser tests in two halves
pnpm build          # the real site, without the test tool
pnpm screenshots    # docs/design/screens, at desktop, iPhone and Android sizes
```

## What the owner can do that the tests could not

1. Open the site on a real iPhone and a real Android phone. Merge two PDFs, save the result, share it.
2. Use a real document: a scan, a filled-in form, a PDF with highlights.
3. Switch on airplane mode after a tool has loaded, and use it.
4. Open the built site, wait for "Ready to use offline" at the foot of the page, switch on airplane mode or stop the server, close the tab, and open the site again.
5. In Chrome or Edge, press the install button in the address bar and open the installed copy.
6. Open the built site in your own Firefox and use a few tools. This is the one browser where the test tool saw a crash.
7. Look at the screenshots in `docs/design/screens/` and say what looks wrong.
