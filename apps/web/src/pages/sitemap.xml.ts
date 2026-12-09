// SPDX-License-Identifier: AGPL-3.0-or-later
// Lists only the pages search engines may index: site pages, hubs, and tools
// that passed the index gate (docs/SEARCH-GUIDE.md). A language other than English
// is listed only once a person has checked it (docs/ARCHITECTURE.md#languages).
import type { APIRoute } from 'astro';
import { gate, translatedGate } from '../lib/gate';
import { builtLanguages, localPath } from '../languages';
import { familiesWithTools, toolsFor } from '../lib/tools';
import { site } from '../site';

export const GET: APIRoute = () => {
  const entries: { path: string; lastmod?: string }[] = [];
  for (const language of builtLanguages.filter((l) => l.checked)) {
    const at = (path: string) => localPath(language.code, path);
    const english = language.code === 'en';
    entries.push(
      { path: at('/') },
      { path: at('/tools/') },
      ...familiesWithTools.map((f) => ({ path: at(`/${f.hub}/`) })),
      ...toolsFor(language.code)
        .filter((t) => t.hasPage && gate(t.id).indexable && (english || translatedGate(t).indexable))
        .map((t) => ({ path: t.href, lastmod: t.content?.updated ? String(t.content.updated).slice(0, 10) : undefined })),
      { path: at('/privacy/') },
      { path: at('/open-source/') },
    );
  }
  const body =
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    entries.map((e) => `  <url><loc>${site.url}${e.path}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`).join('\n') +
    `\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
