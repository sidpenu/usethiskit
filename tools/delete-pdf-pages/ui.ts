// SPDX-License-Identifier: AGPL-3.0-or-later
// Delete PDF Pages's screen: the shared PDF screen, in "delete" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'delete',
    name: t('Delete PDF Pages'),
    short: t('Delete pages'),
    dropTitle: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    dropHint: t('You will see every page and tap the ones to remove.'),
    dropButton: t('Choose a PDF'),
  });
}
