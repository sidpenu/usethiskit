// SPDX-License-Identifier: AGPL-3.0-or-later
// Rotate PDF's screen: the shared PDF screen, in "rotate" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'rotate',
    name: t('Rotate PDF'),
    short: t('Rotate'),
    dropTitle: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF to rotate'),
    dropHint: t('Tap any page to turn it a quarter turn.'),
    dropButton: t('Choose a PDF'),
  });
}
