// SPDX-License-Identifier: AGPL-3.0-or-later
import type { APIRoute } from 'astro';
import { site } from '../site';

// Tool frames and engine files are not pages. They also carry a noindex header.
export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\nDisallow: /_tool/\nDisallow: /_engine/\n\nSitemap: ${site.url}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
