// SPDX-License-Identifier: AGPL-3.0-or-later
// Compress Image's screen: the shared picture screen, set to make files smaller.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountImageTool } from '@usethiskit/tool-sdk/imagetool';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

export function mount(ctx: FrameContext): void {
  mountImageTool(ctx, { mode: 'compress', shortName: t('Compress'), name: t('Compress Image'), accepts: manifest.accepts, dropHint: t('JPG, PNG or WebP. Move one slider and see how small each picture gets.') });
}
