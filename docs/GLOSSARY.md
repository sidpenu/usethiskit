# Glossary

A guide to the words used in UseThisKit's code and documents. How the parts fit together is in [Architecture](ARCHITECTURE.md).

## The parts of a tool page

**Tool.** One job, such as Merge PDF, with its own folder under `tools/` and its own page.

**Tool page.** The web page for one tool, at `/<id>/`.

**Shell.** The small trusted script on a tool page. It loads the tool, and saves, shares and copies on its behalf.

**Sealed frame.** The box on the page where a tool runs. The browser gives it no network, no storage and no access to the page around it.

**Frame document.** The single file that fills the sealed frame, with its script, styles and font inside.

**Screen.** What the visitor sees and presses in a tool: the tool's `ui.ts`.

**Host.** What the screen is given for the things the frame may not do itself: save, share, copy, load an engine file. A future phone or desktop app would supply its own host.

**Worker.** A separate thread inside the frame with no page of its own. Processing runs there, and it is the only place third-party code may run.

**Core.** A tool's `core.ts`: its processing, with no screen code.

**Engine.** Third-party code that does heavy work. Today that is MuPDF, for PDF files. In the code, `engine` is also the screen's handle for calling its worker.

**Message, or door.** One of the few kinds of note that may pass between the frame and the shell. Each is called a door because each is a possible way through the wall.

**Policy.** The security rules a page carries, which the browser enforces (a Content Security Policy).

## Building and offline

**Manifest.** A tool's `manifest.ts`: its name, texts, file types and needs. Pages and policies are generated from it.

**Family.** A group of tools by file type: PDF, Images, Data.

**Hub page.** The page listing one family, such as `/pdf-tools/`.

**Icon page.** `/apps/`: every tool as an icon. An installed copy of the site opens on it.

**Pin.** A person's mark on a tool, so that it comes first on the homepage and the icon page. Kept on their device only.

**Planned tool.** A tool the site names but has not built. It never has a page or a link.

**Index gate.** A build check that decides whether search engines may list a tool page. Thin or copied text fails it.

**Offline copy.** The copy of the whole site that the browser keeps after a first visit, so it works with no connection.

**Offline worker.** The script, `sw.js`, that makes and serves the offline copy. It is the most trusted script on the site.

**Fingerprint.** A SHA-256 value worked out from a file's contents. If the file changes, the value changes.

**Test build.** A build that also contains the hostile test tool. Never published.

## Testing

**Hostile test tool.** A security test tool in `tools-test/` that tries every way to send data out that the tests know of, to check the isolation holds. The tests expect each attempt to fail.

**Fixture.** A made-up file the tests feed into a tool. No real document is used.

**Target.** One of the five browser set-ups the browser tests run on.

**`tested:` line.** The "What we tested" paragraph on a tool's page, written in its `content.md`.

## Shared screen pieces

**Shared PDF screen.** The screen that several PDF tools use, each in its own mode (`workspace.ts`).

**Shared picture screen.** The screen that Resize Image and Compress Image use (`imagetool.ts`).

**Box layer.** The see-through layer for drawing boxes over a picture or page, used by Blur Image, Redact PDF and Edit PDF.

**Crop frame.** The frame a person moves over a photo to choose what is kept, used by Resize Image and Passport Photo.

**Hand-over.** Carrying a file chosen on the homepage to the tool it opens.

## Project words

**Decision record.** A note saying what was decided, why, and what would change it. The project's records are kept by the maintainer; what they decided is written into [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY-MODEL.md](SECURITY-MODEL.md) and [DESIGN.md](DESIGN.md).


**Inventory.** `third-party/inventory.json`: the list of all outside work used or studied.

**SPDX line.** The one-line licence mark at the top of a source file.

**Daylight.** The name of the chosen look.

**Safe to share.** The chosen flagship: removing what a file gives away before you send it.

**Redact.** To remove text from a document for good, not only to cover it.

**Metadata.** What a file says about itself outside its visible content, such as author or place.
