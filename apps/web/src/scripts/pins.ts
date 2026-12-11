// SPDX-License-Identifier: AGPL-3.0-or-later
// Pinned tools: the ones a person uses most, shown first.
//
// The list is kept in this browser's own storage, on this device. It is never sent anywhere, and
// there is no account. A browser may forget it when the person clears their data, and Safari can
// forget it after about a week without a visit unless the site is installed.
//
// A visitor who has never changed a pin has the default ones (lib/default-pins.ts). They are written to the
// device only with the first change, so a person who has chosen, even chosen none, keeps exactly that.
//
// What this script looks for on a page:
//   [data-pin="<tool id>"]        a button that pins or unpins one tool
//   [data-pinned-list]            a list whose children carry data-tool="<tool id>": only the pinned ones are shown
//       [data-pinned-none]           words in it that are shown only while nothing is pinned
//   [data-pins-edit="<shelf id>"] a button that goes to a shelf on the same page and switches its Arrange on.
//                                 Save there comes back to this button
//   [data-pin-edit]               a button that opens the chooser
//   [data-pin-panel]              the chooser, with one <input data-pin-check="<tool id>"> for each tool
//   [data-shelf]                  the shelf of tools (components/ToolShelf.astro): a Pinned box, and a box per
//                                 kind of file. A pinned tool is moved into Pinned and shows only there.
//       [data-shelf-arrange]         a button that shows, for pinning without a mouse, a pin or a cross on each icon's
//                                    corner. While it is on, a pinned icon itself is held and dragged to another place
//                                    in Pinned (a finger or a pen; a mouse drags it as anywhere), or moved with the arrow keys

import { defaultPins } from '../lib/default-pins';

const KEY = 'usethiskit-pins';
const LIMIT = 40;
/** The kind of data a tool icon carries while it is dragged. Only this page understands it. */
const DRAG = 'application/x-usethiskit-tool';

export function readPins(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string' && /^[a-z0-9-]{1,60}$/.test(v)))].slice(0, LIMIT) : [...defaultPins];
  } catch {
    return [...defaultPins];
  }
}

function writePins(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.slice(0, LIMIT)));
  } catch {
    // Storage can be switched off or full. Pinning then lasts only for this page.
  }
}

let pins = readPins();

/** Puts every tool of a shelf where it belongs: pinned ones in Pinned, in order, the others in their own box. */
function arrangeShelf(shelf: HTMLElement): void {
  const pinnedList = shelf.querySelector<HTMLElement>('[data-shelf-list="pinned"]');
  if (!pinnedList) return;
  const items = [...shelf.querySelectorAll<HTMLElement>('li[data-tool]')];
  const byId = new Map(items.map((el) => [el.dataset.tool ?? '', el]));
  const known = pins.filter((id) => byId.has(id));
  // Keyboard focus survives the move: the element that had it gets it back.
  const focused = shelf.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  for (const el of items.sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order))) {
    if (known.includes(el.dataset.tool ?? '')) continue;
    // Appended in their own order, so a tool that comes back from Pinned finds its old place.
    shelf.querySelector<HTMLElement>(`[data-shelf-list="${el.dataset.family}"]`)?.append(el);
  }
  known.forEach((id, at) => {
    const el = byId.get(id)!;
    if (pinnedList.children[at] !== el) pinnedList.insertBefore(el, pinnedList.children[at] ?? null);
  });
  // While arranging, a pinned icon also tells screen readers how to move it.
  const hint = shelf.querySelector<HTMLElement>('[data-shelf-hint]')?.id;
  for (const el of items) {
    const link = el.querySelector<HTMLElement>('.appicon');
    const tip = el.querySelector<HTMLElement>('.appicon__tip')?.id;
    if (!link || !tip) continue;
    const moving = hint && shelf.classList.contains('is-arranging') && known.includes(el.dataset.tool ?? '');
    link.setAttribute('aria-describedby', moving ? `${tip} ${hint}` : tip);
  }
  // A box whose tools are all pinned steps aside.
  for (const group of shelf.querySelectorAll<HTMLElement>('[data-shelf-group]')) group.hidden = !group.querySelector('li');
  const empty = shelf.querySelector<HTMLElement>('[data-shelf-empty]');
  if (empty) empty.hidden = known.length > 0;
  shelf.dataset.pinnedCount = String(known.length);
  if (focused && !focused.isConnected) return;
  if (focused && document.activeElement !== focused) focused.focus();
}

