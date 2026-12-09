// SPDX-License-Identifier: AGPL-3.0-or-later
// Lets people install UseThisKit from the browser (docs/ARCHITECTURE.md#apps-later).
import type { APIRoute } from 'astro';
import { site } from '../site';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      name: 'UseThisKit',
      short_name: 'UseThisKit',
      description: site.tagline,
      id: '/',
      // The installed site opens on its tools, as a folder of apps does.
      start_url: '/apps/',
      scope: '/',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#ffffff',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    }),
    { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' } },
  );
