# How files are kept on the device

This is the security design of UseThisKit: why a file a visitor opens cannot leave their device, the complete list of what may pass between a tool and its page, the offline copy, and what is tested and what is not. The code is in [packages/tool-sdk](../packages/tool-sdk/src/). To report a problem, see [SECURITY.md](../SECURITY.md).

**Rule for every change:** a new message between a tool's frame and its page is a new door. Add it to [protocol.ts](../packages/tool-sdk/src/protocol.ts) and to [the list of doors](#the-doors) below, in the same change, and run the hostile-frame test.

## The promise, and what holds it up

| Layer | What it does | Code |
|---|---|---|
| The sealed frame | Each tool runs in a frame written into its page (`<iframe srcdoc>`) with `sandbox="allow-scripts"` and nothing else. It gets an opaque origin: no storage, no cookies, no access to the page around it | [shell.ts](../packages/tool-sdk/src/shell.ts) |
| The frame's own policy | `default-src 'none'`, `connect-src 'none'`: nothing may be fetched from anywhere, this site included. Only the frame's one script and one style sheet run, accepted by their SHA-256 fingerprints. Workers only from `blob:` | [policy.ts](../packages/tool-sdk/src/policy.ts) |
| The page's policy | Every page carries a policy in a `<meta>` tag, made at build time with the hashes of the frames it embeds. A frame inherits it too: `frame-src 'none'` means the frame cannot be sent to another address. `'unsafe-inline'` is never allowed | [policy.ts](../packages/tool-sdk/src/policy.ts) |
| Site-wide headers | What a `<meta>` tag cannot carry: `frame-ancestors`, `nosniff`, the referrer policy | `_headers`, written by [build.mjs](../packages/tool-sdk/src/build.mjs) |
| WebRTC and WebTransport removed | No content policy covers them, so they are taken away three ways: [harden.ts](../packages/tool-sdk/src/harden.ts) removes them from the frame before any tool code runs; an inner frame cannot lend a fresh copy, because the sandbox makes it a stranger; a worker has none, and its script removes them by name anyway | [harden.ts](../packages/tool-sdk/src/harden.ts), `workerSource` in [build.mjs](../packages/tool-sdk/src/build.mjs) |
| Third-party code only in a worker | Engines (MuPDF, ONNX Runtime Web, libheif) are imported only by a tool's `core.ts` or by a second worker, never by the frame's page. A worker has no page to navigate and no WebRTC. The frame's page runs only UseThisKit's own reviewed screen code, with no framework | [worker.ts](../packages/tool-sdk/src/worker.ts) |
| The page opens, saves and shares | The frame has no download permission. It asks the page to save or share through a message; the page saves only file endings the tool's manifest lists | [shell.ts](../packages/tool-sdk/src/shell.ts) |

Tool screens use buttons, never `#` links: inside a `srcdoc` frame those resolve against the page's address.

**A deliberate trade.** The page's script (the shell) holds the visitor's file and the result for a moment, to pass them in and out. It does not read them. That is acceptable only because the shell is small, static, ours, and has no third-party code. So **no third-party script may ever run on a tool page**: no analytics, no ad network, no widget.

**A file chosen on the homepage** is handed to the tool in memory: the tool's page replaces the homepage without a reload. The homepage's policy therefore lists the hashes of every tool frame too, which gives a frame nothing new. If the switch fails, the file is kept in the browser's own storage on the device for a moment and deleted once the tool has it, or when a page without a tool opens ([home-drop.ts](../apps/web/src/scripts/home-drop.ts)).

**One inline script on tool pages** applies the visitor's remembered full-screen choice before the first paint. The page's policy allows it by its hash only; a frame gains nothing from it, because the frame's own policy allows only its own script ([fullscreen.ts](../apps/web/src/lib/fullscreen.ts)).

## The doors

Every message type in [protocol.ts](../packages/tool-sdk/src/protocol.ts) is a door. This is the complete list.

**From the frame to the page**

