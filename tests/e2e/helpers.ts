// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared steps for the browser tests.
import { expect, type Download, type FrameLocator, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-ignore: a plain JavaScript module, shared with the screenshot tool
import { DIST, startServer } from '../../scripts/serve.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../..');
export const fixture = (name: string) => join(here, '../fixtures/out', name);

/** Changes a text file in place. */
export const edit = (file: string, change: (text: string) => string) => writeFileSync(file, change(readFileSync(file, 'utf8')));

/** Writes the offline worker of a built site again, as the last step of a build does (docs/SECURITY-MODEL.md#the-offline-copy). */
export const writeOfflineWorker = (dist: string) => void execFileSync(process.execPath, [join(repo, 'packages/tool-sdk/src/offline-build.mjs'), dist], { cwd: repo, stdio: 'pipe' });

/** A server that one test has to itself, so it can switch it off or change what it serves. */
export interface Site {
  origin: string;
  /** The folder being served. */
  dist: string;
  /** Every address asked of the server, in order. */
  asked: string[];
  /** Switches the server off at once. */
  stop(): Promise<void>;
  /** Writes the offline worker again, as a new build of the site would. */
  rebuild(): void;
  /** Stops the server and deletes the copy, if one was made. */
  remove(): Promise<void>;
}

/**
 * Starts a server for one test. With `change`, it serves a copy of the built
 * site from a folder of its own, which `change` may alter before the server starts.
 * `delay` holds chosen files back, in milliseconds, as a slow connection would.
 */
export async function startSite(change?: (dist: string) => void, delay?: (path: string) => number): Promise<Site> {
  let dist: string = DIST;
  let temp: string | null = null;
  if (change) {
    temp = mkdtempSync(join(tmpdir(), 'usethiskit-site-'));
    cpSync(DIST, temp, { recursive: true });
    dist = temp;
    change(dist);
  }
  const server = await startServer(0, '127.0.0.1', { dist, delay });
  let running = true;
  const stop = async () => {
    if (running) await server.stop();
    running = false;
  };
  return {
    origin: server.origin,
    dist,
    asked: server.asked,
    stop,
    rebuild: () => writeOfflineWorker(dist),
    remove: async () => {
      await stop();
      if (temp) rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

export interface PdfReport {
  needsPassword: boolean;
  pageCount: number;
  pages: { text: string; width: number; height: number; turn: number; notes: string[]; links: string[]; fields: number; pictures: number }[];
  bookmarks: string[];
  bytes: number;
  /** What the file says about itself outside its pages. Empty strings when it says nothing. */
  info: { title: string; author: string; creator: string; producer: string; created: string };
  /** True when the file carries the longer description some programs add. */
  description: boolean;
  attachments: string[];
}

/** Opens a result with the PDF engine, in its own process, and says what is in it. */
export function inspectPdf(path: string, password?: string): PdfReport {
  const args = [join(here, '../inspect.mjs'), 'pdf', path];
  if (password !== undefined) args.push(password);
  return JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8' }));
}
/** Where the coloured dots of one page of a PDF are, as parts of the page. `count` is 0 when the page is black, grey and white only. */
/** `tones` counts the dots of the page (drawn at twice its size in points) that are dark, light, or a grey in between. */
export function colourOnPage(path: string, page = 0): { count: number; x: number; y: number; w: number; h: number; pageWidth: number; pageHeight: number; tones: { dark: number; middle: number; light: number } } {
  return JSON.parse(execFileSync(process.execPath, [join(here, '../inspect.mjs'), 'colour', path, String(page)], { encoding: 'utf8' }));
}
export function inspectImage(path: string): { width: number; height: number; jpeg: boolean; png: boolean } {
  return JSON.parse(execFileSync(process.execPath, [join(here, '../inspect.mjs'), 'image', path], { encoding: 'utf8' }));
}

/**
 * Types a number into a number box. The test tool's own way of filling a box does not clear a number box
 * inside the sealed frame in Firefox (it adds to what is there), so the box is emptied first.
 */
export async function typeNumber(box: import('@playwright/test').Locator, value: number): Promise<void> {
  await box.evaluate((el) => {
    (el as HTMLInputElement).value = '';
  });
  await box.fill(String(value));
}

/**
 * Draws a box on a tool's box layer the way a finger does: down, across, up.
 * The corners are fractions of the layer. The events are made inside the page, because the
 * test tool cannot finish a real drag inside the sealed frame in Firefox.
 */
export async function drawBox(frame: FrameLocator, x0: number, y0: number, x1: number, y1: number): Promise<void> {
  await frame.locator('.boxlayer').evaluate((layer, [ax, ay, bx, by]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string, fx: number, fy: number) =>
      layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }));
    fire('pointerdown', ax, ay);
    fire('pointermove', (ax + bx) / 2, (ay + by) / 2);
    fire('pointermove', bx, by);
    fire('pointerup', bx, by);
  }, [x0, y0, x1, y1]);
}

