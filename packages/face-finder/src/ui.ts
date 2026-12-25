// SPDX-License-Identifier: AGPL-3.0-or-later
// "Find faces", shared by Blur Image and Image Studio's Hide tool (docs/ARCHITECTURE.md#finding-faces). The person presses a button; faces are looked for on
// this device, and each one found gets an oval, as an ordinary box they can move, resize or remove.
// It suggests; the person decides. It never says it found every face.
//
// The face finder (ONNX Runtime Web running YuNet) is three files, fetched from this site by the
// shell only when the button is first pressed, and checked against their fingerprints. They run in a
// second worker, started here from the script the shell handed over (docs/SECURITY-MODEL.md). This screen
// only cuts the picture into squares of 640 by 640 dots and puts the answers together.

import { engineFileBytes, startWorker, type Engine, type Host } from '@usethiskit/tool-sdk/frame';
import { t } from '@usethiskit/tool-sdk/i18n';
import { READY_HOLD, READY_WORDS, button, h, messageOf, notice, plural, progressBar, readyRing, readyWords } from '@usethiskit/tool-sdk/ui';
import { INPUT, coverFor, isCovered, merge, planTiles, toPicture, type Cover, type Face } from './yunet.ts';

/** How sure the model must be before a box is offered as a face. Low on purpose: a wrong oval is easy to remove, a missed face is not seen. */
const THRESHOLD = 0.6;
const FILES = ['faces-worker', 'faces-runtime', 'faces-model'] as const;

export interface FacePicture {
  /** The picture's dots. It may be larger or smaller than the size boxes are measured in. */
  bitmap: ImageBitmap | HTMLCanvasElement;
  width: number;
  height: number;
}

export interface FaceFinderOptions {
  host: Host;
  /**
   * The picture to search, and the size in dots that boxes are measured in. Null when there is none. It may be
   * worked out when asked (Image Studio draws the picture with its changes first).
   */
  picture: () => FacePicture | null | Promise<FacePicture | null>;
  /** The boxes there are now, to avoid covering a face twice. */
  boxes: () => { x: number; y: number; w: number; h: number }[];
  /** Adds these covers as ordinary boxes, and makes a tap place a face-sized oval. */
  add: (covers: Cover[]) => void;
  /** Answers in a few words, which open to the whole answer (Image Studio on a phone). */
  brief?: boolean | (() => boolean);
}

/** In plain words, for the note under the button. */
const megabytes = (bytes: number) => t('{n} MB', { n: Math.max(1, Math.round(bytes / 1_000_000)) });