| Message | Carries | Meaning |
|---|---|---|
| `ready` | nothing | The frame has started |
| `size` | a height | How tall the content is, so the frame can be sized |
| `save` | a name and a file | Save this file to the device. Always the result of a click in the frame. Only endings in the tool's manifest |
| `share` | a name and a file | Open the device's share sheet with this file |
| `copy` | text | Put this text on the clipboard |
| `primary` | a label, two flags | The tool's main button, so the page can repeat it at the bottom of a phone screen |
| `busy` | a flag | The tool holds the visitor's work: warn before leaving. For a tool marked `phoneEditor` (the studios, the single-job picture tools and the PDF tools that open a file), on a window under 64rem wide, the page also shows only the tool while the flag is on, and the browser's Back returns to the normal page. Layout only: nothing is stored or sent |
| `reveal` | nothing | The screen changed a lot: scroll the tool back into view, if its top is out of sight |
| `asset-request` | a name | Fetch one of this tool's on-demand engine files now (see below) |

**From the page to the frame**

| Message | Carries | Meaning |
|---|---|---|
| `init` | three flags | Whether the device can share files, whether it is a touch screen, and whether this browser keeps the offline copy (`keeps`, used only to choose the words "this happens once") |
| `asset` | a name and bytes | An engine file the page fetched. The frame cannot fetch anything itself |
| `asset-error` | a name and a message | The engine file could not be loaded, or did not match its fingerprint |
| `asset-progress` | two numbers | How many bytes of an engine file have arrived. For the engine fetched with the page, sent only when it is not already on the device and the download takes more than 0.4 seconds |
| `files` | files | Files the visitor chose outside the frame, for example on the homepage |
| `primary-click` | nothing | The repeated main button was pressed |
| `copied` | a flag | Whether the copy worked |

Inside the frame, the screen and its worker exchange calls: a request (`id`, `method`, `args`) and a reply (`done`, `error` or `progress`). A tool raises a `ToolError` with a message written for the person using it.

**What `copy` carries for the Password Generator.** A password the tool has made is sent through `copy` when its Copy button is pressed, and at no other time; the page puts it on the clipboard and keeps nothing. A password typed into the tool's checker is never put into any message: [password-generator.spec.ts](../tests/e2e/password-generator.spec.ts) records every message the page receives while one is typed and finds only `size`, `primary`, `busy` and `reveal`, none holding any part of it.

**What `asset-request` opens, stated plainly.** It carries a name and nothing else. The page acts only if that name is one of this tool's own engine files marked "on demand" in the page (written at build time). It fetches the file from this site only, at most once per page unless the fetch failed, and checks it against the SHA-256 fingerprint written into the page before handing it over with `asset`. Any other name gets no answer and no fetch. So a frame can choose *when* the page fetches one of its own listed files. The timing alone could tell whoever runs the server that a button was pressed; nothing of the visitor's file can travel this way.

**Engines fetched on demand.** Blur Image's face finder (ONNX Runtime Web and the YuNet model, about 15 MB) is fetched only when "Find faces" is pressed. It runs in a second worker that the frame starts from the script the page handed over. That worker is created from a `blob:` address like the tool's own, inherits the frame's policy (no connection, scripts by hash only), and its script starts by removing WebRTC and WebTransport.

HEIC to JPG's decoder (libheif, 1.46 MB) is fetched the same way, when that tool opens rather than on a button. It adds no message: it is one more of the tool's own listed files, asked for by name with `asset-request`. It runs in the tool's own worker, which is hardened the same way. The decoder reads files from strangers, which is where such code has had faults before; it is WebAssembly, so a fault stays inside that worker's own memory, and the worker can reach nothing but the frame's page ([opening HEIC photos](ARCHITECTURE.md#opening-heic-photos)).

## The offline copy

After one visit the browser keeps a copy of the site, so every page opens and every tool works with no connection. The piece that does it is a service worker: it can answer any request a page of the site makes, which makes it **the most trusted script on the site**. The code is [offline-sw.ts](../packages/tool-sdk/src/offline-sw.ts) (the worker), [offline.ts](../packages/tool-sdk/src/offline.ts) (in every page), [offline-gate.ts](../packages/tool-sdk/src/offline-gate.ts) and [offline-build.mjs](../packages/tool-sdk/src/offline-build.mjs).

