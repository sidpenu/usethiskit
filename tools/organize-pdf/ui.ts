// SPDX-License-Identifier: AGPL-3.0-or-later
// Organize PDF's screen: the shared PDF screen, in "organize" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'organize',
    name: t('Organize PDF'),
    short: t('Organize'),
    dropTitle: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF to organize'),
    dropHint: t('Every page appears as a small picture you can move, turn or remove.'),
    dropButton: t('Choose PDF files'),
  });
}
