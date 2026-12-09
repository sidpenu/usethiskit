# How pages are written to be found

The public version of the project's search playbook. Each rule is here because it helps the visitor first; where search engines say the same in public, that is named. Written 8 December 2026 from the private playbook, without its sources that were not published by their owners.

## The rules

| # | Rule for UseThisKit | Why | How we check it |
|---|---|---|---|
| 1 | **The tool works at once, at the top of the page.** No pop-up, no sign-up wall, nothing to dismiss | People came to do one job. Google's public guidance warns against intrusive interstitials on phones | Browser test: the tool's start button is on a phone's first screen. Not tested: how fast the tool becomes usable, and that nothing covers the page |
| 2 | **Every tool page has its own written content.** How it works, limits we measured, real examples, real questions | A visitor deciding whether to trust a tool with a document needs to know what it does and does not do. Google's guidance asks for helpful, people-first content | The build compares the text of all tool pages. A near-copy is held back by the index gate |
| 3 | **No mass-produced pages.** A page is published for search only when its tool is finished | A page for a tool that does not work wastes the visitor's time. Google's spam policies name scaled, low-value content | The index gate, below |
| 4 | **Start with one subject.** Private file tools: PDF first, then photos | A focused site is easier to understand and to trust | Roadmap review: no calculators, games or unrelated tools before the first group is strong |
| 5 | **Titles say the task in the searcher's words.** One clear title and one `h1` per page | People scan results for their task. Google's documentation on title links asks for descriptive, concise titles | The index gate checks tool titles and descriptions. A browser test checks one `h1` and a title of its own on every page. Both come from the tool's manifest |
| 6 | **The homepage and hub pages link to tools with ordinary links.** Search boxes are extras | Every tool is reachable without typing, and crawlers follow ordinary links (Google's link guidance) | Browser test: the homepage links to every finished tool |
| 7 | **No clutter.** No third-party scripts, no overlays | Clutter slows phones and, here, would break the privacy promise | Browser test: the homepage requests nothing from another host, and no page's security policy allows one. No third-party script may run on a tool page ([security model](SECURITY-MODEL.md)) |
| 8 | **Every page works on a phone** | Most visitors are on phones. Google indexes the phone version of a page first, by its own public statement | Browser tests at iPhone and Android sizes. No sideways scrolling |
| 9 | **Dates are real.** "Updated" appears only when the tool or its page truly changed | A false date misleads visitors. Google's guidance on dates asks for accurate ones | **Typed by hand today**, in each tool's `content.md`. Nothing checks it against what really changed |
| 10 | **Put the important words first.** The task, the file types and the privacy promise sit near the top | Visitors read the top and decide | The page template fixes the order. A browser test checks the top of it on phone sizes |
| 11 | **No keyword stuffing, no filler** | It wastes the reader's time. Google's spam policies name keyword stuffing | Editorial review of each page. The gate cannot judge this |
| 12 | **Go live early with a small, excellent site.** Expect months before search traffic | A new site takes time to be known | |
| 13 | **Earn the name.** People who come back by name are the best sign of a useful site | | Pinned tools and installing give reasons to return. Search Console, once live, would show searches for the name |
| 14 | **Earn links, never buy or trade them** | Google's spam policies name link schemes | Open-source releases, launch posts, videos |

## Addresses

- **One real HTML page per finished tool**, at a root-level address with a trailing slash: `/merge-pdf/`, `/json-formatter/`. No hash routes, no query-string pages.
- **Hub pages per file type:** `/pdf-tools/`, `/image-tools/`, `/data-tools/`, linking to their tools with ordinary links. `/apps/` is the icon page an installed copy opens on; it is `noindex` and not in the sitemap.
- **A reserved list** in `apps/web/src/site.ts` keeps tool addresses from colliding with site pages such as `/privacy/`.
- **An address never changes once public.** If it must, the old one redirects permanently.
- **Everything on the page comes from the tool's folder:** title, `h1`, description, breadcrumb, structured data and related tools from `manifest.ts`, the body from `content.md`.
- **Planned tools get no page.**
- **`sitemap.xml` lists only pages that passed the index gate**, with each tool's `lastmod` from the `updated` date in its `content.md`, plus the homepage, `/tools/`, the family pages, the privacy page and the credits page.
- **Other languages** have their own addresses under `/es/`, `/fr/`, `/hi/`, `/ru/`, `/ja/`, and join the sitemap only when a person has checked the language.
- **No analytics script.** Search Console and the host's request counts are the measurements.

## The index gate

While the site is built, [gate.ts](../apps/web/src/lib/gate.ts) decides, per tool page, whether search engines may index it. A page that fails is still built, but it carries `noindex` and is left out of the sitemap. The build does not stop. It prints each tool's verdict.

**What the gate checks, and nothing else:**

1. `content.md` exists.
2. Its `updated` field begins with a date (year-month-day).
3. It has at least 3 how-to steps, 2 "good to know" points and 3 questions.
4. The text below those fields has at least 110 words.
5. No other tool has the same title or the same description.
6. The title is at most 62 characters, and the description is 70 to 165 characters.
7. The page's words (body, steps, "good to know" and questions) overlap with no other tool's by more than half, counted in runs of three words.

Only a tool whose manifest says `ready` gets a page that can be indexed. Translated pages are open to search engines: the maintainer opened all five on 10 December 2026, before a speaker had read them, and each still says it was translated by a computer until one has (`checked` and `reviewed` in `apps/web/src/languages.ts`; [languages](ARCHITECTURE.md#languages)).

**What the gate does not check.** These are browser tests (`pnpm e2e`):

| Check | Where | What it really covers |
|---|---|---|
| The tool does its job | `tests/e2e/<tool>.spec.ts`, and unit tests with `pnpm test` | Made-up test files only |
| One `h1`, a title of its own, a description, the right canonical address | [site.spec.ts](../tests/e2e/site.spec.ts) | Every page in its list |
| Structured data | [site.spec.ts](../tests/e2e/site.spec.ts) | It reads as JSON, the `WebApplication` has the right address and a price of 0, and there is a `BreadcrumbList`. Not validated against schema.org or Google's tools |
| Accessibility | [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) | axe, WCAG 2.1 A and AA rules |

## Page template

- **Address:** root level, lower case, hyphenated, with a trailing slash. `/merge-pdf/`, `/json-formatter/`. Hub pages for each file type.
- **Title:** the task first, then what makes it different, then the name. Example: `Merge PDF files into one, without uploading them | UseThisKit`.
- **Order on the page:** breadcrumb, `h1`, short description, the working tool, how it works, the page's own text, good to know, questions, what was tested, "last updated", related tools.
- **Structured data:** `WebApplication` with a price of 0, and `BreadcrumbList`. Nothing that claims reviews or ratings we do not have.
- **Canonical link** to itself. Language alternates only for languages a person has checked.
- **Tool frames** are never indexable.

## Speed

Search engines measure real visitors, not lab runs. The targets are Google's published Core Web Vitals thresholds at the 75th percentile: largest paint within 2.5 seconds, interaction response within 200 ms, layout shift under 0.1. No speed test has been run on the current site.

## Measuring without tracking

- Google Search Console and Bing Webmaster Tools, once the site is live: queries, clicks, positions, indexing.
- The host's own request counts for page views.
- No analytics script in the page. That would break rule 7 and the privacy promise.

## What we will not do

- Publish hundreds of thin pages to look big.
- Write "alternative to X" pages that say nothing true and useful.
- Show ratings, reviews or user counts that are not real.
- Hide text for search engines that visitors cannot see.
- Promise a ranking. Nothing here guarantees one.
