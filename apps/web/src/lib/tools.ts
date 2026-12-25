// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything the site knows about its tools, read once at build time:
// the built frames (generated/tools.json) and each tool's content.md.
import type { FrameSeal } from '@usethiskit/tool-sdk/policy';
import type { ToolManifest } from '@usethiskit/tool-sdk/manifest';
import type { ToolSpec } from '@usethiskit/tool-sdk/shell';
import type { IconName } from '@usethiskit/ui/icons';
import built from '../generated/tools.json';
import { DEFAULT_LANGUAGE, languages, localPath } from '../languages';
import { families, reservedSlugs, toolOrder } from '../site';

export interface ToolContent {
  /** ISO date the tool or its page last truly changed. */
  updated: string;
  steps: { title: string; text: string }[];
  goodToKnow: string[];
  questions: { q: string; a: string }[];
  /** What was actually tested, in one or two sentences. Shown on the page. */
  tested?: string;
}

/** One tool's frame in one language (packages/tool-sdk/src/build.mjs). */
interface BuiltFrame {
  frame: string;
  frameBytes: number;
  seal: FrameSeal;
}

interface BuiltTool extends BuiltFrame {
  manifest: ToolManifest;
  assets: { name: string; url: string; bytes: number; onDemand?: boolean; sha256?: string }[];
  /** The same frame in other languages, with the tool's own words in that language (docs/ARCHITECTURE.md#languages). */
  languages?: Record<string, BuiltFrame>;
  /** The tool's own words in each language that has some, whether or not it has a page there. */
  words?: Record<string, Record<string, string>>;
}

interface ContentModule {
  frontmatter: ToolContent;
  Content: any;
  rawContent(): string;
}

const contentModules = import.meta.glob<ContentModule>('../../../../tools/*/content*.md', { eager: true });
/** A tool's page text in one language: content.md in English, content.<code>.md in another. */
const contentOf = (id: string, lang = DEFAULT_LANGUAGE): ContentModule | undefined => {
  const file = lang === DEFAULT_LANGUAGE ? 'content.md' : `content.${lang}.md`;
  return Object.entries(contentModules).find(([path]) => path.endsWith(`/tools/${id}/${file}`))?.[1];
};

export interface Tool extends BuiltTool {
  id: string;
  icon: IconName;
  href: string;
  content: ToolContent | null;
  Body: any;
  bodyText: string;
  spec: ToolSpec;
  /** The language of this view of the tool. */
  lang: string;
  /** True when the tool has a page in `lang`. When false, `href` is the English page. */
  hasPage: boolean;
  /** The languages that have a page for this tool, English first. */
  pageLanguages: string[];
}

const rank = (id: string) => {
  const i = toolOrder.indexOf(id);
  return i === -1 ? toolOrder.length : i;
};

/** The fields of a manifest that people read, and so are translated. */
const WORDS = ['name', 'blurb', 'title', 'description', 'heading', 'lead'] as const;

/** One tool as seen in one language. Without a page in that language, it keeps English words where it has none and links to the English page. */
function view(b: BuiltTool, lang: string): Tool {
  const own = lang === DEFAULT_LANGUAGE ? undefined : b.languages?.[lang];
  const strings = lang === DEFAULT_LANGUAGE ? {} : (b.words?.[lang] ?? {});
  const manifest = { ...b.manifest };
  for (const field of WORDS) manifest[field] = strings[b.manifest[field]] || b.manifest[field];
  const hasPage = lang === DEFAULT_LANGUAGE || !!own;
  const mod = hasPage ? contentOf(b.manifest.id, lang) : undefined;
  const frame = own ?? b;
  return {
    ...b,
    ...frame,
    manifest,
    id: b.manifest.id,
    icon: b.manifest.icon as IconName,
    href: localPath(hasPage ? lang : DEFAULT_LANGUAGE, `/${b.manifest.id}/`),
    content: mod ? mod.frontmatter : null,
    Body: mod ? mod.Content : null,
    bodyText: mod ? mod.rawContent() : '',
    spec: {
      id: b.manifest.id,
      name: manifest.name,
      frame: frame.frame,
      assets: b.assets.map((a) => (a.onDemand ? { name: a.name, url: a.url, onDemand: true, sha256: a.sha256, bytes: a.bytes } : { name: a.name, url: a.url, bytes: a.bytes })),
      saves: b.manifest.produces.flatMap((k) => k.ext),
      ...(b.manifest.phoneEditor ? { phoneEditor: true } : {}),
    },
    lang,
    hasPage,
    pageLanguages: [DEFAULT_LANGUAGE, ...Object.keys(b.languages ?? {})],
  };
}

const sorted = (list: BuiltTool[]) => list.sort((a, b) => rank(a.manifest.id) - rank(b.manifest.id) || a.manifest.name.localeCompare(b.manifest.name));
const builtTools = sorted(Object.values(built as unknown as Record<string, BuiltTool>));
const all: Tool[] = builtTools.map((b) => view(b, DEFAULT_LANGUAGE));

for (const t of all) {
  if (reservedSlugs.includes(t.id)) throw new Error(`Tool id "${t.id}" collides with a site page. Choose another.`);
}

/** Finished tools, in display order. Only these get pages. */
export const tools = all.filter((t) => t.manifest.status === 'ready');
/** Test-only tools, present only in test builds. */
export const testTools = all.filter((t) => t.manifest.status === 'test');

export const toolById = (id: string) => all.find((t) => t.id === id);
export const toolsIn = (family: string) => tools.filter((t) => t.manifest.family === family);
export const familiesWithTools = families.filter((f) => toolsIn(f.id).length > 0);
export const familyOf = (tool: Tool) => families.find((f) => f.id === tool.manifest.family)!;

/** Finished tools as seen in one language, in display order. Each links to its page in that language, or to the English page. */
const byLanguage = new Map(languages.map((l) => [l.code, builtTools.filter((b) => b.manifest.status === 'ready').map((b) => view(b, l.code))]));
export const toolsFor = (lang: string): Tool[] => byLanguage.get(lang) ?? tools;
export const toolsInFor = (lang: string, family: string) => toolsFor(lang).filter((t) => t.manifest.family === family);
export const toolByIdFor = (lang: string, id: string) => toolsFor(lang).find((t) => t.id === id);

/** What the homepage needs to send a dropped file to the right tool. */
export const routingFor = (lang: string) => toolsFor(lang).map((t) => ({ id: t.id, href: t.href, name: t.manifest.name, blurb: t.manifest.blurb, family: t.manifest.family, accepts: t.manifest.accepts }));
export const routing = routingFor(DEFAULT_LANGUAGE);
