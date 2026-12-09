// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a visitor gets the source code of the exact version of the site they are using.
// The GNU AGPL (section 13) asks for that offer to every visitor, and MuPDF's licence asks for it too
// (docs/LICENSING.md). Runs at build time only.
//
// The one setting is site.repoUrl in apps/web/src/site.ts. While it is null, the "Source code" link at the
// foot of every page leads to the credits page, which says the source is not yet published.
import { execSync } from 'node:child_process';
import { site } from '../site';

/**
 * The commit this build was made from. A host can say it (Cloudflare Pages sets CF_PAGES_COMMIT_SHA),
 * USETHISKIT_COMMIT can set it by hand, and otherwise Git is asked. Null if none of them knows.
 */
function buildCommit(): string | null {
  const given = process.env.USETHISKIT_COMMIT || process.env.CF_PAGES_COMMIT_SHA;
  if (given && /^[0-9a-f]{7,40}$/i.test(given)) return given;
  try {
    const head = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return /^[0-9a-f]{40}$/.test(head) ? head : null;
  } catch {
    return null;
  }
}

export const commit = buildCommit();

/**
 * The address of the source of this very build: the repository at this commit. Only GitHub-style
 * addresses (".../tree/<commit>") are written; for another host, set repoUrl to a page that works.
 */
export const sourceUrl: string | null = site.repoUrl ? (commit ? `${site.repoUrl.replace(/\/$/, '')}/tree/${commit}` : site.repoUrl) : null;

/** Where the "Source code" link goes in a language: the source itself, or the credits page's source section. */
export const sourceHref = (href: (path: string) => string): string => sourceUrl ?? `${href('/open-source/')}#source`;
