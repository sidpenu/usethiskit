# Roadmap

This roadmap sets out how UseThisKit grows: private file tools for everyday jobs, open to everyone. It was agreed on 8 December 2026.

Each step delivers something people can use, with its functions, security checks and ease of use in place. A step is finished when its tools pass the browser tests on all five targets and the owner has seen real screenshots.

## Step 1. The first public release

**Aim:** a site worth returning to, with one clear story: everyday file jobs on your own device, and the place to make a file safe to share.

Tools to add to the nine that existed when this was written:

| Tool | Family | Needs |
|---|---|---|
| Compress PDF | PDF | **Built, 8 December 2026.** A slider that glides from best quality to smallest file. An estimate while it moves, the real size and saving once it is let go |
| Protect PDF (add or remove a password) | PDF | **Built, 8 December 2026** |
| Unlock PDF (remove a password you know) | PDF | **Built, 25 December 2026.** One job of Protect PDF, given its own page and screen because people look for it by name. It needs the password and says so |
| Sign PDF (draw, type or photograph a signature and place it) | PDF | **Built, 25 December 2026.** The signature is a picture on the page. The page never calls it a digital, certified or legally binding signature |
| Scan to PDF (photos of pages into one PDF, with a scanned look) | PDF | **Built, 25 December 2026.** JPG to PDF's screen with a choice of look: grey, black and white, or as photographed. It does not straighten a page or remove a shadow, and says so |
| Watermark PDF (words across every page) | PDF | **Built, 25 December 2026.** Real text drawn into each page, see-through, with place, slant, size, strength and colour. A new engine function, covered by the keep test. It marks a copy and does not lock it, and the page says so |
| PDF to Text (the words of a PDF, to copy or save) | PDF | **Built, 25 December 2026.** The words a PDF stores as text, page by page. A scanned PDF is told for what it is. Reading words off pictures (OCR) is not part of it |
| Redact PDF | Safe to share | **Built, 8 December 2026.** The engine opens every result again and looks under each box before a file is given |
| Remove PDF Metadata (the "clean PDF details" tool) | Safe to share | **Built, 8 December 2026** |
| Remove Photo Location | Safe to share | **Built, 8 December 2026.** No engine. Hand-written |
| Blur Image (blur or black out part of a picture) | Safe to share | **Built, 8 December 2026.** No engine |
| Resize Image, Compress Image | Images | **Built, 8 December 2026.** No engine: the browser itself opens and writes the pictures |
| HEIC to JPG | Images | **Built, 25 December 2026**, after a visitor asked for HEIC support (issue 1 in the repository). libheif opens the photo in a worker; the browser writes the JPG ([opening HEIC photos](ARCHITECTURE.md#opening-heic-photos)) |
| Convert Image (JPG, PNG, WebP to each other, HEIC in) | Images | **Built, 25 December 2026.** The shared picture screen in its convert mode, now with three kinds to save as. The HEIC opener is fetched only when a HEIC photo is added |
| Crop Image (crop a picture free or to a shape) | Images | **Built, 25 December 2026.** One job on a page of its own. The frame on the picture is Image Studio's, imported from where it is; on a phone the picture is large, the shapes are one row of small drawings and there is one main button |
| PDF Studio | PDF | **Built, 8 December 2026, first version.** The owner asked for one place to do several PDF jobs. Redaction inside the studio is the second version |
| Edit PDF | PDF | **Built, 8 December 2026, first version.** Text, pictures and white boxes. Changing text that is already in a PDF, shapes and form filling are for a later version |
| CSV to JSON | Data | **Built, 8 December 2026.** It was on the site's planned list from the start |
| Password Generator, with a strength checker | Data | **Built, 25 December 2026.** The first tool that is not about a file. Our own code; the passphrase words are the EFF Long Wordlist ([passwords](ARCHITECTURE.md#passwords)). A family of its own ("Security") was not added: that is the owner's call |

Also in this step:

- Checking on a real iPhone and a real Android phone.
- The licence decisions and files ([licensing](LICENSING.md)). **Done.**
- A check of the name against trademarks and app stores.
- A plain page saying what is tested and what is not.
- A way to count use without tracking anyone.
- A host, and the checks that only a real host allows ([offline copy](SECURITY-MODEL.md#the-offline-copy)). **Done: usethiskit.com.**

Release decisions need the maintainer's approval.

## Step 2. Learn

**Aim:** learn from real use and make the tools more useful over time.

- Watch the counts chosen in step 1 for a few weeks.
- Fix what real phones and real visitors turn up.
- Add a hint that the site can be installed, "Open with" for PDF files on a computer, and "Share to UseThisKit" on Android ([apps later](ARCHITECTURE.md#apps-later)).
- List the site in the Microsoft Store as an installed web app, if it is still free for individuals.

No new family of tools in this step.

## Step 3. Grow the flagship

**Aim:** make "safe to share" the thing UseThisKit is known for.

- Screenshot marking: arrows, boxes, text, numbered steps.
- Find likely secrets and personal details in a picture or a PDF and offer them for review. This needs text recognition, which is a second large engine, so the offline copy is first split per family ([offline copy](SECURITY-MODEL.md#the-offline-copy)).
- One fixed workflow: drop files in, review what was found, get clean copies out.

## Step 4. A desktop app, if a tool needs one

**Aim:** only what a web page cannot do.

- Decide what the app is for. Folder jobs and a network block point to Tauri on Windows. Screen recording on Windows and Mac points to Electron. Build a small prototype of each before choosing.
- Write the threat review for native code before writing the code.
- The hostile-frame test must pass inside the wrapper.

## Step 5 and after, in no fixed order

Screen recording, scanning, text recognition tools, a browser extension, phone store apps, media tools, a workflow builder, features for companies. Each one starts with a short written case: who asked for it, what it costs to keep alive, and what it replaces.

## What would change this order

- **Regular users ask for something else.** That outranks everything written here.
- **A contributor takes on a whole area** and keeps it healthy.
- **An organisation sponsors** a specific feature, in line with the project's privacy principles.