function apply(): void {
  for (const button of document.querySelectorAll<HTMLElement>('[data-pin]')) {
    const on = pins.includes(button.dataset.pin ?? '');
    button.setAttribute('aria-pressed', String(on));
    const label = button.querySelector('[data-pin-label]');
    // The page gives the two words in its own language (docs/ARCHITECTURE.md#languages).
    if (label) label.textContent = on ? button.dataset.pinOn || 'Pinned' : button.dataset.pinOff || 'Pin';
    const name = on ? button.dataset.pinNameOn : button.dataset.pinNameOff;
    if (name) button.setAttribute('aria-label', name);
  }
  for (const list of document.querySelectorAll<HTMLElement>('[data-pinned-list]')) {
    const items = [...list.querySelectorAll<HTMLElement>('[data-tool]')];
    // Only tools that still exist count. A pin for a tool that was removed is ignored.
    const known = pins.filter((id) => items.some((el) => el.dataset.tool === id));
    for (const el of items) {
      const pinned = known.includes(el.dataset.tool ?? '');
      el.classList.toggle('is-pinned', pinned);
      el.hidden = !pinned;
    }
    // Pinned tools come first, in the order they were pinned. The others keep their own order after them.
    const first = known.map((id) => items.find((el) => el.dataset.tool === id)!).filter(Boolean);
    const anchor = items[0];
    if (first.length && anchor) for (const el of first.reverse()) list.insertBefore(el, list.querySelector('[data-tool]'));
    list.dataset.pinnedCount = String(known.length);
    const none = list.querySelector<HTMLElement>('[data-pinned-none]');
    if (none) none.hidden = known.length > 0;
  }
  for (const shelf of document.querySelectorAll<HTMLElement>('[data-shelf]')) arrangeShelf(shelf);
  for (const box of document.querySelectorAll<HTMLInputElement>('input[data-pin-check]')) box.checked = pins.includes(box.dataset.pinCheck ?? '');
}

/** Pins a tool at a place in the order (the end when left out), or moves it there if it is pinned already. */
function place(id: string, at?: number): void {
  const rest = pins.filter((p) => p !== id);
  const where = at === undefined ? rest.length : Math.max(0, Math.min(at, rest.length));
  pins = [...rest.slice(0, where), id, ...rest.slice(where)];
  writePins(pins);
  apply();
}

function unpin(id: string): void {
  if (!pins.includes(id)) return;
  pins = pins.filter((p) => p !== id);
  writePins(pins);
  apply();
}

function toggle(id: string, on?: boolean): void {
  const has = pins.includes(id);
  const want = on ?? !has;
  if (want === has) return;
  if (want) place(id);
  else unpin(id);
}

/** Tells screen readers what just happened in a shelf, in the page's language. */
function say(shelf: HTMLElement | null, key: 'pinned' | 'unpinned' | 'moved', id: string): void {
  const status = shelf?.querySelector<HTMLElement>('[data-shelf-status]');
  if (!shelf || !status) return;
  let words: Record<string, string> = {};
  try {
    words = JSON.parse(shelf.dataset.words ?? '{}') as Record<string, string>;
  } catch {
    // Without its words the shelf still works. It just says nothing.
  }
  const name = shelf.querySelector<HTMLElement>(`li[data-tool="${id}"] .appicon__name`)?.textContent?.trim() ?? id;
  status.textContent = (words[key] ?? '').replace('{tool}', name).replace('{n}', String(pins.indexOf(id) + 1));
}

/** Switches Arrange on a shelf. The button's name says what it does next: "Arrange", or "Save" while arranging. */
function setArranging(shelf: HTMLElement, on: boolean): void {
  shelf.classList.toggle('is-arranging', on);
  arrangeShelf(shelf);
}

