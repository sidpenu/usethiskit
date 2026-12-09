// SPDX-License-Identifier: AGPL-3.0-or-later
// Facts about the site that are not about any one tool.
import type { Family } from '@usethiskit/tool-sdk/manifest';
import type { IconName } from '@usethiskit/ui/icons';
import { msg } from '@usethiskit/tool-sdk/i18n-core';
import { languages } from './languages';

export const site = {
  name: 'UseThisKit',
  url: 'https://usethiskit.com',
  tagline: msg('Free tools for your everyday files. Your files are never uploaded.'),
  /**
   * THE ONE SETTING FOR THE SOURCE LINK: the public repository's address. The "Source code" link at the
   * foot of every page leads to the exact commit each build was made from (src/lib/source.ts). If it is
   * set to null, that link leads to the credits page, which then says the source is not yet published.
   */
  repoUrl: 'https://github.com/sidpenu/usethiskit' as string | null,
  /** Where visitors write to. A plain address and a mailto link: no form, no third-party service. */
  email: 'support@usethiskit.com',
};

export interface FamilyInfo {
  id: Family;
  name: string;
  /** Address of the family's hub page, without slashes. */
  hub: string;
  blurb: string;
  intro: string;
  icon: IconName;
}

export const families: FamilyInfo[] = [
  {
    id: 'pdf',
    name: msg('PDF'),
    hub: 'pdf-tools',
    blurb: msg('Merge, split, reorder and convert documents'),
    intro: msg('Combine, split, reorder, rotate and convert PDF files on your own device. Contracts, bank statements and ID scans are never uploaded.'),
    icon: 'file-pdf',
  },
  {
    id: 'image',
    name: msg('Images'),
    hub: 'image-tools',
    blurb: msg('Shrink, resize and clean photos'),
    intro: msg('Resize, shrink and clean up pictures on your own device. Your photos are never uploaded.'),
    icon: 'image',
  },
  {
    id: 'data',
    name: msg('Data'),
    hub: 'data-tools',
    blurb: msg('Format and check JSON and CSV'),
    intro: msg('Format, check and convert data files on your own device. API keys, customer records and tokens never leave it.'),
    icon: 'brackets-curly',
  },
];

/**
 * The handful of tools shown as large buttons at the very top of the homepage, most used first.
 * These are the jobs ordinary visitors come for. Tools for specialists (JSON, CSV) are not among them.
 */
export const popular = ['pdf-studio', 'merge-pdf', 'compress-pdf', 'edit-pdf', 'compress-image', 'resize-image'];

/** The order tools appear in on the homepage and in lists. Tools not named here follow, by name. */
export const toolOrder = ['pdf-studio', 'edit-pdf', 'merge-pdf', 'split-pdf', 'organize-pdf', 'delete-pdf-pages', 'add-pages-to-pdf', 'rotate-pdf', 'jpg-to-pdf', 'pdf-to-jpg', 'compress-pdf', 'redact-pdf', 'remove-pdf-metadata', 'protect-pdf', 'image-studio', 'remove-photo-location', 'blur-image', 'resize-image', 'passport-photo', 'compress-image', 'json-formatter', 'csv-to-json'];

export interface PlannedTool {
  name: string;
  family: Family;
  icon: IconName;
  blurb: string;
  formats: string[];
}

/**
 * Tools we intend to build. One listed here is shown as "Planned" and never gets a page or a link.
 * Empty since 8 December 2026: the owner asked for the site to show only tools that work.
 * "Mark up a screenshot" and "Find private details" stay in docs/ROADMAP.md.
 */
export const planned: PlannedTool[] = [];

/** Addresses that a tool may never take, because the site uses them. */
export const reservedSlugs = ['tools', 'apps', 'privacy', 'about', 'open-source', 'contribute', 'design', ...families.map((f) => f.hub), ...languages.map((l) => l.code)];
