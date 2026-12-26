// SPDX-License-Identifier: AGPL-3.0-or-later
// JPG to PDF's screen: the shared PDF screen, in "from-images" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';
import { t } from '@usethiskit/tool-sdk/i18n';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: 'from-images',
    name: t('JPG to PDF'),
    short: t('To PDF'),
    dropTitle: t('Drop pictures here'),
    touchTitle: t('Choose photos or scans'),
    dropHint: t('JPG, PNG or WebP. Each picture becomes one page.'),
    dropButton: t('Choose pictures'),
  });
}