/** The "Edit" button that opened Arrange, if one did. */
let cameFrom: HTMLElement | null = null;

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  const shelf = target?.closest<HTMLElement>('[data-shelf]') ?? null;
  const pin = target?.closest<HTMLElement>('[data-pin]');
  if (pin?.dataset.pin) {
    toggle(pin.dataset.pin);
    say(shelf, pins.includes(pin.dataset.pin) ? 'pinned' : 'unpinned', pin.dataset.pin);
    return;
  }
  const arrange = target?.closest<HTMLElement>('[data-shelf-arrange]');
  if (arrange && shelf) {
    const on = !shelf.classList.contains('is-arranging');
    setArranging(shelf, on);
    if (!on && cameFrom) {
      // Back to "Edit", where the person sees the tools they just chose.
      const back = cameFrom;
      cameFrom = null;
      back.focus({ preventScroll: true });
      scrollTo({ top: 0 });
      return;
    }
    arrange.focus();
    return;
  }
  const go = target?.closest<HTMLElement>('[data-pins-edit]');
  if (go) {
    const to = document.getElementById(go.dataset.pinsEdit ?? '');
    const save = to?.querySelector<HTMLElement>('[data-shelf-arrange]');
    if (!to || !save) return;
    cameFrom = go;
    setArranging(to, true);
    save.focus({ preventScroll: true });
    to.scrollIntoView({ block: 'start' });
    return;
  }
  const edit = target?.closest<HTMLElement>('[data-pin-edit]');
  if (edit) {
    const panel = document.querySelector<HTMLElement>('[data-pin-panel]');
    if (!panel) return;
    panel.hidden = !panel.hidden;
    edit.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.querySelector<HTMLInputElement>('input')?.focus();
  }
});

document.addEventListener('change', (event) => {
  const box = event.target as HTMLInputElement | null;
  if (box?.matches?.('input[data-pin-check]') && box.dataset.pinCheck) toggle(box.dataset.pinCheck, box.checked);
});

// ---------- dragging an icon into Pinned, within it, or back out (a mouse; the buttons do the same without) ----------

/** Where in Pinned a tool dropped at (x, y) goes, counted among the tools shown there. */
function dropIndex(list: HTMLElement, x: number, y: number, dragged: string): number {
  const others = [...list.querySelectorAll<HTMLElement>(':scope > li[data-tool]')].filter((el) => el.dataset.tool !== dragged);
  const at = others.findIndex((el) => {
    const r = el.getBoundingClientRect();
    return y < r.top || (y <= r.bottom && x < r.left + r.width / 2);
  });
  return at === -1 ? others.length : at;
}

let dragging: string | null = null;

document.addEventListener('dragstart', (event) => {
  const item = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-shelf] li[data-tool]');
  if (!item?.dataset.tool || !event.dataTransfer) return;
  dragging = item.dataset.tool;
  event.dataTransfer.setData(DRAG, dragging);
  event.dataTransfer.effectAllowed = 'copyMove';
  item.classList.add('is-dragged');
});

document.addEventListener('dragend', () => {
  dragging = null;
  for (const el of document.querySelectorAll('.is-dragged, .is-drop-target')) el.classList.remove('is-dragged', 'is-drop-target');
});

/** The box a dragged tool is over, if it can be dropped there: Pinned always, another box only to unpin. */
function dropZone(event: DragEvent): HTMLElement | null {
  // Only a drag that started on this page's shelf counts. Safari drops the shelf's own kind of data from a
  // dragged link, so the page remembers what it is dragging instead of reading it back.
  if (!dragging) return null;
  const zone = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-shelf-pinned], [data-shelf-group]');
  if (!zone) return null;
  return 'shelfPinned' in zone.dataset || pins.includes(dragging) ? zone : null;
}

document.addEventListener('dragover', (event) => {
  const zone = dropZone(event);
  for (const el of document.querySelectorAll('.is-drop-target')) if (el !== zone) el.classList.remove('is-drop-target');
  if (!zone) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  zone.classList.add('is-drop-target');
});