/** The dots of a saved picture, decoded in a separate process. `n` is the number of values per dot. */
export function readPixels(path: string): { width: number; height: number; n: number; data: Buffer } {
  const report = JSON.parse(execFileSync(process.execPath, [join(here, '../inspect.mjs'), 'pixels', path], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));
  return { width: report.width, height: report.height, n: report.n, data: Buffer.from(report.b64, 'base64') };
}

/** The names and contents of the files in a ZIP made by a tool (stored without compression). */
export function readZip(path: string): { name: string; bytes: Buffer }[] {
  const data = readFileSync(path);
  const out: { name: string; bytes: Buffer }[] = [];
  let at = 0;
  while (at + 30 <= data.length && data.readUInt32LE(at) === 0x04034b50) {
    const size = data.readUInt32LE(at + 18);
    const nameLength = data.readUInt16LE(at + 26);
    const extraLength = data.readUInt16LE(at + 28);
    const name = data.subarray(at + 30, at + 30 + nameLength).toString('utf8');
    const start = at + 30 + nameLength + extraLength;
    out.push({ name, bytes: data.subarray(start, start + size) });
    at = start + size;
  }
  return out;
}

/** The finished tools, and every page a visitor can open. */
export const TOOLS = ['pdf-studio', 'edit-pdf', 'sign-pdf', 'merge-pdf', 'split-pdf', 'organize-pdf', 'delete-pdf-pages', 'add-pages-to-pdf', 'rotate-pdf', 'jpg-to-pdf', 'scan-to-pdf', 'pdf-to-jpg', 'pdf-to-text', 'compress-pdf', 'redact-pdf', 'remove-pdf-metadata', 'protect-pdf', 'unlock-pdf', 'watermark-pdf', 'image-studio', 'remove-photo-location', 'blur-image', 'crop-image', 'resize-image', 'passport-photo', 'compress-image', 'heic-to-jpg', 'convert-image', 'json-formatter', 'csv-to-json', 'password-generator'];
export const PAGES = ['/', '/tools/', '/pdf-tools/', '/image-tools/', '/data-tools/', '/privacy/', '/open-source/', ...TOOLS.map((id) => `/${id}/`)];

/**
 * Opens a tool page and waits until its sealed frame is ready to use.
 * `origin` is for the tests that run a server of their own.
 */
export async function openTool(page: Page, id: string, origin = ''): Promise<FrameLocator> {
  await page.goto(`${origin}/${id}/`);
  await expect(page.locator('.toolframe.is-ready')).toBeVisible();
  const frame = page.frameLocator('iframe.toolframe__frame');
  await expect(frame.locator('.work')).toBeVisible();
  return frame;
}

const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', json: 'application/json', txt: 'text/plain', csv: 'text/csv' };

/**
 * Gives files to the tool the way "Choose files" does.
 *
 * In Firefox, Playwright cannot fill a file box that sits inside the sealed
 * frame (the call never returns). There the files are put into the same box by
 * script and the same "change" event is sent. The real Firefox file window is
 * checked separately, by the test that only opens it.
 */
