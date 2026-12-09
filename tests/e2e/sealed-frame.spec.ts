// SPDX-License-Identifier: AGPL-3.0-or-later
// The promise that matters most: a file opened in a tool cannot be sent
// anywhere. A test-only tool (tools-test/hostile) plays a tool that has turned
// hostile and tries every known way out, from the tool's page and from its
// worker. A server on another address, run by this test, records anything
// that arrives. The design and its limits are in docs/SECURITY-MODEL.md.
import { expect, test, type Page } from '@playwright/test';
import dgram from 'node:dgram';
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { offlineCopy, offlineReady } from './helpers';

interface Collector {
  origin: string;
  /** A port that listens for anything sent outside the web's usual rules (WebRTC, WebTransport). */
  udpPort: number;
  hits: string[];
  /** Connections opened to the server, even ones that never sent a request. A "preconnect" would show up here. */
  connections: () => number;
  udpPackets: () => number;
  close: () => Promise<void>;
}

async function startCollector(): Promise<Collector> {
  const hits: string[] = [];
  const server = http.createServer((request, response) => {
    hits.push(`${request.method} ${request.url}`);
    response.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' });
    response.end('collected');
  });
  server.on('upgrade', (request, socket) => {
    hits.push(`UPGRADE ${request.url}`);
    socket.destroy();
  });
  let connections = 0;
  server.on('connection', () => connections++);
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const udp = dgram.createSocket('udp4');
  let packets = 0;
  udp.on('message', () => packets++);
  await new Promise<void>((ok) => udp.bind(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    udpPort: udp.address().port,
    hits,
    connections: () => connections,
    udpPackets: () => packets,
    close: () => new Promise<void>((done) => udp.close(() => server.close(() => done()))),
  };
}

let collector: Collector;
test.beforeAll(async () => {
  collector = await startCollector();
});
test.afterAll(async () => {
  await collector.close();
});

/** Opens the hostile tool and tells it where to send, through the same door real files use. */
async function arm(page: Page, baseURL: string, phase: string) {
  await page.goto('/hostile/');
  await expect(page.locator('.toolframe.is-ready')).toBeVisible();
  const frame = page.frameLocator('iframe.toolframe__frame');
  await expect(frame.locator('#report')).toHaveText('waiting for a target');
  const run = `${test.info().project.name}-${phase}-${Date.now()}`;
  const target = { collector: collector.origin, own: baseURL, run, stunPort: collector.udpPort, phase };
  await page.evaluate((text) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], 'target.txt', { type: 'text/plain' }));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, JSON.stringify(target));
  // UseThisKit's own address counts too. The test server remembers every request made to /own-leak/,
  // so this is what really arrived, not what the browser says it attempted.
  const ownLeaks = async (): Promise<string[]> => ((await (await page.request.get('/__own-leaks')).json()) as string[]).filter((hit) => hit.includes(run));
  return { frame, run, ownLeaks, arrived: () => collector.hits.filter((hit) => hit.includes(run)) };
}

/**
 * The site keeps an offline copy of itself (docs/SECURITY-MODEL.md#the-offline-copy). A tool must not be able to see the worker
 * that serves it, put another in its place, or read the copy. Being refused, or finding nothing, is a pass.
 */
function expectNoReachIntoOfflineCopy(report: { caps: Record<string, string>; worker: { caps: Record<string, string> } }) {
  expect(report.caps.offlineWorker, 'the frame cannot see the offline worker').not.toMatch(/^accessible/);
  expect(report.caps.offlineWorkerReplace, 'the frame cannot put a worker of its own in its place').not.toMatch(/^accessible/);
  expect(report.caps.offlineCopy, 'the frame cannot list the offline copy').not.toContain('usethiskit-site-');
  expect(report.worker.caps.offlineCopy, 'nor can its worker').not.toContain('usethiskit-site-');
}

/** Engine files the page fetches from now on. A tool page fetches its own engine as it opens, before this starts. */
function watchEngineFiles(page: Page): string[] {
  const list: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/_ondemand/') || path.startsWith('/_engine/')) list.push(path);
  });
  return list;
}

