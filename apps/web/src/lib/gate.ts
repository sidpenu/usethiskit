// SPDX-License-Identifier: AGPL-3.0-or-later
// The index gate (docs/SEARCH-GUIDE.md). A tool page may be indexed by search
// engines only when its content is complete and is its own. A page that fails
// is still built, but carries "noindex" and stays out of the sitemap.
import { tools, type Tool } from './tools';

export interface GateResult {
  indexable: boolean;
  /** Why the page is held back. Empty when it passes. */
  reasons: string[];
}

const MIN_BODY_WORDS = 110;
const MAX_SIMILARITY = 0.5;

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

function shingles(text: string): Set<string> {
  const w = words(text);
  const set = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) set.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return set;
}

function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const s of a) if (b.has(s)) shared++;
  return shared / (a.size + b.size - shared);
}

const fullText = (t: Tool) => [t.bodyText, ...(t.content?.steps ?? []).map((s) => `${s.title} ${s.text}`), ...(t.content?.goodToKnow ?? []), ...(t.content?.questions ?? []).map((q) => `${q.q} ${q.a}`)].join(' ');

const shingleSets = new Map(tools.map((t) => [t.id, shingles(fullText(t))]));

function evaluate(tool: Tool): GateResult {
  const reasons: string[] = [];
  const c = tool.content;
  if (!c) reasons.push('content.md is missing');
  else {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(c.updated ?? ''))) reasons.push('content.md has no "updated" date');
    if ((c.steps ?? []).length < 3) reasons.push('fewer than three how-to steps');
    if ((c.goodToKnow ?? []).length < 2) reasons.push('fewer than two "good to know" points');
    if ((c.questions ?? []).length < 3) reasons.push('fewer than three questions');
    const count = words(tool.bodyText).length;
    if (count < MIN_BODY_WORDS) reasons.push(`body text has ${count} words, needs ${MIN_BODY_WORDS}`);
  }
  for (const other of tools) {
    if (other.id === tool.id) continue;
    if (other.manifest.title === tool.manifest.title) reasons.push(`same title as ${other.id}`);
    if (other.manifest.description === tool.manifest.description) reasons.push(`same description as ${other.id}`);
    const score = similarity(shingleSets.get(tool.id)!, shingleSets.get(other.id)!);
    if (score > MAX_SIMILARITY) reasons.push(`text is ${Math.round(score * 100)}% the same as ${other.id}`);
  }
  if (tool.manifest.title.length > 62) reasons.push(`title is ${tool.manifest.title.length} characters, keep it to 62`);
  if (tool.manifest.description.length < 70 || tool.manifest.description.length > 165) reasons.push(`description is ${tool.manifest.description.length} characters, aim for 70 to 165`);
  return { indexable: reasons.length === 0, reasons };
}

const results = new Map(tools.map((t) => [t.id, evaluate(t)]));
export const gate = (id: string): GateResult => results.get(id) ?? { indexable: false, reasons: ['not a finished tool'] };

let reported = false;
/** Prints the gate's verdicts once per build. */
export function reportGate(): void {
  if (reported) return;
  reported = true;
  for (const t of tools) {
    const r = gate(t.id);
    console.log(`  index gate  ${t.id.padEnd(20)} ${r.indexable ? 'indexable' : 'NOINDEX: ' + r.reasons.join('; ')}`);
  }
}

/**
 * The gate for a tool's page in another language (docs/ARCHITECTURE.md#languages). Its words must be complete in their
 * own right: the same how-to, questions and limits as the English page, and a title and description of
 * a length search engines show. Japanese packs more into each character, so its limits are halved.
 * The language's own "checked by a person" switch is applied by Base.astro on top of this.
 */
export function translatedGate(tool: Tool): GateResult {
  const reasons: string[] = [];
  const c = tool.content;
  if (!c) reasons.push(`content.${tool.lang}.md is missing`);
  else {
    if ((c.steps ?? []).length < 3) reasons.push('fewer than three how-to steps');
    if ((c.goodToKnow ?? []).length < 2) reasons.push('fewer than two "good to know" points');
    if ((c.questions ?? []).length < 3) reasons.push('fewer than three questions');
    if (!c.tested) reasons.push('no "tested" line');
  }
  const scale = tool.lang === 'ja' ? 0.5 : 1;
  const { title, description } = tool.manifest;
  if (title.length > 62 * scale) reasons.push(`title is ${title.length} characters, keep it to ${62 * scale}`);
  if (description.length < 70 * scale || description.length > 165 * scale) reasons.push(`description is ${description.length} characters, aim for ${70 * scale} to ${165 * scale}`);
  return { indexable: reasons.length === 0, reasons };
}