export async function chooseFiles(frame: FrameLocator, names: string[], which: number | string = 0): Promise<void> {
  // `which` is the position of the file box in the tool, or a selector for the part of the screen it is in.
  const input = typeof which === 'string' ? frame.locator(`${which} input[type=file]`).first() : frame.locator('input[type=file]').nth(which);
  const browser = frame.owner().page().context().browser()?.browserType().name();
  if (browser !== 'firefox') {
    await input.setInputFiles(names.map(fixture));
    return;
  }
  const payload = names.map((name) => ({ name, type: TYPES[name.slice(name.lastIndexOf('.') + 1)] ?? '', b64: readFileSync(fixture(name)).toString('base64') }));
  await input.evaluate((element, files) => {
    const transfer = new DataTransfer();
    for (const f of files) transfer.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    (element as HTMLInputElement).files = transfer.files;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, payload);
}

/** Presses something that saves a file, and returns where the browser put it. */
export async function saved(page: Page, press: () => Promise<unknown>): Promise<{ path: string; name: string; download: Download }> {
  const [download] = await Promise.all([page.waitForEvent('download'), press()]);
  const path = await download.path();
  return { path, name: download.suggestedFilename(), download };
}

/**
 * True when a PDF tool shows its phone editor (docs/DESIGN.md): the dark screen with Save on top. Told by the window's
 * width, as the tools do, and then waited for: the editor is out of sight for a moment while it takes its height.
 */
export async function inPhoneEditor(frame: FrameLocator): Promise<boolean> {
  const narrow = await frame.locator('html').evaluate(() => !matchMedia('(min-width: 64rem)').matches);
  if (narrow) await expect(frame.locator('.pp__save')).toBeVisible();
  return narrow;
}

/**
 * Makes a PDF tool's result and downloads it. On a computer: the tool's main button, then Download. In the phone
 * editor (docs/DESIGN.md): one press on Save, once the file has been made ahead of the press.
 */
export async function makeAndSave(page: Page, frame: FrameLocator, main: string | RegExp, download: string | RegExp = 'Download'): Promise<{ path: string; name: string; download: Download }> {
  const save = frame.locator('.pp__save');
  if (await inPhoneEditor(frame)) {
    await expect(save).toHaveAttribute('data-ready', 'true');
    return saved(page, () => save.click());
  }
  await frame.getByRole('button', { name: main }).click();
  return saved(page, () => frame.getByRole('button', { name: download, exact: true }).click());
}

/**
 * Records every request the page makes from now on. Tools must work without
 * any: the files stay on the device. blob: and data: addresses are local.
 */
export function watchNetwork(page: Page): { requests: string[] } {
  const log = { requests: [] as string[] };
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('blob:') && !url.startsWith('data:')) log.requests.push(`${request.method()} ${url}`);
  });
  return log;
}

/** Problems the browser reported while the test ran. A clean run has none. */
export function watchProblems(page: Page): { list: string[] } {
  const log = { list: [] as string[] };
  page.on('console', (message) => {
    if (message.type() === 'error') log.list.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => log.list.push(`error: ${error.message}`));
  return log;
}

/**
 * Waits until a tool page has received its whole engine. A test that leaves the page sooner cancels that
 * transfer. When the offline copy was answering it, Firefox then reports "A ServiceWorker intercepted the
 * request and encountered an unexpected error" in the console, although nothing failed: the page asked for
 * the cancel by leaving (docs/SECURITY-MODEL.md#the-offline-copy). A visitor may leave that way; a test that checks the
 * console waits, so that it sees only real problems.
 */
export async function engineArrived(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByType('resource').some((entry) => entry.name.includes('/_engine/') && (entry as PerformanceResourceTiming).responseEnd > 0)), {
      message: 'the tool page received its engine',
    })
    .toBe(true);
}

/** Waits until the page says this browser holds a complete offline copy of the site (docs/SECURITY-MODEL.md#the-offline-copy). */
export async function offlineReady(page: Page): Promise<void> {
  await expect(page.locator('[data-offline-ready]'), 'the "ready offline" note').toBeVisible({ timeout: 60_000 });
}

/** The addresses in the offline copy, as the site's own page sees them. */
export function offlineCopy(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) {
      if (!name.startsWith('usethiskit-site-')) continue;
      for (const request of await (await caches.open(name)).keys()) out.push(`${name} ${new URL(request.url).pathname}`);
    }
    return out.sort();
  });
}

/** Takes one file out of a ZIP a tool made, so it can be inspected like any other result. */
export function unpack(testInfo: TestInfo, entry: { name: string; bytes: Buffer }): string {
  const path = testInfo.outputPath(entry.name);
  writeFileSync(path, entry.bytes);
  return path;
}

/** The labels under the page cards, in the order shown. */
export const pageLabels = (frame: FrameLocator) => frame.locator('.pagecard__label');

// ---------- the phone editor of the single-job picture tools (packages/tool-sdk/src/phoneeditor.ts) ----------
// On a phone, once a picture is chosen, those tools show only their phone editor: the page's own buttons are covered.
// These helpers do a job through whichever of the two shows.

/**
 * True once a tool's phone editor shows (a phone, with a picture). Told by the window's width and by the editor being
 * switched on, and then waited for: the editor is out of sight for a moment while it takes its height.
 */
export async function phoneEditor(frame: FrameLocator): Promise<boolean> {
  const on = await frame.locator('html').evaluate(() => {
    const editor = document.querySelector<HTMLElement>('.pe');
    return !matchMedia('(min-width: 64rem)').matches && !!editor && !editor.hidden;
  });
  if (on) await expect(frame.locator('.pe')).toBeVisible();
  return on;
}