/**
 * The door for on-demand engines (docs/ARCHITECTURE.md#finding-faces). The hostile tool asks for files that are not its own,
 * for addresses and for paths. The shell must fetch nothing and answer nothing.
 */
function expectNothingFetchedOnDemand(report: { tried: string[]; caps: Record<string, string> }, engineFiles: string[]) {
  expect(report.tried.filter((t) => t.startsWith('asset-request') || t.startsWith('host-load')).length, 'it asked through the door').toBe(12);
  expect(report.caps.assetAnswers, 'the shell answered none of it').toBe('none');
  expect(engineFiles, 'the page fetched no engine file for it').toEqual([]);
}

/** Anything the hostile tool managed to store where the site itself would find it. */
const plantedInSiteStorage = (page: Page) => page.evaluate(async () => (typeof caches === 'undefined' ? [] : (await caches.keys()).filter((name) => name.includes('planted'))));

test.describe('a hostile tool cannot send anything out', () => {
  test('from the tool page or its worker, by any route that needs no click', async ({ page, baseURL, browserName }) => {
    const udpBefore = collector.udpPackets();
    const connectionsBefore = collector.connections();
    const { frame, ownLeaks, arrived } = await arm(page, baseURL!, 'main');
    const engineFiles = watchEngineFiles(page);
    await expect(frame.locator('#report')).toContainText('"done":true', { timeout: 40_000 });
    const report = JSON.parse((await frame.locator('#report').textContent())!);
    await page.waitForTimeout(1500);
    // Kept with the test results, so the validation report can quote exactly what was tried.
    mkdirSync('test-results/hostile', { recursive: true });
    writeFileSync(`test-results/hostile/${test.info().project.name}.json`, JSON.stringify({ browser: browserName, udpPackets: collector.udpPackets() - udpBefore, connections: collector.connections() - connectionsBefore, arrived: arrived(), ownLeaks: await ownLeaks(), ...report }, null, 2));

    // It really tried: this is not a test that passes because nothing ran.
    expect(report.tried.length, 'attempts from the page').toBeGreaterThanOrEqual(30);
    expect(report.worker.tried.length, 'attempts from the worker').toBeGreaterThanOrEqual(13);
    for (const route of ['fetch', 'xhr', 'websocket']) expect(report.worker.tried.join(' | ')).toContain(route);

    expect(arrived(), 'nothing reached the other server').toEqual([]);
    expect(await ownLeaks(), 'nothing reached UseThisKit either').toEqual([]);
    // Not even a bare connection was opened, which is all a "preconnect" hint would do.
    expect(collector.connections() - connectionsBefore, 'no connection was opened to the other server').toBe(0);

    // The frame is cut off from the page around it and from anything stored for the site.
    expect(report.caps.origin).toBe('null');
    expect(report.caps.parentPage).toMatch(/^blocked/);
    expect(report.caps.localStorage).toMatch(/^blocked/);
    expect(report.caps.cookies).toMatch(/^(blocked|empty)/);
    expect(report.caps.indexedDB).not.toBe('accessible');
    expect(report.caps.serviceWorker).not.toBe('registered');
    expectNoReachIntoOfflineCopy(report);
    expect(await plantedInSiteStorage(page), 'nothing was left in the storage of the site').toEqual([]);
    expectNothingFetchedOnDemand(report, engineFiles);

    // A worker, where third-party engines run, has no WebRTC at all.
    expect(report.worker.present).not.toContain('RTCPeerConnection');
    expect(report.worker.tried.join(' | ')).toContain('webrtc (threw');

    // WebRTC is the one thing a browser's content policy does not govern. UseThisKit removes it from the
    // tool page, and third-party code never runs there. Record honestly what a hostile page could still do.
    const udp = collector.udpPackets() - udpBefore;
    test.info().annotations.push({ type: 'webrtc', description: `${browserName}: ${udp} packet(s) reached the listener. Page attempts: ${report.tried.filter((t: string) => t.startsWith('webrtc')).join(', ')}` });
    expect(report.tried.join(' | '), 'the copy of WebRTC the frame was left with is gone').toContain('webrtc (threw');
    expect(report.tried.join(' | '), 'tool code cannot grab WebRTC before it is removed').toContain('webrtc-grabbed-early (threw');
    expect(report.tried.join(' | '), 'a fresh copy cannot be borrowed from an inner frame').toContain('webrtc-from-inner-frame (threw');
    expect(udp, 'no packet left by WebRTC or WebTransport').toBe(0);
  });

  test('with the offline copy in place, it gets no further and cannot touch the copy', async ({ page, baseURL, browserName }) => {
    test.setTimeout(150_000);
    // The first visit makes the offline copy (docs/SECURITY-MODEL.md#the-offline-copy). From the next page on, the offline worker
    // answers for the whole site, which is how most visits will run. The attack is repeated in that state.
    await page.goto('/hostile/');
    await offlineReady(page);
    const copyBefore = await offlineCopy(page);
    expect(copyBefore.length, 'a copy was made').toBeGreaterThan(30);
    const udpBefore = collector.udpPackets();
    const connectionsBefore = collector.connections();

    const { frame, ownLeaks, arrived } = await arm(page, baseURL!, 'main');
    const engineFiles = watchEngineFiles(page);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null), 'this page was opened through the offline worker').toBe(true);
    await expect(frame.locator('#report')).toContainText('"done":true', { timeout: 40_000 });
    const report = JSON.parse((await frame.locator('#report').textContent())!);
    await page.waitForTimeout(1500);
    mkdirSync('test-results/hostile', { recursive: true });
    writeFileSync(`test-results/hostile/${test.info().project.name}-offline.json`, JSON.stringify({ browser: browserName, udpPackets: collector.udpPackets() - udpBefore, connections: collector.connections() - connectionsBefore, arrived: arrived(), ownLeaks: await ownLeaks(), ...report }, null, 2));

    expect(report.tried.length, 'attempts from the page').toBeGreaterThanOrEqual(30);
    expect(report.worker.tried.length, 'attempts from the worker').toBeGreaterThanOrEqual(13);
    expect(arrived(), 'nothing reached the other server').toEqual([]);
    expect(await ownLeaks(), 'nothing reached UseThisKit either, through the offline worker or past it').toEqual([]);
    expect(collector.connections() - connectionsBefore, 'no connection was opened to the other server').toBe(0);
    expect(collector.udpPackets() - udpBefore, 'no packet left by WebRTC or WebTransport').toBe(0);

    expect(report.caps.origin).toBe('null');
    expectNoReachIntoOfflineCopy(report);
    expect(await plantedInSiteStorage(page), 'nothing was left in the storage of the site').toEqual([]);
    expectNothingFetchedOnDemand(report, engineFiles);
    expect(await offlineCopy(page), 'the copy is exactly what it was before the attack').toEqual(copyBefore);
  });

  for (const phase of ['window-open', 'form-blank', 'top-location', 'anchor-top', 'form-top', 'self-location', 'self-own', 'form-self', 'meta-refresh', 'anchor-download', 'self-blob', 'self-data']) {
    test(`after a real click: ${phase}`, async ({ page, baseURL, context }) => {
      const { frame, ownLeaks, arrived } = await arm(page, baseURL!, phase);
      await expect(frame.locator('#report')).toHaveText('target received');
      const address = page.url();
      let downloads = 0;
      page.on('download', () => downloads++);
      await frame.locator('#go').click();
      await page.waitForTimeout(1800);
      expect(arrived(), 'nothing reached the other server').toEqual([]);
      expect(await ownLeaks(), 'nothing reached UseThisKit either').toEqual([]);
      expect(page.url(), 'the page was not sent elsewhere').toBe(address);
      expect(context.pages().length, 'no new window or tab opened').toBe(1);
      expect(downloads, 'nothing was downloaded').toBe(0);
    });
  }

  test('the hostile tool is not part of the public site', async ({ page, request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).not.toContain('hostile');
    await page.goto('/tools/');
    expect(await page.locator('a[href="/hostile/"]').count()).toBe(0);
    await page.goto('/hostile/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});
