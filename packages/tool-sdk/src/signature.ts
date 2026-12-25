// SPDX-License-Identifier: AGPL-3.0-or-later
// Making a signature as a picture, for Sign PDF and PDF Studio: drawn with a finger or a mouse, typed in a handwriting
// the device already has, or taken from a photo of one signed on paper. The picture is a PNG (a JPG for a JPG photo)
// that the PDF tools place on a page. Plain canvas: nothing is loaded from anywhere. Its look is in signature.css.

import { msg } from './i18n.ts';

export type Ink = 'black' | 'blue';
export type Hand = 'script' | 'italic';

/** A signature made into a picture. */
export interface Signature {
  bytes: Uint8Array;
  url: string;
  /** Height divided by width. */
  ratio: number;
}
export type Point = { x: number; y: number };

/** The drawing pad, in its own dots, and the width of the pen. */
export const SIGN_PAD = { width: 900, height: 300, pen: 5 };
export const INKS: [Ink, string, string][] = [['black', msg('Black'), '#111'], ['blue', msg('Blue'), '#1a40bf']];
// Only fonts the device already has: a sealed frame loads nothing from anywhere.
export const HANDS: [Hand, string, string][] = [
  ['script', msg('Handwriting'), 'italic 96px "Snell Roundhand", "Segoe Script", "Apple Chancery", "Brush Script MT", "Lucida Handwriting", cursive'],
  ['italic', msg('Slanted'), 'italic 96px Georgia, "Times New Roman", serif'],
];
const inkColour = (ink: Ink) => INKS.find((i) => i[0] === ink)![2];

/** The smallest box around the drawn lines, with room for the pen's width. Null when nothing was drawn. */
export function inkBounds(strokes: Point[][], pad: number): { x: number; y: number; w: number; h: number } | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const stroke of strokes) {
    for (const p of stroke) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  if (!Number.isFinite(x0)) return null;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

/** Draws the lines, moved by (dx, dy), in the ink's colour. */
export function drawStrokes(pen: CanvasRenderingContext2D, strokes: Point[][], dx: number, dy: number, ink: Ink): void {
  const colour = inkColour(ink);
  pen.strokeStyle = colour;
  pen.fillStyle = colour;
  pen.lineWidth = SIGN_PAD.pen;
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  for (const stroke of strokes) {
    if (stroke.length === 1) {
      pen.beginPath();
      pen.arc(stroke[0].x - dx, stroke[0].y - dy, SIGN_PAD.pen / 2, 0, Math.PI * 2);
      pen.fill();
      continue;
    }
    pen.beginPath();
    pen.moveTo(stroke[0].x - dx, stroke[0].y - dy);
    // Through the middle of each pair of points, so the line is round where the hand turned.
    for (let i = 1; i < stroke.length - 1; i++) pen.quadraticCurveTo(stroke[i].x - dx, stroke[i].y - dy, (stroke[i].x + stroke[i + 1].x) / 2 - dx, (stroke[i].y + stroke[i + 1].y) / 2 - dy);
    const last = stroke[stroke.length - 1];
    pen.lineTo(last.x - dx, last.y - dy);
    pen.stroke();
  }
}

/** The typed name as it will be placed: in the chosen letters and colour, with nothing around it. False when empty. */
export function paintTyped(target: HTMLCanvasElement, text: string, hand: Hand, ink: Ink): boolean {
  const words = text.trim();
  const font = HANDS.find((f) => f[0] === hand)![2];
  const pen = target.getContext('2d')!;
  pen.font = font;
  const m = pen.measureText(words || ' ');
  const up = Math.ceil(m.actualBoundingBoxAscent || 96) + 12;
  const down = Math.ceil(m.actualBoundingBoxDescent || 24) + 12;
  const left = Math.ceil(Math.max(0, m.actualBoundingBoxLeft || 0)) + 16;
  target.width = Math.max(40, Math.ceil(Math.max(m.width, m.actualBoundingBoxRight || 0)) + left + 24);
  target.height = up + down;
  // Setting the size clears the pen's settings, so they are set again.
  pen.font = font;
  pen.fillStyle = inkColour(ink);
  pen.textBaseline = 'alphabetic';
  pen.fillText(words, left, up);
  return words.length > 0;
}

/**
 * A pad to sign on with a finger or a mouse. The caller places `element` and names the canvas (`label`) and the line
 * on it (`hint`), in its own words.
 */
export function createSignaturePad(options: { label: string; hint: string; ink: () => Ink; onStroke: () => void }) {
  const strokes: Point[][] = [];
  // Plain DOM, so this file also loads in the unit tests (ui.ts brings icon files).
  const canvas = document.createElement('canvas');
  canvas.className = 'signpad__canvas';
  canvas.width = SIGN_PAD.width;
  canvas.height = SIGN_PAD.height;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', options.label);
  const hint = document.createElement('span');
  hint.className = 'signpad__hint';
  hint.setAttribute('aria-hidden', 'true');
  hint.textContent = options.hint;
  const element = document.createElement('div');
  element.className = 'signpad';
  element.append(canvas, hint);
  const paint = () => {
    const pen = canvas.getContext('2d')!;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokes(pen, strokes, 0, 0, options.ink());
    hint.hidden = strokes.length > 0;
  };
  const point = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * canvas.width, y: ((e.clientY - rect.top) / rect.height) * canvas.height };
  };
  let drawing = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drawing = true;
    strokes.push([point(e)]);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Without capture the line still follows the pointer while it stays over the pad.
    }
    paint();
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    strokes[strokes.length - 1].push(point(e));
    paint();
  });
  const end = () => {
    if (!drawing) return;
    drawing = false;
    options.onStroke();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  return {
    element,
    canvas,
    strokes,
    paint,
    clear() {
      strokes.length = 0;
      paint();
      options.onStroke();
    },
  };
}

const toBlob = async (canvas: HTMLCanvasElement, type: string): Promise<Blob> => {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  if (!blob) throw new Error('unreadable');
  return blob;
};
const keep = async (blob: Blob, width: number, height: number): Promise<Signature> => ({ bytes: new Uint8Array(await blob.arrayBuffer()), url: URL.createObjectURL(blob), ratio: height / width });

/** The drawn lines, cut to the ink, as a PNG. Null when nothing was drawn. */
export async function signatureFromStrokes(strokes: Point[][], ink: Ink): Promise<Signature | null> {
  const box = inkBounds(strokes, SIGN_PAD.pen + 4);
  if (!box) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(box.w);
  canvas.height = Math.ceil(box.h);
  drawStrokes(canvas.getContext('2d')!, strokes, box.x, box.y, ink);
  return keep(await toBlob(canvas, 'image/png'), canvas.width, canvas.height);
}

/** The typed name, as a PNG. Null when nothing was typed. */
export async function signatureFromTyped(text: string, hand: Hand, ink: Ink): Promise<Signature | null> {
  const canvas = document.createElement('canvas');
  if (!paintTyped(canvas, text, hand, ink)) return null;
  return keep(await toBlob(canvas, 'image/png'), canvas.width, canvas.height);
}

/** A photo of a signature, made no larger than a signature on a page needs. Throws when it cannot be read. */
export async function signatureFromPhoto(file: File): Promise<Signature> {
  const bitmap = await createImageBitmap(file);
  // A photo straight from a phone is far larger than a signature on a page needs.
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
  return keep(await toBlob(canvas, isJpeg ? 'image/jpeg' : 'image/png'), canvas.width, canvas.height);
}