/** Leaves the phone editor's Save bar, if it shows. */
async function leaveSaveBar(frame: FrameLocator) {
  const back = frame.locator('.studio__opt[data-opt="save-back"]');
  if (await back.isVisible()) await back.click();
}

/**
 * Image Studio's Save on a phone. One press saves the file when it is ready (the common way). Pressed just as the
 * picture changed, Save says "Preparing…" and then offers a bright Download, or, where the browser still counts the
 * press, saves by itself: either is accepted here, and the download is returned.
 */
export async function studioSave(frame: FrameLocator): Promise<Download> {
  const page = frame.owner().page();
  await expect(frame.locator('.studio__savetop')).toHaveAttribute('data-ready', 'true');
  const made = page.waitForEvent('download');
  await frame.locator('.studio__savetop').click();
  const offered = frame.locator('.studio__opt[data-opt="download"].is-primary:not(:disabled)');
  const first = await Promise.race([made.then(() => 'saved'), offered.waitFor({ timeout: 30_000 }).then(() => 'offered', () => 'none')]);
  if (first === 'offered') await offered.click();
  return made;
}

/** On a phone: one press on the editor's Save, once the file it saves is made (Save carries data-ready then). It saves at once. */
export async function phoneSave(page: Page, frame: FrameLocator) {
  await expect(frame.locator('.pe__save')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  return saved(page, () => frame.locator('.pe__save').click());
}

/** Downloads one picture by the name it is saved as: its row's button, or, on a phone, one press on Save for that picture. */
export async function downloadPicture(page: Page, frame: FrameLocator, name: string) {
  if (!(await phoneEditor(frame))) return saved(page, () => frame.locator('.picrow').getByRole('button', { name: `Download ${name}`, exact: true }).click());
  // The picture is turned to with the one after until Save saves it.
  for (let i = 0; i < 8; i++) {
    await leaveSaveBar(frame);
    const file = await phoneSave(page, frame);
    if (file.name === name) return file;
    await leaveSaveBar(frame);
    const after = frame.getByRole('button', { name: 'The picture after' });
    if (!(await after.isVisible())) throw new Error(`Save saved ${file.name}, not ${name}`);
    if (await after.isDisabled()) await frame.getByRole('button', { name: 'The picture before' }).click();
    else await after.click();
  }
  throw new Error(`No picture was saved as ${name}`);
}

/** Downloads all as one ZIP: the page's button, or All in the phone's Save bar. */
export async function downloadAllPictures(page: Page, frame: FrameLocator) {
  if (!(await phoneEditor(frame))) return saved(page, () => frame.getByRole('button', { name: 'Download all' }).click());
  await leaveSaveBar(frame);
  await phoneSave(page, frame);
  return saved(page, () => frame.locator('.studio__opt[data-opt="all"]').click());
}

/** A kind of picture to save (JPG, PNG, WebP): the page's buttons, or the phone editor's bar. */
export async function pickKind(frame: FrameLocator, word: 'JPG' | 'PNG' | 'WebP') {
  if (!(await phoneEditor(frame))) return frame.getByRole('group', { name: 'Kind of picture to save' }).getByRole('button', { name: word, exact: true }).click();
  await leaveSaveBar(frame);
  await frame.locator('.pe__opts').getByRole('button', { name: word, exact: true }).click();
}

/** The quality slider, shown: the page's, or the phone editor's, opened with Quality in its bar. */
export async function qualitySlider(frame: FrameLocator) {
  if (!(await phoneEditor(frame))) return frame.getByLabel('Quality');
  await leaveSaveBar(frame);
  const slider = frame.locator('#pe-step');
  if (!(await slider.isVisible())) await frame.locator('.studio__opt[data-opt="quality"]').click();
  return slider;
}

/** The quality slider wherever it is, without opening it: for checking that it is not offered. */
export const anyQualitySlider = (frame: FrameLocator) => frame.locator('#pic-step:visible, #pe-step:visible');

/** Starts again with no pictures: the page's Start again, or Back on a phone. */
export async function startAgainPictures(frame: FrameLocator) {
  if (!(await phoneEditor(frame))) return frame.getByRole('button', { name: 'Start again' }).click();
  await leaveSaveBar(frame);
  await frame.getByRole('button', { name: 'Close the editor' }).click();
}

/** The button of a kind of picture, to see whether it is chosen: the page's, or the phone editor's bar. */
export const kindButton = (frame: FrameLocator, word: 'JPG' | 'PNG' | 'WebP') =>
  frame.locator('[role="group"][aria-label="Kind of picture to save"]:visible, .pe__opts:visible').getByRole('button', { name: word, exact: true });
