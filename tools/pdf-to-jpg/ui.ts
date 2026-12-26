// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF to JPG's screen: the shared PDF screen, in "to-images" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'to-images',
    name: t('PDF to JPG'),
    short: t('To JPG'),
    dropTitle: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    dropHint: t('Each page you select becomes one picture.'),
    dropButton: t('Choose a PDF'),
  });
}