document.addEventListener('drop', (event) => {
  const zone = dropZone(event);
  const id = dragging;
  if (!zone || !id) return;
  event.preventDefault();
  const shelf = zone.closest<HTMLElement>('[data-shelf]');
  if ('shelfPinned' in zone.dataset) {
    const list = zone.querySelector<HTMLElement>('[data-shelf-list="pinned"]')!;
    const shown = [...list.querySelectorAll<HTMLElement>(':scope > li[data-tool]')].map((el) => el.dataset.tool ?? '').filter((t) => t !== id);
    const at = dropIndex(list, event.clientX, event.clientY, id);
    // The place among all pins: just before the tool it was dropped in front of.
    const before = shown[at];
    const rest = pins.filter((p) => p !== id);
    const was = pins.includes(id);
    place(id, before ? rest.indexOf(before) : undefined);
    say(shelf, was ? 'moved' : 'pinned', id);
  } else {
    unpin(id);
    say(shelf, 'unpinned', id);
  }
  zone.classList.remove('is-drop-target');
});

// ---------- a pinned icon, while Arrange is on: the arrow keys, or hold and drag it (as in the PDF page sorter) ----------

/** A pinned icon that can be moved: only while its shelf is in Arrange. */
const GRIP = '[data-shelf].is-arranging [data-shelf-list="pinned"] > li[data-tool] > .appicon';

// While arranging, a tap on an icon moves or marks it, and does not open the tool.
document.addEventListener('click', (event) => {
  const icon = (event.target as HTMLElement | null)?.closest?.('[data-shelf].is-arranging .appicon');
  if (icon) event.preventDefault();
});

/** The ids of the tools shown in a shelf's Pinned box, in order. */
const shownPins = (shelf: HTMLElement) => [...shelf.querySelectorAll<HTMLElement>('[data-shelf-list="pinned"] > li[data-tool]')].map((el) => el.dataset.tool ?? '');

/** Moves a pinned tool to place `to` among the tools shown in Pinned, and keeps the rest of the pins where they were. */
function moveShown(shelf: HTMLElement, id: string, to: number): void {
  const shown = shownPins(shelf).filter((t) => t !== id);
  const where = Math.max(0, Math.min(to, shown.length));
  const rest = pins.filter((p) => p !== id);
  const before = shown[where];
  place(id, before ? rest.indexOf(before) : where === 0 ? 0 : rest.indexOf(shown[where - 1]) + 1);
  say(shelf, 'moved', id);
}

document.addEventListener('keydown', (event) => {
  const handle = (event.target as HTMLElement | null)?.closest?.<HTMLElement>(GRIP);
  const shelf = handle?.closest<HTMLElement>('[data-shelf]');
  const id = handle?.closest<HTMLElement>('li[data-tool]')?.dataset.tool;
  if (!handle || !shelf || !id) return;
  const at = shownPins(shelf).indexOf(id);
  const last = shownPins(shelf).length - 1;
  const to = { ArrowLeft: at - 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowDown: at + 1, Home: 0, End: last }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  if (to < 0 || to > last || to === at) return;
  moveShown(shelf, id, to);
});

