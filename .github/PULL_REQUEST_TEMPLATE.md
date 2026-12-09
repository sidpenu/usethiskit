## What and why

<!-- What does this change, and why? Link the issue if there is one. -->

## Validation and test coverage

<!-- Commands run (pnpm typecheck, pnpm test, pnpm build, the browser tests you ran) and their results.
     Say plainly what you did not test. Never report a test that was not run. -->

## Screenshots

<!-- For anything visible: desktop, iPhone and Android sizes (pnpm screenshots). -->

## Checklist

- [ ] Files still never leave the device: no upload, no request to another site, no third-party script.
- [ ] Any outside code, font, icon, engine or model is in `third-party/inventory.json`, and `node packages/tool-sdk/src/notices.mjs` was run.
- [ ] A new message between a tool's frame and the page is added to `protocol.ts` and listed in [security model](../docs/SECURITY-MODEL.md).
- [ ] Words a visitor reads are plain, accurate and match what was tested (`tested:` lines too).
- [ ] New source files start with `// SPDX-License-Identifier: AGPL-3.0-or-later`.
- [ ] Every commit is signed off (`git commit -s` adds `Signed-off-by: Your Name <your@email>`), certifying the [Developer Certificate of Origin](https://developercertificate.org/). It is not a co-author line ([CONTRIBUTING.md](../CONTRIBUTING.md#signing-off-your-work)).
