# UseThisKit

**Everyday file tools. Complete privacy. Free forever.**

UseThisKit is a free collection of tools for PDFs, pictures and data files. Merge, edit, compress, convert and organise your files right in your browser.

**100% secure and private: your files are never uploaded.** Once a tool is ready for offline use, switch on airplane mode and keep working.

No accounts. No tracking. No file uploads.

### [Start using UseThisKit →](https://usethiskit.com)

**Meet UseThisKit: everyday tools, without giving up your privacy.**

https://github.com/user-attachments/assets/6ea9c11b-cba8-4605-be3d-bfc55341ddf1

Available in English, Spanish, French, Hindi, Russian and Japanese. Improvements to the translations are welcome.

## Why UseThisKit?

- **Your files stay yours.** Every tool works on your own device. There is no server to send files to.
- **Works offline.** After one visit, the whole site keeps working with no internet connection.
- **Free forever.** For everyone, everywhere.
- **Open source.** Anyone can read the code, check how it protects files, and help improve it.

## Privacy by design

- **Local processing.** Every tool works on your files inside your browser.
- **Network isolation.** Each tool runs in a sealed frame that the browser does not allow to connect anywhere.
- **Offline access.** The browser keeps a checked copy of the site. The foot of each page says when it is ready to use offline.
- **No tracking.** No analytics, no advertising scripts and no fonts or code from other sites.
- **PDFs stay whole.** The PDF tools keep notes, links and form contents, and a page you remove is really gone.

Don't just take our word for it: open a tool, wait until it says it is ready for offline use, switch off your internet, and try it.

How each promise is built and tested: the [security model](docs/SECURITY-MODEL.md), the [validation report](docs/VALIDATION-REPORT.md) and the [testing guide](docs/TESTING.md). Each tool's page also says exactly what was tested for that tool.

## Explore the tools

### PDF

| Tool | What it does |
|---|---|
| PDF Studio | Joins and arranges pages, then compresses, cleans and locks, with one save |
| Edit PDF | Adds typed text, a picture or signature, and white boxes to pages |
| Sign PDF | Puts your signature on a PDF: drawn, typed, or from a photo |
| Merge PDF | Joins several PDFs into one, in the order you choose |
| Split PDF | Pulls pages out, or splits a PDF into several files |
| Organize PDF | Moves, turns and removes pages, and mixes pages from several PDFs |
| Delete PDF Pages | Removes pages and saves the rest |
| Add Pages to PDF | Inserts another PDF, or blank pages, where you choose |
| Rotate PDF | Turns pages and saves the turn into the file |
| JPG to PDF | Turns JPG, PNG and WebP pictures into one PDF |
| Scan to PDF | Turns photos of paper pages into one PDF that looks scanned, in grey or black and white |
| PDF to JPG | Saves pages as JPG or PNG pictures |
| PDF to Text | Takes the words out of a PDF, to copy or save as a text file |
| Compress PDF | Makes a PDF smaller, and shows the new size first |
| Redact PDF | Removes the text under the boxes you draw, not just covers it |
| Remove PDF Metadata | Shows who wrote a PDF and with what, and saves a copy without that |
| Protect PDF | Adds a password to a PDF, or removes one you know |
| Unlock PDF | Removes the password from a PDF you know the password for |
| Watermark PDF | Puts words such as "Copy" or a name and date across every page of a PDF |

### Images

| Tool | What it does |
|---|---|
| Image Studio | Crop, turn, straighten, brighten, hide a part and resize one picture or several, then save |
| Remove Photo Location | Shows what a JPG photo gives away and saves a clean copy |
| Blur Image | Blacks out, blurs or pixelates boxes or ovals in a picture |
| Crop Image | Cuts a picture down to the part in a frame, free or held to a shape such as 1:1 or 16:9 |
| Resize Image | Makes pictures fit a size in pixels or a percent, or crops one to a social media or screen size |
| Passport Photo | Cuts a photo to the passport size a country asks for, and lays out copies to print |
| Compress Image | Makes picture files smaller, and shows the saving |
| HEIC to JPG | Turns the HEIC photos an iPhone saves into JPG or PNG pictures, at full size and upright |
| Convert Image | Changes pictures between JPG, PNG and WebP, and opens HEIC photos |

### Data

| Tool | What it does |
|---|---|
| JSON Formatter | Formats, checks, minifies and repairs JSON without rounding large numbers |
| CSV to JSON | Converts both ways, keeping codes and long IDs as written |
| Password Generator | Makes strong random passwords and passphrases, and says how strong a password of your own is |

[docs/TOOLS.md](docs/TOOLS.md) says where each tool's code and tests are.

## Architecture and security

- **Sealed frames.** Each tool runs in an isolated frame with a strict content security policy: it cannot connect to any server, open windows or load outside code. It can only ask the page around it to open or save a file. Automated isolation tests check that the walls hold ([security model](docs/SECURITY-MODEL.md)).
- **Outside code only in workers.** Engines such as the PDF engine run in a worker inside the frame, never in a page. Tool screens are plain TypeScript with no framework.
- **An offline copy you can read.** The offline worker keeps a fixed list of files, each checked against its fingerprint, and nothing else. It is built unminified: open `/sw.js` to read it.
- **Every dependency is checked first** and listed with its licence in [third-party/inventory.json](third-party/inventory.json).

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) shows how a tool page is put together and where everything lives. To report a security problem, see [SECURITY.md](SECURITY.md).

## Getting started

You need Node.js 22.23.4 or later (the project uses 24) and pnpm 10.

```
pnpm install
pnpm dev                 # the site at http://localhost:4173
```

To build the real site, the files a host would serve:

```
pnpm build               # into apps/web/dist
node scripts/serve.mjs   # serves that build at http://localhost:4180, with its security headers
```

## Testing

```
pnpm typecheck           # type check of the code that runs in the browser
pnpm test                # unit tests
pnpm e2e                 # browser tests: Chromium, Firefox, WebKit, and phone screen sizes
```

The browser tests need Playwright's browsers (`pnpm exec playwright install`); [docs/TESTING.md](docs/TESTING.md) explains them. `pnpm-lock.yaml` pins the exact version and fingerprint of every package the build downloads.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it explains the rules that protect visitors' files, how to propose a change, and how to sign off your work. [AGENTS.md](AGENTS.md) holds the same rules for coding agents. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Roadmap and documentation

What is built next is in the [roadmap](docs/ROADMAP.md). [docs/README.md](docs/README.md) is the map of all documentation.

## Licence and trademarks

Copyright (C) 2026 The UseThisKit authors.

UseThisKit is free software: you can redistribute it and change it under the terms of the **GNU Affero General Public License, version 3 or (at your option) any later version**. See [LICENSE](LICENSE) and [NOTICE](NOTICE). It comes with no warranty.

It includes work by others under their own licences, listed with their notices in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). The PDF engine, MuPDF, is © Artifex Software, Inc., under the AGPL. [docs/LICENSING.md](docs/LICENSING.md) explains in plain words what the licence means for visitors, for people who copy the site, and for contributors.

UseThisKit is open source. The software licence does not grant rights to the UseThisKit name or logo; for brand use, see [TRADEMARKS.md](TRADEMARKS.md).