document.addEventListener('pointerdown', (down) => {
  const handle = (down.target as HTMLElement | null)?.closest?.<HTMLElement>(GRIP);
  const item = handle?.closest<HTMLElement>('li[data-tool]');
  const shelf = handle?.closest<HTMLElement>('[data-shelf]');
  // A mouse drags the icon the browser's own way (above). A finger or a pen holds it and drags it here.
  if (!handle || !item || !shelf || down.button !== 0 || down.pointerType === 'mouse') return;
  const id = item.dataset.tool ?? '';
  let ghost: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  try {
    handle.setPointerCapture(down.pointerId);
  } catch {
    // Without capture the drag still works while the finger stays over the shelf.
  }
  const follow = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 8) return;
      ghost = item.querySelector('.tile')!.cloneNode(true) as HTMLElement;
      ghost.classList.add('shelf__ghost');
      ghost.setAttribute('aria-hidden', 'true');
      document.body.append(ghost);
      item.classList.add('is-moving');
    }
    e.preventDefault();
    ghost.style.transform = `translate(${e.clientX - ghost.offsetWidth / 2}px, ${e.clientY - ghost.offsetHeight / 2}px)`;
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-shelf-list="pinned"] > li[data-tool]') ?? null;
    const next = under && under !== item && shelf.contains(under) ? under : null;
    if (next !== target) {
      target?.classList.remove('is-target');
      target = next;
      target?.classList.add('is-target');
    }
  };
  const finish = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    handle.removeEventListener('pointermove', follow);
    handle.removeEventListener('pointerup', finish);
    handle.removeEventListener('pointercancel', finish);
    if (!ghost) return;
    ghost.remove();
    item.classList.remove('is-moving');
    target?.classList.remove('is-target');
    if (!target || e.type === 'pointercancel') return;
    const shown = shownPins(shelf);
    const from = shown.indexOf(id);
    const onto = shown.indexOf(target.dataset.tool ?? '');
    // Dropped on a later tool, it goes after it. Dropped on an earlier tool, before it.
    if (from >= 0 && onto >= 0) moveShown(shelf, id, onto);
    handle.focus();
  };
  handle.addEventListener('pointermove', follow);
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
});

// ---------- the description beside an icon: kept inside the window ----------

function placeTip(item: HTMLElement): void {
  const tip = item.querySelector<HTMLElement>('.appicon__tip');
  if (!tip) return;
  item.classList.add('is-tipped');
  tip.style.setProperty('--tip-shift', '0px');
  const r = tip.getBoundingClientRect();
  const room = document.documentElement.clientWidth;
  const margin = 8;
  const shift = r.left < margin ? margin - r.left : r.right > room - margin ? room - margin - r.right : 0;
  tip.style.setProperty('--tip-shift', `${Math.round(shift)}px`);
}

const tipOf = (event: Event) => (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.shelf__item');
document.addEventListener('pointerover', (event) => {
  const item = tipOf(event);
  if (item && event.pointerType === 'mouse' && !item.classList.contains('is-tipped')) placeTip(item);
});
document.addEventListener('pointerout', (event) => {
  const item = tipOf(event);
  // Only a mouse closes it by leaving. A description opened with the "i" stays until it is closed.
  if (item && event.pointerType === 'mouse' && !item.contains(event.relatedTarget as Node | null)) item.classList.remove('is-tipped');
});

/** Closes every description opened with its "i", but `keep`. */
function closeInfos(keep?: HTMLElement): void {
  for (const b of document.querySelectorAll<HTMLElement>('.appicon__info[aria-expanded="true"]')) {
    if (b === keep) continue;
    b.setAttribute('aria-expanded', 'false');
    b.parentElement?.classList.remove('is-tipped');
  }
}

document.addEventListener('click', (event) => {
  const info = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.appicon__info');
  closeInfos(info ?? undefined);
  if (!info) return;
  const open = info.getAttribute('aria-expanded') !== 'true';
  info.setAttribute('aria-expanded', String(open));
  if (open) placeTip(info.parentElement!);
  else info.parentElement!.classList.remove('is-tipped');
});
// An iPhone sends no click for a tap on plain text or empty space, so a touch there closes them too.
document.addEventListener('pointerdown', (event) => {
  if (!(event.target as HTMLElement | null)?.closest?.('.shelf__item')) closeInfos();
});
document.addEventListener('focusin', (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.matches?.('.shelf__item > .appicon')) placeTip(target.parentElement!);
});
document.addEventListener('focusout', (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.matches?.('.shelf__item > .appicon')) target.parentElement!.classList.remove('is-tipped');
});
document.addEventListener('keydown', (event) => {
  // Escape hides a description that is in the way, as a tooltip should.
  if (event.key === 'Escape') {
    for (const el of document.querySelectorAll('.is-tipped')) el.classList.remove('is-tipped');
    closeInfos();
  }
});

// Another tab of the site changed the pins.
addEventListener('storage', (event) => {
  if (event.key !== KEY) return;
  pins = readPins();
  apply();
});

// "Edit" does nothing without this script, so it appears with it.
for (const go of document.querySelectorAll<HTMLElement>('[data-pins-edit]')) go.hidden = false;
apply();
