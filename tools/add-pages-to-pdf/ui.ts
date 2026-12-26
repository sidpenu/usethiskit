// SPDX-License-Identifier: AGPL-3.0-or-later
// Add Pages to PDF's screen: the shared PDF screen, in "insert" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'insert',
    name: t('Add Pages to PDF'),
    short: t('Add pages'),
    dropTitle: t('Drop the PDF you want to add pages to'),
    touchTitle: t('Choose the PDF to add pages to'),
    dropHint: t('Next, you choose where the new pages go.'),
    dropButton: t('Choose a PDF'),
  });
}