1. **Small, ours, no library.** A library there would be third-party code in the most trusted place.
2. **A fixed list, made at build time.** The last build step lists every file a visitor needs with a SHA-256 fingerprint and writes the list into `/sw.js`. What only a host or a search engine needs (sitemap, `robots.txt`, the share picture, `_headers`) is left out. Any file changed after that step breaks the copy, so the step runs last.
3. **Every file is checked before it is kept.** What is kept is rebuilt from the very bytes that were checked. One wrong file and no copy is kept; the site then works from the network as before. Small files are checked first.
4. **The copy answers first, and nothing is added to it.** A listed file is answered from the copy, so the pages, frames and engine a visitor gets belong to one build. Anything not on the list is left to the browser.
5. **The worker may talk to its own site only.** `/sw.js` is served with its own policy, `default-src 'none'; connect-src 'self'`. The page's policy allows registering it (`worker-src 'self' blob:`); a frame's own policy still says `worker-src blob:`.
6. **Per language.** Each file belongs to a group: shared, English, or one other language. A visitor keeps the shared files and the languages of the pages they opened. A language opened later is fetched and checked then; one wrong file takes that language out again and leaves the rest.
7. **On-demand files on a second list.** Files under `/_ondemand/` (the face finder, the HEIC decoder) are on the list with their fingerprints but are kept only the first time a page asks for them, checked the same way. "Ready to use offline" does not count them.
8. **Updates wait for a safe moment.** A new version is fetched in the background, reuses unchanged files (the engine is not downloaded again) and takes over when no page is open, or when a page opens and finds it waiting before anything was touched. A returning visitor sees a new build one page later.
9. **It says when it is complete.** The foot of each page says "Ready to use offline" only once every shared file and every file of the page's language is kept.
10. **Two messages, between a page and the worker only:** `status` and `take-over`. A tool frame cannot see the worker or the copy.

To remove the offline copy from every visitor, publish a `/sw.js` that deletes its copies and unregisters itself, and keep that address alive.

## The hostile-frame test

[sealed-frame.spec.ts](../tests/e2e/sealed-frame.spec.ts) runs [a deliberately hostile tool](../tools-test/hostile/ui.ts) on desktop Chromium, Firefox and WebKit and at iPhone and Android screen sizes. It is built only with `pnpm build:test` and never reaches the public site.

- **From the tool's page, with no click:** fetch, XHR, beacon, WebSocket, EventSource, images, style sheets, fonts, media, scripts, objects, inner frames, prefetch, preload, preconnect, link pings, its own workers, requests to UseThisKit's own address, WebTransport and WebRTC.
- **From the tool's worker**, where engines run: the same kinds of request.
- **After a real click:** pop-ups, forms, sending the page or the frame elsewhere, a download from another address, turning the frame into a new document.
- **Against the offline copy:** finding the offline worker, registering one in its place, listing or adding to the copy. The whole attack runs again with the copy in place.
- **Through `asset-request`:** other tools' files, the PDF engine, outside addresses, `/sw.js`, paths and an empty name.

It passes when nothing arrives at an outside server, nothing at UseThisKit's own server (read from the server, not from what the browser reports), no packet reaches the listener for WebRTC and WebTransport, the page fetches no engine file for a hostile request, and the copy is unchanged. [offline.spec.ts](../tests/e2e/offline.spec.ts) checks the copy itself: the site with the server off, the copy holding exactly the list, a new build replacing the old one, a changed file stopping the copy, and the engine fetched once. Unit tests pin the exact words of every policy ([policy.test.ts](../packages/tool-sdk/src/policy.test.ts)) and what goes on the offline lists ([offline-build.test.ts](../packages/tool-sdk/src/offline-build.test.ts)).

## What is not tested

- **Real phones.** Every phone result is a desktop browser at a phone's screen size. Safari on a Mac and an installed copy have not been tried.
- **DNS look-ups.** The tests use a numeric address, so none is needed.
- **A real host's** compression and headers, beyond the deploy check in [HOSTING.md](HOSTING.md).
- **How long Safari keeps the copy** of a site not visited for a while. The "Ready to use offline" note is worked out afresh on every page, so it does not claim a copy that is gone.
- **Out of scope:** a compromised browser, a malicious browser extension, malware on the device.

The tests show that every route tried is closed. They cannot show that no other route exists. A way out that the hostile test did not try, or a browser that stops applying the page's policy to `srcdoc` frames, would reopen this design.
