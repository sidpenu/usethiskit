# Licensing, in plain words

Written 8 December 2026 for the public release. It gives the usual reading of the licences, quotes what their texts require, and marks what the owner decides.

## The short version

- **UseThisKit's own code is offered under the GNU Affero General Public License, version 3 or any later version (AGPL-3.0-or-later).** The full text is in [`LICENSE`](../LICENSE). Confirmed by the owner on 8 December 2026.
- **Why AGPL:** the PDF engine, MuPDF, is AGPL-3.0-or-later and is sent to every visitor's browser inside our own scripts. While UseThisKit uses MuPDF, its own code cannot be offered under anything more permissive ([PDF engine](ARCHITECTURE.md#the-pdf-engine)). Every other part we ship (MIT, OFL-1.1, Apache-2.0, LGPL-3.0 and similar) can be combined with the AGPL. One part is data, not code: the word list of the Password Generator, under CC BY 4.0, served as a file of its own.
- **The copyright line** in [`NOTICE`](../NOTICE) is `Copyright (C) 2026 The UseThisKit authors`, the owner's choice of 8 December 2026 (see "Who holds the copyright").
- **Every third-party part, its licence and the notice it asks for** are in [`third-party/inventory.json`](../third-party/inventory.json). [`THIRD-PARTY-NOTICES.txt`](../THIRD-PARTY-NOTICES.txt) is made from it, and the site serves the same text at `/licenses/third-party-notices.txt`. The credits page (`/open-source/`) reads the inventory when the site is built. A unit test (`packages/tool-sdk/src/notices.test.ts`) fails if a shipped package is missing from the inventory, if a version moved, or if the notices file is out of date.
- **The name and the logo are not covered by the AGPL.** See [`TRADEMARKS.md`](../TRADEMARKS.md).

## What the licence means

### For the owner

- You keep the copyright in what you (or people working for you) wrote. The AGPL is permission you give to everyone else; it does not take anything away from you.
- You can still change the licence of **your own** code later, or sell it under other terms, **as long as all the code is yours**. Once other people contribute under the AGPL with only a DCO sign-off, their parts stay theirs, and you can use them only under the AGPL. That is the trade-off behind the DCO-or-CLA question below.
- **A closed version is not possible while MuPDF is inside**, whatever you decide about your own code. Artifex Software sells a commercial MuPDF licence for that case. Its 1.28.6 README names `sales@artifex.com`.
- You must yourself do what the licences of the parts you ship ask: keep their notices, and offer their source. The rest of this page says how the site does that.
- The licence's "no warranty" and "limitation of liability" sections (15 and 16) cover the software as a licence matter. They do not cover what the site **says** to visitors. See "The headline claim and the no-warranty text".

### For visitors

- Visitors do not need to do anything. Using the site is not restricted.
- The AGPL gives them the right to get the source of what runs in their browser, to study it, change it and share it. The "Source code" link at the foot of every page is that offer (see "Offering the source").
- The code comes with no warranty. The credits page says so in each language, next to the link to the licence.

### For people who copy the site

- Anyone may run their own copy, changed or not, for themselves or for others. They must:
  - keep the copyright notices, the licence and `NOTICE` and `THIRD-PARTY-NOTICES.txt` (sections 4 and 5);
  - mark their changes, with a date (section 5(a));
  - license the whole changed work under the AGPL (section 5(c));
  - give everyone who receives a copy the Corresponding Source (section 6). A website sends its scripts to each visitor, so in our reading **anyone who hosts a copy is conveying it** and must offer the source of exactly what they serve;
  - if they change the program and people use it over a network, offer those users the source too (section 13).
- They may **not** use the name "UseThisKit" or the logo for their copy in a way that suggests it is ours (`TRADEMARKS.md`). The AGPL's section 7(e) allows a licensor to decline to grant trademark rights, and the AGPL itself grants none.

### For contributors

- A contribution is accepted under the same licence as the project, AGPL-3.0-or-later ("inbound = outbound"). Contributors keep their copyright.
- How they confirm that they had the right to contribute it is an open decision: a DCO or a CLA. See below.
- Nobody is asked to add a `Co-Authored-By` or "generated with" line to a commit, and the owner's own commits carry none.

## Offering the source

The AGPL asks for the source to be offered to everyone who receives the program. For a website, the usual reading is section 6(d): object code "offered by access from a designated place" (our server) with "equivalent access to the Corresponding Source in the same way through the same place", and, if the source sits on another server, "clear directions next to the object code saying where to find the Corresponding Source".

How the site does it:

| What | Where | State |
|---|---|---|
| A "Source code" link | At the foot of every page, in all six languages (`apps/web/src/layouts/Base.astro`) | Built. It is visible on every page except while a tool page is in its full-screen mode, which the visitor chooses and which hides the footer ([full screen](ARCHITECTURE.md#full-screen)). |
| Where it leads | The repository **at the exact commit the build was made from** (`apps/web/src/lib/source.ts`): Cloudflare Pages gives the commit as `CF_PAGES_COMMIT_SHA`, a local build asks Git | Built. **One setting:** `repoUrl` in `apps/web/src/site.ts`, `https://github.com/sidpenu/usethiskit`. If it is ever `null`, the link leads to the credits page, which then says the source is not yet published |
| The licence, our notice, the third-party notices | `/licenses/agpl-3.0.txt`, `/licenses/notice.txt`, `/licenses/third-party-notices.txt`, linked from the credits page | Built, made at every build by `packages/tool-sdk/src/notices.mjs` |
| "Appropriate Legal Notices" (section 0: a copyright notice, that there is no warranty, and how to view the licence) | The credits page, in each language | Built. The page shows `Copyright (C) 2026 The UseThisKit authors`, read from `NOTICE` when the site is built |
| How to build the site from the source | `README.md`, "Run it" | Written. A build depends on npm packages downloaded by `pnpm install`; `pnpm-lock.yaml` pins each one's exact version and fingerprint |

The commit link is exact only if the build was made from a commit that is in the public repository and the tree was not changed after it. Cloudflare Pages builds `main` of the public repository, so both hold. A local build of a commit that was never pushed links to a commit nobody else can see.

### MuPDF's source

We ship MuPDF unchanged: `mupdf-wasm.wasm` from npm package `mupdf` 1.28.6, which reports MuPDF 1.28.6. Its source is MuPDF's tag `1.28.6` (<https://github.com/ArtifexSoftware/mupdf/tree/1.28.6>, mirror of `cgit.ghostscript.com/mupdf.git`, with its submodules) and the wrapper repository <https://github.com/ArtifexSoftware/mupdf.js>. The credits page and the notices file link both.

**A gap, found in this audit:** the npm package's own `prepack` runs `tools/build.sh`, which is not in the package, and no build script could be found in the public mupdf.js repository on 8 December 2026. The "Corresponding Source" of object code includes "the scripts used to control" its build (section 1). We did not build the WebAssembly ourselves, so we cannot say which build flags Artifex used. Two things are recommended:

1. **Keep our own copy** of the MuPDF 1.28.6 source with its submodules, published next to each release of UseThisKit (for example as a release download). Section 6(d) lets the source sit on Artifex's server only while we make sure it stays available. Our copy removes that dependence.
2. **Ask Artifex** where the build script of mupdf.js 1.28.6 is published, and link it once known.

### libheif's source

We ship libheif unchanged: `libheif.wasm` and its loader from npm package `libheif-js` 1.23.7. Unlike MuPDF's, its whole build recipe is public, and the inventory lists every piece: libheif at tag `v1.23.7` (<https://github.com/strukturag/libheif/tree/v1.23.7>), libde265 1.0.15, libheif's own `build-emscripten.sh`, and the workflow that ran it with Emscripten 3.1.61 (<https://github.com/catdad-experiments/libheif-emscripten>). On 25 December 2026 the fingerprint of the `.wasm` file in the npm package was compared with the one in that project's release `v1.23.7`: they are the same file. We did not build it ourselves. As for MuPDF, keeping our own copy of the two source trees next to each release is recommended, so the offer does not depend on other people's pages.

The LGPL is the GPL with extra permissions, and GPL-3.0 section 13 allows combining GPL-3.0 code with AGPL-3.0 code. So libheif can be shipped inside an AGPL site. The reverse matters too: libheif stays under the LGPL, and our licence does not change that.

## HEIC and patents

**This is a risk the owner should know about, not a licence problem.** A HEIC photo is compressed with HEVC (H.265), a video standard covered by patents held by many companies and licensed through patent pools (Access Advance and Via Licensing Alliance among them). libheif's and libde265's licences are copyright licences. The LGPL-3.0 gives a patent licence only from the people who contributed to the code (through GPL-3.0 section 11), not from those pools. Neither project's read-me says anything about patents.

What that means in practice, as far as we could establish on 25 December 2026, and without legal advice:

- The pools publish their terms for makers of devices and for services that sell video. A free website that decodes single photos on the visitor's own device is not a case their public terms plainly cover, in either direction. We could not confirm that no licence is needed.
- Many free and open-source programs ship the same decoder (libde265 is packaged by the common Linux distributions). That shows what others do. It is not permission.
- Nothing is encoded: the tool only reads HEIC and writes JPG or PNG.

**The owner decides** whether to publish the tool on that footing, to ask a lawyer first, or to hold it back. If it were ever to be withdrawn, removing the tool's folder and `packages/heic-decoder` takes libheif out of the site completely; no other tool uses it.

## What each third-party part asks of us

The full list, with versions and sources, is in the inventory. In short:

| Part | Licence | What it asks | How we do it |
|---|---|---|---|
| MuPDF 1.28.6 (PDF engine, WebAssembly and its JavaScript wrapper) | AGPL-3.0-or-later | Keep notices; offer the Corresponding Source to everyone who receives it; the combined work is AGPL too | Source link, notices file, this page's MuPDF section |
| Inside MuPDF's WebAssembly: FreeType | FTL (or GPL-2.0) | FTL section 2: binary copies must say in their documentation that the software is "based in part of the work of the FreeType Team" (sic) | Notices file and credits page |
| libjpeg (IJG) | IJG | Condition 2: documentation of an executable copy must state that "this software is based in part on the work of the Independent JPEG Group"; the IJG's names may not be used in advertising | Notices file and credits page |
| HarfBuzz, Little CMS, Brotli, OpenJPEG, zlib, Gumbo, cmark-gfm, jbig2dec | Old MIT, MIT, MIT, BSD-2-Clause, Zlib, Apache-2.0, BSD-2-Clause and others, AGPL | Keep notices; Apache-2.0 also asks for its licence text and any NOTICE text | Notices file names each one; **the full licence texts of these are in MuPDF's source, not yet copied into our notices file** (see "Not confirmed") |
| URW base 35 fonts and Charis SIL, inside MuPDF | OFL-1.1 | Keep the copyright notice and the OFL with the fonts | Notices file (the OFL text is in it) |
| ONNX Runtime Web 1.31.1 (Find faces, only when used) | MIT, plus its `ThirdPartyNotices.txt` for what is compiled into its WebAssembly (including MPL-2.0 Eigen) | Keep the notice and permission text | Its LICENSE and ThirdPartyNotices are in our notices file. The build now keeps the `/*! ... MIT */` header in the face finder's script (`legalComments: 'eof'` in `packages/tool-sdk/src/build.mjs`); before this audit the build dropped it |
| YuNet face model (2023mar) | MIT | Keep the notice | In our notices file |
| libheif 1.23.7 with libde265 1.0.15 (HEIC to JPG, only when that tool is opened) | LGPL-3.0-or-later, both | Section 4, for a work that uses the library: say prominently that the library is used and is under the LGPL; give the LGPL and GPL texts; and make it possible to use a changed version of the library in its place | The tool's page and the credits page name both; both licence texts are in our notices file; all of our own source and the build recipe are offered through the "Source code" link, so anyone can rebuild the tool with another libheif. See "libheif's source" and "HEIC and patents" below |
| EFF Long Wordlist (the Password Generator's passphrase words) | CC BY 4.0 | Name the maker, keep a notice of the licence with a link, link to the list, say whether it was changed, and add no restrictions of our own | Named on the tool's page and the credits page; the licence text is in our notices file; the file is served unchanged and apart from our code (`third-party/eff-wordlist/`) |
| Emscripten 3.1.61 run-time library, inside libheif's files | MIT or NCSA | Keep the notice and permission text | In our notices file (`third-party/emscripten/`) |
| Plus Jakarta Sans 5.3.1 | OFL-1.1 | Each copy carries the copyright notice and the OFL, as a file or in the font's metadata; the font may not be sold by itself | In our notices file. The logo's letters are outlines made from this font, which the OFL allows ("documents created using the fonts") |
| Phosphor Icons 2.1.1 | MIT | Keep the notice and permission text | The SVGs are inlined without a comment, so the notice is in our notices file |
| JSONTestSuite (tests only, not shipped) | MIT | Keep the notice with the copy in the repository | `third-party/JSONTestSuite/LICENSE` |

Tools used only to build and test (Astro, esbuild, TypeScript, Playwright, axe-core) are not sent to visitors and ask nothing of the built site.

## DCO or CLA

- **A DCO (Developer Certificate of Origin)** is a short statement, written by the Linux Foundation, that a contributor makes by adding a line such as `Signed-off-by: Name <email>` to each commit (`git commit -s`). It says: I wrote this, or I have the right to submit it under the project's licence. It gives the project no extra rights. It is free, quick and familiar.
- **A CLA (Contributor License Agreement)** is a contract each contributor signs once. It usually gives the project owner a broad licence (or the copyright itself), which lets the owner relicense contributions, for example to sell a closed version. It needs a signing service or a manual record, and it puts some contributors off.

**The project uses the DCO.** The owner has said the product is free forever, a closed version is not possible anyway while MuPDF is inside, and the project wants outside help. A CLA's main benefit, relicensing, does not apply. The DCO puts a `Signed-off-by:` line in commit messages. That is not a co-author line: it is the contributor's own statement about their own change. **Chosen: the DCO**, with the `Signed-off-by:` line ([CONTRIBUTING.md](../CONTRIBUTING.md#signing-off-your-work)).

## The headline claim and the no-warranty text

The site says "100% secure and private" (the owner's decision of 9 December 2026, recorded in `AGENTS.md`). The licence says the program comes "WITHOUT ANY WARRANTY". These are two different things:

- The licence's disclaimer is about the **code**, as given to people who copy it.
- The claim is the **site operator speaking to visitors**. Consumer-protection and advertising rules in many countries judge such a claim on its own, whatever a licence says. No test can prove "100%", and the owner was told so.

What keeps the claim defensible, as far as engineering can: it always stands next to what the tests do show (files are never uploaded, the airplane-mode check anyone can try), and the site never adds "guaranteed" or numbers that were not measured.

## Trademarks

The AGPL licenses copyright, not names or logos. Without a note, people sometimes assume a fork may keep the name. [`TRADEMARKS.md`](../TRADEMARKS.md) is a short note: the name and logo identify the official site; copies must use another name and logo; describing a copy as "based on UseThisKit" is fine. **The name has not been checked** against existing trademarks, app stores or products ([brand files](brand/README.md)), and no trademark is registered. Whether to search and register it is the owner's call.

## Who holds the copyright

`NOTICE` says `Copyright (C) 2026 The UseThisKit authors`, as the owner chose. "The UseThisKit authors" are everyone who has written part of it, as the git history records; the owner is the first of them. Contributors keep the copyright in what they write, so the line stays true as others join, and no list of names has to be kept up to date. The year is the first year of publication; later it can be written as a range such as `2026-2027`.

## SPDX lines

Every source file of the product carries `SPDX-License-Identifier: AGPL-3.0-or-later` in its first lines. Checked 8 December 2026 over all 303 `.ts`, `.mjs`, `.js`, `.astro` and `.css` files outside `third-party/`:

| File | Line | Why |
|---|---|---|
| `apps/web/src/env.d.ts` | none | One line Astro writes itself (`/// <reference ...>`). Nothing to license |
| `experiments/smoke.mjs` | none, now added | It also held an absolute path to the owner's disk, now relative |
| `third-party/**` | their own | Third-party files keep their own licences |

JSON, Markdown and picture files carry no SPDX line. They are covered by the root `LICENSE`, except where `third-party/` says otherwise. If the owner wants the documentation or the brand files under a different licence (for example CC BY 4.0 for the documents), that is a separate decision; by default everything in the repository that is not third-party is AGPL-3.0-or-later, and the logo is also subject to `TRADEMARKS.md`.

## Not confirmed

These could not be checked first-hand and are open:

- **The exact build of `mupdf-wasm.wasm`:** which MuPDF libraries and fonts are compiled in was read from the text inside the file, not from a build script. MuJS, extract, Tesseract, Leptonica, curl, zxing-cpp and zint showed no trace; the names Noto, Droid and Source Han appear only as font names. Not confirmed absent.
- **The licence texts of the libraries inside MuPDF** were read on each project's current public page, not in the copies MuPDF 1.28.6 pins. cmark-gfm's licence was not read at all. Their full texts are not yet in our notices file; the file names each one and points to MuPDF's source. Copying the full texts in from the MuPDF 1.28.6 source (`thirdparty/*/` and `resources/fonts/*/`) is a follow-up once that source is downloaded.
- **`LICENSE` is the AGPL text as shipped by MuPDF** (`node_modules/mupdf/LICENSE`, 661 lines, MD5 `73f1eb20517c55bf9493b7dd6e480788`). It writes the FSF's addresses with `http://`; the copy now on gnu.org writes `https://`. Both are the FSF's official text. It was not compared with gnu.org's file byte for byte.
- **What is compiled into `libheif.wasm`:** read from the build script named in the inventory, not out of the binary. That script builds libheif with libde265 1.0.15 and no other codec. Which parts of Emscripten's system libraries (musl, libc++, compiler-rt) the linker kept was not read, and their licence texts are not in our notices file; Emscripten's own is.
- **Patents on HEVC**, which HEIC photos use: see "HEIC and patents". No lawyer has been asked.
- **The EFF word list's licence** was read on EFF's copyright page, which covers its site as a whole (CC BY 4.0 today, CC BY 3.0 US when the list was published in 2016). The file itself carries no licence line.
- **WIDER FACE**, the data YuNet was trained on: its terms could not be read ([finding faces](ARCHITECTURE.md#finding-faces)). The model's own licence is MIT.
- The licences of the reference repositories in `inventory.json`, "studiedOnly", were read from their repository pages; no code from them is in UseThisKit.
