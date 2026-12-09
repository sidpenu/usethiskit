// SPDX-License-Identifier: AGPL-3.0-or-later
// Temporary tool list for the visual directions. In Phase 4 this is generated
// from each tool's manifest in tools/<id>/manifest.ts.
import type { IconName } from '@usethiskit/ui/icons';

export type Family = 'pdf' | 'image' | 'data' | 'text' | 'file' | 'safe';

export interface FamilyInfo {
  id: Family;
  name: string;
  blurb: string;
  icon: IconName;
}

export interface ToolInfo {
  id: string;
  name: string;
  family: Family;
  icon: IconName;
  blurb: string;
  formats: string[];
  /** "ready" tools get a page. "planned" tools are listed but never linked. */
  status: 'ready' | 'planned';
}

export const families: FamilyInfo[] = [
  { id: 'pdf', name: 'PDF', blurb: 'Merge, split and tidy documents', icon: 'file-pdf' },
  { id: 'image', name: 'Images', blurb: 'Shrink, resize and clean photos', icon: 'image' },
  { id: 'data', name: 'Data', blurb: 'Format and convert JSON and CSV', icon: 'brackets-curly' },
];

export const tools: ToolInfo[] = [
  { id: 'merge-pdf', name: 'Merge PDF', family: 'pdf', icon: 'arrows-merge', blurb: 'Combine several PDFs into one file, in your order.', formats: ['PDF'], status: 'ready' },
  { id: 'json-formatter', name: 'JSON Formatter', family: 'data', icon: 'brackets-curly', blurb: 'Format, check and minify JSON without changing your numbers.', formats: ['JSON'], status: 'ready' },
  { id: 'split-pdf', name: 'Split PDF', family: 'pdf', icon: 'scissors', blurb: 'Pull pages out into separate files.', formats: ['PDF'], status: 'planned' },
  { id: 'compress-image', name: 'Compress image', family: 'image', icon: 'arrows-in-simple', blurb: 'Make photos smaller with no visible loss.', formats: ['JPG', 'PNG', 'WebP'], status: 'planned' },
  { id: 'resize-image', name: 'Resize image', family: 'image', icon: 'frame-corners', blurb: 'Set exact pixel sizes for one photo or many.', formats: ['JPG', 'PNG', 'WebP'], status: 'planned' },
  { id: 'images-to-pdf', name: 'Images to PDF', family: 'pdf', icon: 'images', blurb: 'Turn photos and scans into one PDF.', formats: ['JPG', 'PNG'], status: 'planned' },
  { id: 'remove-photo-location', name: 'Remove photo location', family: 'image', icon: 'map-pin-line', blurb: 'Strip GPS and camera details before you share.', formats: ['JPG'], status: 'planned' },
  { id: 'csv-to-json', name: 'CSV to JSON', family: 'data', icon: 'table', blurb: 'Convert spreadsheets to JSON and back.', formats: ['CSV', 'JSON'], status: 'planned' },
];

export const byFamily = (id: Family) => tools.filter((t) => t.family === id);
