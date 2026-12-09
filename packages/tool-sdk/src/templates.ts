// SPDX-License-Identifier: AGPL-3.0-or-later
// The ready-made sizes offered by Resize Image. Every number was read on the platform's own help page,
// whose address and the date it was read are written next to it. A size that could not be confirmed
// there is left out (for example a profile picture size: YouTube's and LinkedIn's help pages did not
// show one when checked on 7 December 2026).

import { msg } from './i18n-core.ts';

/** The names of the groups in the list, marked for translation (docs/ARCHITECTURE.md#languages). */
export const TEMPLATE_GROUPS = [msg('Social'), msg('Screens')];

export interface Template {
  id: string;
  /** What the person sees in the list. */
  label: string;
  group: 'Social' | 'Screens';
  width: number;
  height: number;
  /** Where the size comes from. Not shown on the screen. */
  source: string;
}

export const TEMPLATES: Template[] = [
  // help.instagram.com/1631821640426723, read 7 December 2026: photos are kept "up to a width of 1080 pixels"
  // with an aspect ratio "between 1.91:1 and 3:4", that is 1080 wide and 566 to 1440 high.
  { id: 'instagram-square', label: msg('Instagram square'), group: 'Social', width: 1080, height: 1080, source: 'https://help.instagram.com/1631821640426723' },
  // Same page: 3:4 is the tallest shape Instagram keeps, 1080 by 1440.
  { id: 'instagram-portrait', label: msg('Instagram tall'), group: 'Social', width: 1080, height: 1440, source: 'https://help.instagram.com/1631821640426723' },
  // facebook.com/business/ads-guide/image/instagram-story, read 7 December 2026: "Ratio: 9:16",
  // "Resolution: 1440 x 2560 pixels". (Meta's own guide for Stories. It does not give 1080 by 1920.)
  { id: 'story', label: msg('Story'), group: 'Social', width: 1440, height: 2560, source: 'https://www.facebook.com/business/ads-guide/image/instagram-story' },
  // support.google.com/youtube/answer/72431, read 7 December 2026: "a resolution of 3840 x 2160 pixels for videos",
  // "an aspect ratio of 16:9", "a minimum width of 640 pixels".
  { id: 'youtube-thumbnail', label: msg('YouTube thumbnail'), group: 'Social', width: 3840, height: 2160, source: 'https://support.google.com/youtube/answer/72431' },
  // support.google.com/youtube/answer/6375112, read 7 December 2026: "720p (HD): 1280x720", "1080p (HD): 1920x1080".
  { id: 'hd', label: msg('HD screen'), group: 'Screens', width: 1280, height: 720, source: 'https://support.google.com/youtube/answer/6375112' },
  { id: 'full-hd', label: msg('Full HD screen'), group: 'Screens', width: 1920, height: 1080, source: 'https://support.google.com/youtube/answer/6375112' },
];
