// SPDX-License-Identifier: AGPL-3.0-or-later
// Scan to PDF's screen: the shared PDF screen in "from-images" mode, with the choice of a scanned look
// (grey at the start) and this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'from-images',
    scanLook: 'grey',
    name: t('Scan to PDF'),
    short: t('Scan'),
    dropTitle: t('Drop photos of your pages here'),
    touchTitle: t('Take or choose photos of your pages'),
    dropHint: t('One photo for each page, in any order. You can sort and turn them before the PDF is made.'),
    dropButton: t('Choose photos'),
  });
}