export function createFaceFinder({ host, picture, boxes, add, brief = false }: FaceFinderOptions) {
  const isBrief = () => (typeof brief === 'function' ? brief() : brief);
  const downloadBytes = FILES.reduce((sum, name) => sum + engineFileBytes(name), 0);
  let engine: Engine | null = null;
  let starting: Promise<Engine> | null = null;
  /** Changes when a new picture is opened, so an answer for the old one is thrown away. */
  let run = 0;

  const findButton = button(t('Find faces'), { kind: 'secondary', size: 'sm', icon: 'faces', onClick: () => void find() });
  const note = h('p', { class: 'facefind__note', text: t('Looks for faces on this device. The first time, the face finder is downloaded from this site, about {size}.', { size: megabytes(downloadBytes) }) });
  const working = h('div', { class: 'facefind__working', hidden: true });
  /** The "getting the face finder ready" ring, shown only while a first download takes a noticeable time. */
  const readying = h('div', { class: 'facefind__ready', hidden: true });
  const answer = h('div', { class: 'facefind__answer' });
  const element = h('div', { class: 'facefind' }, h('div', { class: 'facefind__row' }, findButton, note), readying, working, answer);

  /**
   * Fetches the three files once and starts the worker. A download that takes more than a moment shows the
   * same ring as a tool getting ready (ui.ts), then a tick. Files already on this device show nothing.
   */
  function start(bar: ReturnType<typeof progressBar>): Promise<Engine> {
    if (engine) return Promise.resolve(engine);
    if (starting) return starting;
    const loaded = new Map<string, number>();
    const total = downloadBytes || 1;
    const began = performance.now();
    // Set from the progress callback, which the type checker cannot follow: hence "as".
    let ring = null as ReturnType<typeof readyRing> | null;
    let words = null as ReturnType<typeof readyWords> | null;
    working.hidden = true;
    const show = () => {
      const got = Math.min(total, [...loaded.values()].reduce((a, b) => a + b, 0));
      if (!ring && got < total && performance.now() - began >= 400) {
        ring = readyRing();
        words = readyWords(READY_WORDS.gettingFaces);
        readying.replaceChildren(ring.element, h('p', { class: 'facefind__readywords' }, words.lead, words.detail), words.live);
        readying.hidden = false;
      }
      if (ring && words) {
        ring.set(got / total);
        words.set(got, total);
      }
    };
    starting = (async () => {
      const [script, wasm, model] = await Promise.all(FILES.map((name) => host.load(name, (n) => { loaded.set(name, n); show(); })));
      if (ring && words) {
        ring.ready();
        words.ready(READY_WORDS.facesReady);
        words.detail.remove();
        const shown = readying.firstChild;
        setTimeout(() => {
          if (readying.firstChild === shown) {
            readying.hidden = true;
            readying.replaceChildren();
          }
        }, READY_HOLD);
      }
      working.hidden = false;
      bar.set(1, t('Starting the face finder…'));
      const worker = startWorker(new TextDecoder().decode(script));
      try {
        await worker.call('start', { wasm, model }, { transfer: [wasm, model] });
      } catch (error) {
        worker.restart();
        throw error;
      }
      engine = worker;
      return worker;
    })();
    starting.catch(() => (starting = null));
    return starting;
  }

  async function find() {
    const mine = ++run;
    findButton.disabled = true;
    answer.replaceChildren();
    const bar = progressBar();
    working.replaceChildren(bar.element);
    working.hidden = false;
    try {
      const finder = await start(bar);
      if (mine !== run) return;
      const shown = await picture();
      if (mine !== run) return;
      if (!shown) {
        working.hidden = true;
        return;
      }
      const { bitmap, width, height } = shown;
      const tiles = planTiles(width, height);
      // The picture as opened may be larger than the size boxes are measured in (a very large photo is saved smaller).
      const sx = bitmap.width / width;
      const sy = bitmap.height / height;
      const square = document.createElement('canvas');
      square.width = INPUT;
      square.height = INPUT;
      const ctx = square.getContext('2d', { willReadFrequently: true })!;
      const found: Face[] = [];
      for (const [i, tile] of tiles.entries()) {
        bar.set(i / tiles.length, tiles.length > 1 ? t('Looking for faces: part {n} of {count}', { n: i + 1, count: tiles.length }) : t('Looking for faces…'));
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, INPUT, INPUT);
        ctx.drawImage(bitmap, tile.x * sx, tile.y * sy, tile.w * sx, tile.h * sy, 0, 0, Math.max(1, Math.round(tile.w * tile.scale)), Math.max(1, Math.round(tile.h * tile.scale)));
        const rgba = ctx.getImageData(0, 0, INPUT, INPUT).data;
        const faces = await finder.call<Face[]>('find', { rgba, threshold: THRESHOLD }, { transfer: [rgba.buffer] });
        if (mine !== run) return;
        for (const face of faces) found.push(toPicture(face, tile));
      }
      square.width = 0;
      square.height = 0;
      const covers = merge(found).map((face) => coverFor(face, width, height));
      const existing = boxes();
      const fresh = covers.filter((cover) => !isCovered(cover, existing));
      working.hidden = true;
      add(fresh);
      answer.replaceChildren(report(covers.length, covers.length - fresh.length));
    } catch (error) {
      if (mine !== run) return;
      working.hidden = true;
      readying.hidden = true;
      readying.replaceChildren();
      answer.replaceChildren(notice('error', messageOf(error)));
    } finally {
      if (mine === run) {
        findButton.disabled = false;
        // Once the finder is here, the download note has done its job.
        if (engine) note.textContent = t('Looks for faces on this device.');
      }
    }
  }

  /** The words after a search. Honest about what a face finder misses, and never "all". */
  function report(count: number, alreadyCovered: number): HTMLElement {
    const touch = host.touch;
    if (count === 0 && isBrief()) return shortAnswer(touch ? t('No faces found. Tap any face to cover it.') : t('No faces found. Click any face to cover it.'), touch ? t('No faces were found. That does not mean there are none. Tap each face in the picture to cover it with an oval.') : t('No faces were found. That does not mean there are none. Click each face in the picture to cover it with an oval.'));
    if (count === 0)
      return notice(
        'warn',
        touch
          ? t('No faces were found. That does not mean there are none. Tap each face in the picture to cover it with an oval.')
          : t('No faces were found. That does not mean there are none. Click each face in the picture to cover it with an oval.'),
      );
    const added = count - alreadyCovered;
    const covered =
      alreadyCovered === count
        ? t('They were already covered.')
        : alreadyCovered
          ? alreadyCovered === 1
            ? t('{ovals} added. 1 was already covered.', { ovals: plural(added, 'oval') })
            : t('{ovals} added. {n} were already covered.', { ovals: plural(added, 'oval'), n: alreadyCovered })
          : t('Each one now has an oval.');
    const check = touch
      ? t('Check the whole picture: small, turned, covered or shadowed faces can be missed. Tap any face it missed to add an oval, and remove an oval that is not on a face.')
      : t('Check the whole picture: small, turned, covered or shadowed faces can be missed. Click any face it missed to add an oval, and remove an oval that is not on a face.');
    const full = `${t('Found {faces}.', { faces: plural(count, 'face') })} ${covered} ${check}`;
    if (!isBrief()) return notice('info', full);
    // In a slim line (Image Studio on a phone): a few words, which open to the whole answer when tapped.
    return shortAnswer(t('{faces} covered. Check for any it missed.', { faces: plural(count, 'face') }), full);
  }

  /** A few words that open to the whole answer, so what a face finder misses is always one tap away. */
  function shortAnswer(short: string, full: string): HTMLElement {
    const line = h('button', { class: 'facefind__brief', type: 'button', 'aria-expanded': 'false' }, short);
    line.addEventListener('click', () => {
      const open = line.getAttribute('aria-expanded') !== 'true';
      line.setAttribute('aria-expanded', String(open));
      line.textContent = open ? full : short;
    });
    return line;
  }

  return {
    element,
    /** Starts a search, as the button does. For a screen that offers it from its own button. */
    find: () => void find(),
    /** A new picture, or none: forget the last answer. The finder itself stays loaded. */
    reset() {
      run++;
      working.hidden = true;
      working.replaceChildren();
      answer.replaceChildren();
      findButton.disabled = false;
    },
  };
}
