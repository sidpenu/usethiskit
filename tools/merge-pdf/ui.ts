// SPDX-License-Identifier: AGPL-3.0-or-later
// Merge PDF's screen: the shared PDF screen, in "merge" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'merge',
    name: t('Merge PDF'),
    short: t('Merge'),
    dropTitle: t('Drop PDF files here'),
    touchTitle: t('Choose the PDFs to join'),
    dropHint: t('Add two or more. You can change their order before merging.'),
    dropButton: t('Choose PDF files'),
  });
}
