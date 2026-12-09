// SPDX-License-Identifier: AGPL-3.0-or-later
// How a text box looks on the page picture in Edit PDF and PDF Studio, kept apart from the engine so that
// the screens can use it without loading the engine.
//
// The frame of a text box is always worked out from the words, the same way the engine works out the box it
// saves (`addToPages` in index.ts): as wide as the widest line plus one letter size, and as tall as the lines
// at 1.25 plus half a letter size. Words the engine has no letters for are saved as a picture of the words
// (`wordsAsPicture` in the screens), which is 0.4 of a letter size wider and 0.3 taller than the words. The
// frame is never a size the person dragged, so it cannot drift away from the words on any screen.
//
// The chosen text box is typed into on the page itself, so the page stays in view above a phone's keyboard.

import { h } from '@usethiskit/tool-sdk/ui';
import { canDrawAsText } from './edit-text.ts';

export interface TextLook {
  text: string;
  /** Letter size in points. */
  size: number;
  /** A CSS colour. */
  colour: string;
}

/** The page picture the boxes are measured in: its size in dots, and the page's size in points. */
export interface PageScale {
  width: number;
  height: number;
  points: { width: number; height: number };
}

/** The same letters as the words on screen (`.boxlayer__words`). */
export const TEXT_FONT = 'Helvetica, Arial, sans-serif';

let pen: CanvasRenderingContext2D | null = null;
/** The width of the widest line, in letter sizes. */
function widestLine(lines: string[]): number {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return Math.max(1, ...lines.map((l) => l.length)) * 0.55;
  pen.font = `100px ${TEXT_FONT}`;
  return Math.max(0, ...lines.map((line) => pen!.measureText(line).width)) / 100;
}

/** The size of a text box in letter sizes (wide, tall), and the room around the words (left, top). */
export function textFrame(text: string): { w: number; h: number; left: number; top: number } {
  const lines = text.replace(/\r/g, '').split('\n');
  const widest = widestLine(lines);
  if (canDrawAsText(text)) return { w: widest + 1, h: lines.length * 1.25 + 0.5, left: 0.5, top: 0.25 };
  return { w: widest + 0.4, h: lines.length * 1.25 + 0.3, left: 0.2, top: 0.15 };
}

/** Where the words of the chosen box are typed. `stageWidth` is how wide the page is shown, in CSS pixels. */
export interface Typing {
  element: HTMLTextAreaElement;
  stageWidth: number;
}

/**
 * Sizes a text box to its words, and sizes the words in it, which is either a plain line of words or the box
 * the words are typed in. Used when the box is drawn, and again on every letter typed.
 */
export function fitTextBox(el: HTMLElement, box: { x: number; y: number; w: number; h: number }, look: TextLook, page: PageScale, placeholder: string, words: HTMLElement, stageWidth = 0): void {
  const frame = textFrame(look.text || placeholder);
  // Dots of the page picture for one point of the page.
  const perPoint = page.width / page.points.width;
  const letter = look.size * perPoint;
  box.w = Math.min(frame.w * letter, page.width);
  box.h = Math.min(frame.h * letter, page.height);
  box.x = Math.min(Math.max(0, box.x), Math.max(0, page.width - box.w));
  box.y = Math.min(Math.max(0, box.y), Math.max(0, page.height - box.h));
  el.style.left = `${(box.x / page.width) * 100}%`;
  el.style.top = `${(box.y / page.height) * 100}%`;
  el.style.width = `${(box.w / page.width) * 100}%`;
  el.style.height = `${(box.h / page.height) * 100}%`;
  // The box typed in has no room on its right: the half letter there is left free inside it, so that the last
  // letter never scrolls out of sight while it is typed (Safari counts the right-hand room as part of the line).
  words.style.padding = words instanceof HTMLTextAreaElement ? `${frame.top}em 0 ${frame.top}em ${frame.left}em` : `${frame.top}em ${frame.left}em`;
  words.style.color = look.colour;
  const shown = (look.size / page.points.width) * stageWidth;
  if (words instanceof HTMLTextAreaElement && shown > 0) {
    // A phone zooms the whole page in when a box with letters smaller than 16 pixels is typed in. So the box
    // has 16-pixel letters and is drawn smaller (or larger) to the size the letters will have on the page.
    const scale = shown / 16;
    words.style.fontSize = '16px';
    words.style.width = `${100 / scale}%`;
    words.style.height = `${100 / scale}%`;
    words.style.transform = `scale(${scale.toFixed(5)})`;
    words.scrollLeft = 0;
    words.scrollTop = 0;
  } else {
    // The letters are sized against the page's width (the stage is a container), so they keep their place when the page is shown smaller.
    words.style.fontSize = `${((look.size / page.points.width) * 100).toFixed(4)}cqw`;
  }
}

/**
 * Dresses a text box: its words at the size they will have on the saved page, in a frame that fits them.
 * `placeholder` is shown, greyed, while the box is still empty, and the frame fits it. With `typing`, the words are
 * typed in that box, on the page.
 */
export function dressTextBox(el: HTMLElement, box: { x: number; y: number; w: number; h: number }, look: TextLook, page: PageScale, placeholder: string, typing?: Typing): void {
  el.classList.add('is-text');
  let words: HTMLElement;
  if (typing) {
    words = typing.element;
    words.className = 'boxlayer__words boxlayer__typing';
    if (document.activeElement !== words) typing.element.value = look.text;
    typing.element.placeholder = placeholder;
  } else words = h('span', { class: `boxlayer__words${look.text ? '' : ' is-empty'}`, text: look.text || placeholder });
  fitTextBox(el, box, look, page, placeholder, words, typing?.stageWidth ?? 0);
  el.append(words);
}
