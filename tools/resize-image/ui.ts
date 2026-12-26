// SPDX-License-Identifier: AGPL-3.0-or-later
// Resize Image's screen: the shared picture screen, set to change sizes.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountImageTool } from '@usethiskit/tool-sdk/imagetool';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

export function mount(ctx: FrameContext): void {
  mountImageTool(ctx, { mode: 'resize', shortName: t('Resize'), name: t('Resize Image'), accepts: manifest.accepts, dropHint: t('JPG, PNG or WebP. Set the size once, and every picture is made to fit it.') });
}
