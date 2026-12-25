# Contributing to UseThisKit

Thank you for helping. UseThisKit is a set of free file tools that run entirely on the visitor's device. Most of the rules below exist to keep one promise: **a visitor's files never leave their device.**

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md). To report a security problem, do not open an issue: see [SECURITY.md](SECURITY.md).

## Before you start

1. Read [AGENTS.md](AGENTS.md). It holds the project's rules, and they apply to people and coding agents alike.
2. Look at the [roadmap](docs/ROADMAP.md) and the [map of the documentation](docs/README.md).
3. For anything larger than a small fix, **open an issue first** and say what you want to change and why, including what it costs to keep alive. A change of direction is described in the pull request (the choice, the trade-off and what would change it), and the public document it affects is updated in the same change: [ARCHITECTURE.md](docs/ARCHITECTURE.md), [SECURITY-MODEL.md](docs/SECURITY-MODEL.md) or [DESIGN.md](docs/DESIGN.md).

## Making a change

1. **Fork the repository and branch from `main`.**
2. `pnpm install`, then `pnpm dev` for the site at <http://localhost:4173>.
3. **Prefer a test or a small prototype to an assumption.**
4. Before you open a pull request, run `pnpm typecheck`, `pnpm test` and `pnpm build`, and the browser tests your change touches (`pnpm e2e`, or one file with `pnpm build:test && npx playwright test tests/e2e/<file>.spec.ts`). See [docs/TESTING.md](docs/TESTING.md).
5. **For anything visible, include screenshots** at desktop, iPhone and Android screen sizes (`pnpm screenshots`).
6. **Say what you did not test.** Never report a test that was not run.
7. To add a tool, follow [Adding a tool](docs/ADDING-A-TOOL.md).

## Signing off your work

By contributing, you certify the [Developer Certificate of Origin 1.1](https://developercertificate.org/) (DCO): that you wrote the change, or otherwise have the right to submit it under the project's licence. You show this by signing off each commit:

```
git commit -s
```

`-s` adds one line at the end of the commit message, with the name and email of your git settings:

```
Signed-off-by: Your Name <your@email>
```

**A sign-off is not a co-author line.** It is your own statement about your own change. Any email you choose works, including GitHub's private "noreply" address. To sign off commits you already made, `git commit --amend -s` (the last one) or `git rebase --signoff main` (all of them on your branch). A pull request whose commits are not signed off cannot be merged.

**No `Co-Authored-By` line, and no "generated with" line, is required or wanted in commit messages.** If you used a coding assistant, you are still the one certifying the change, and you are responsible for it.

## Licence of contributions

UseThisKit is licensed under the GNU Affero General Public License, version 3 or any later version ([LICENSE](LICENSE)). Your contribution is accepted under the same licence, and you keep your copyright. Every new source file starts with:

```
// SPDX-License-Identifier: AGPL-3.0-or-later
```

A file you port from another project keeps its original licence and copyright notice, plus a line naming the source repository and commit.

## Rules that do not bend

- **Files never leave the device.** No uploads, accounts, tracking, third-party scripts, or fonts and engines loaded from another site.
- **Every tool runs in the sealed frame** ([security model](docs/SECURITY-MODEL.md)). Third-party code runs only in a worker. Tool screens are plain TypeScript with no framework.
- **The hostile-frame test keeps passing** (`tests/e2e/sealed-frame.spec.ts`). Every new message between a frame and the page is added to `protocol.ts` and listed in [the doors](docs/SECURITY-MODEL.md#the-doors), in the same change.
- **The offline worker stays small and our own** ([offline copy](docs/SECURITY-MODEL.md#the-offline-copy)). Any change to it must pass the offline test and the hostile-frame test.
- **Tool logic is separate from its screen.** A tool asks the page to open, save and share files; it never uses the browser's file features itself.
- **Phones first.** Nothing may depend on a feature only one browser has.
- **Only finished tools get a page.**
- **Claims match the evidence.** Each tool's `content.md` has a `tested:` line that visitors read: it says accurately what was run, in one or two confident sentences. What is still untested goes in `docs/VALIDATION-REPORT.md`, not on the page. The site's headline claim, "100% secure and private", is the project's own decision; do not add others such as "guaranteed" or numbers that were not measured.
- **A PDF tool does not lose what is on the page.** Notes, links and form contents survive, and a removed page is really gone (`packages/pdf-engine/src/keep.test.ts`).

## Outside code: check it, then list it

**Add it to [third-party/inventory.json](third-party/inventory.json) before you add it to the project**, with its licence file in `licenseFiles`, then run `node packages/tool-sdk/src/notices.mjs` to update [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). First check:

- its licence, in its own files (a repository's top-level licence does not cover what it bundles);
- what it pulls in;
- what it can do (network, workers, dynamic code).

The same applies to fonts, icons, WebAssembly engines and AI models. A model with a non-commercial licence is refused. Licences that can be combined with ours are listed in [licensing](docs/LICENSING.md). A unit test fails if a package the site ships is missing from the inventory or the notices file is out of date.

## Writing for visitors

The audience is not technical.

- Lead with plain promises: "Free forever", "Your files never leave your device".
- Offer a proof anyone can try: switch on airplane mode and the tool still works.
- Do not lead with "open source" or "runs on your device".
- Do not promise "no ads", and do not mention what the site costs to run.
- Every word a visitor reads goes through the translation mechanism ([languages](docs/ARCHITECTURE.md#languages)); `node scripts/i18n-check.mjs` lists what is missing. Translations from people who speak Spanish, French, Hindi, Russian or Japanese are especially welcome.
