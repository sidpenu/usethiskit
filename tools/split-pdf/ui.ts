// SPDX-License-Identifier: AGPL-3.0-or-later
// Split PDF's screen: the shared PDF screen, in "extract" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'extract',
    name: t('Split PDF'),
    short: t('Split'),
    dropTitle: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF to split'),
    dropHint: t('Pick pages to pull out, or split the whole file into parts.'),
    dropButton: t('Choose a PDF'),
  });
}
