// SPDX-License-Identifier: AGPL-3.0-or-later
// Passport Photo's screen. The person chooses a country and a photo, places a frame of that country's
// shape over it, with a guide for the head, and saves the photo or a sheet of copies to print.
// It sets the size a country asks for. It does not judge the photo and does not change the background:
// the passport office decides. The browser opens and writes the pictures. The arithmetic is in layout.ts. On a phone,
// once a photo is chosen, the shared phone editor (phoneeditor.ts): the photo with its frame and head guide, one bar
// (Country, Size, Rules), one slim line, and Save with the photo and the print sheet.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, dropZone, formatBytes, h, icon, notice, sizeLine } from '@usethiskit/tool-sdk/ui';
import { createCropFrame } from '@usethiskit/tool-sdk/cropframe';
import { outputSize } from '@usethiskit/tool-sdk/cropmath';
import { t } from '@usethiskit/tool-sdk/i18n';
import { createPhoneEditor, phoneWindow } from '@usethiskit/tool-sdk/phoneeditor';
import manifest from './manifest.ts';
import { COUNTRIES, type Country } from './countries.ts';
import { guessHere } from './guess.ts';
import { DPI, headGuide, mmToDots, PAPER, photoDots, shapeOf, sheetLayout, withDpi } from './layout.ts';

type Made = { bytes: Uint8Array; name: string };
const SVG = 'http://www.w3.org/2000/svg';
const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
const num = (n: number) => String(Number(n.toFixed(1)));
const mm = (n: number) => `${num(n)} mm`;

export function mount({ root, host }: FrameContext): void {
  let country: Country | null = null;
  let photo: { file: File; bitmap: ImageBitmap } | null = null;
  let single: Made | null = null;
  let sheet: Made | null = null;
  let run = 0;
  let timer = 0;
  /** On a phone: what the slim line holds (the country list, the frame's size, the rules), and the Save bar. */
  let sub: '' | 'country' | 'size' | 'rules' = '';
  let saving = false;
  /** Save saved the photo in its press, or is waiting for it to be made (then Photo is the bright one to tap). */
  let savedOnce = false;
  let awaiting = false;

  const problems = h('div', { class: 'picnotes' });
  const select = h(
    'select',
    { class: 'pickselect', id: 'pass-country' },
    h('option', { value: '', text: t('Choose a country') }),
    ...COUNTRIES.map((c) => h('option', { value: c.id, text: t(c.name) })),
  );
  // Says where the first choice came from, until the person chooses a country themselves.
  const guessNote = h('p', { class: 'picsettings__hint', id: 'pass-guess' });
  select.addEventListener('change', () => {
    chosen = true;
    guessNote.hidden = true;
    setCountry(COUNTRIES.find((c) => c.id === select.value) ?? null);
  });
  // What the country asks for. Open before a photo is chosen; once a photo is open it folds to one line, so the
  // photo being framed is on a phone's first screen. A tap opens it again.
  const facts = h('details', { class: 'passfacts', hidden: true, open: true });
  /** True once the person chose the country themselves: the note on where the first choice came from goes. */
  let chosen = false;

  const crop = createCropFrame({ onChange: () => later(), label: t('Your photo. The bright part inside the frame is what will be saved.') });
  // The photo's size, large, with a ring while it is made (docs/DESIGN.md). Advice goes in the line under it.
  const photoSize = sizeLine('hero');
  const status = h('p', { class: 'picstatus', role: 'status', 'aria-live': 'polite' });
  const photoButton = button(t('Download photo'), { kind: 'primary', size: 'lg', icon: 'download', onClick: () => single && host.save(single.name, single.bytes, 'image/jpeg') });
  const sheetButton = button(t('Download print sheet'), { kind: 'secondary', size: 'lg', icon: 'download', onClick: () => sheet && host.save(sheet.name, sheet.bytes, 'image/jpeg') });
  const sheetNote = h('p', { class: 'picsettings__hint', id: 'pass-sheet-note' });
  // A small drawing of the sheet as it will print: the paper, and where each copy goes.
  const preview = h('div', { class: 'passpaper' });
  const sheetPart = h(
    'div',
    { class: 'passsheet' },
    h('p', { class: 'picklabel', text: t('Print several on one sheet') }),
    preview,
    sheetNote,
    sheetButton,
  );
  const guideWords = h('p', { class: 'picsettings__hint' });

  const zone = dropZone({
    title: t('Drop your photo here'),
    touchTitle: t('Choose a photo'),
    hint: t('A photo of your face, looking straight at the camera, in front of a plain wall.'),
    buttonLabel: t('Choose a photo'),
    icon: 'image',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => addFiles(files, rejected),
  });
  const waiting = h('p', { class: 'passwait', hidden: true });
  const editor = h(
    'div',
    { class: 'passeditor', hidden: true },
    crop.element,
    photoSize.element,
    status,
    crop.sizeControl,
    guideWords,
    h('div', { class: 'picactions' }, photoButton, button(t('Choose another photo'), { kind: 'quiet', size: 'lg', onClick: resetPhoto })),
    sheetPart,
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  // ---------- the phone editor ----------
  const pe = createPhoneEditor({
    name: t('Passport'),
    root,
    onBack: () => (saving ? leaveSaving() : resetPhoto()),
    // One press saves the photo when it is made; still being made, the bar says Preparing, then offers Photo, bright.
    onSave: () => {
      saving = true;
      if (single) {
        host.save(single.name, single.bytes, 'image/jpeg');
        savedOnce = true;
        awaiting = false;
      } else awaiting = true;
      renderPhone();
    },
    onChange: () => renderPhone(),
  });
  const chooser = h('div', { class: 'picchooser' }, h('label', { class: 'picklabel', for: 'pass-country', text: t('Country') }), select, guessNote);
  const view = h(
    'section',
    { class: 'work passwork', 'aria-label': t('Passport Photo') },
    problems,
    // The file box comes first, so its button is on a phone's first screen. The country can be changed before or after.
    zone,
    chooser,
    facts,
    waiting,
    editor,
    pe.element,
  );
  root.append(view);
  acceptDrops(view, manifest.accepts, (files, rejected) => addFiles(files, rejected));
  host.onFiles((files) => addFiles(files, []));
  matchMedia('(min-width: 64rem)').addEventListener('change', () => show());
  host.primary(null);
  show();
  // Start with the country this device most likely belongs to: from its time zone, then its language,
  // otherwise the United States. Worked out here on the device; nothing is looked up.
  const guess = guessHere();
  select.value = guess.id;
  guessNote.textContent =
    guess.from === 'nothing' ? t('Chosen to start with. Choose the country that issues your passport.') : guess.from === 'time zone' ? t("Chosen from this device's time zone. Choose another if your passport is from somewhere else.") : t("Chosen from this device's language. Choose another if your passport is from somewhere else.");
  setCountry(COUNTRIES.find((c) => c.id === guess.id) ?? null);

  function show() {
    facts.open = !photo;
    guessNote.hidden = chosen || !!photo;
    zone.hidden = !!photo || !country;
    editor.hidden = !photo || !country;
    waiting.hidden = !!country;
    waiting.textContent = photo ? t('"{name}" is open. Choose a country above to place it.', { name: photo.file.name }) : t('Choose a country to begin.');
    host.busy(!!photo);
    renderPhone();
  }

  // ---------- the phone editor: the photo, its bar and its line ----------
  function leaveSaving() {
    saving = false;
    savedOnce = false;
    awaiting = false;
    renderPhone();
  }

  function renderPhone() {
    const on = phoneWindow() && !!photo && !!country;
    // The photo with its frame, the country list and the frame's size slider are in the editor on a phone.
    if (on && crop.element.parentElement !== pe.view) pe.view.prepend(crop.element);
    if (!on && crop.element.parentElement !== editor) editor.prepend(crop.element);
    if (!(on && sub === 'country' && !saving) && select.parentElement !== chooser) chooser.insertBefore(select, guessNote);
    if (!(on && sub === 'size' && !saving) && crop.sizeControl.parentElement !== editor) editor.insertBefore(crop.sizeControl, guideWords);
    pe.show(on);
    if (!on || !country) {
      saving = false;
      sub = '';
      return;
    }
    // Save is on while the photo is made or being made: pressed early, the bar says Preparing.
    pe.setSave(true, !!single);
    if (saving) {
      pe.bar([
        { id: 'save-back', label: t('Back'), icon: 'back', run: leaveSaving },
        { id: 'download', label: t('Photo'), aria: t('Download photo'), icon: 'download', primary: awaiting, disabled: !single, run: () => { if (single) host.save(single.name, single.bytes, 'image/jpeg'); savedOnce = true; awaiting = false; renderPhone(); } },
        ...(country.print ? [{ id: 'sheet', label: t('Sheet'), aria: t('Download print sheet'), icon: 'images' as const, disabled: !sheet, run: () => sheet && host.save(sheet.name, sheet.bytes, 'image/jpeg') }] : []),
        ...(host.canShare ? [{ id: 'share', label: t('Share'), icon: 'share' as const, disabled: !single, run: () => single && host.share(single.name, single.bytes, 'image/jpeg') }] : []),
      ], t('Save'));
      pe.words(single ? `${single.name} · ${formatBytes(single.bytes.length)}` : t('Preparing…'));
      return;
    }
    pe.bar([
      { id: 'country', label: t('Country'), icon: 'menu', pressed: sub === 'country', run: () => (sub = sub === 'country' ? '' : 'country') },
      { id: 'size', label: t('Size'), aria: t('Frame size'), icon: 'zoom-in', pressed: sub === 'size', run: () => (sub = sub === 'size' ? '' : 'size') },
      { id: 'rules', label: t('Rules'), aria: t('What {country} asks for', { country: t(country.name) }), icon: 'info', pressed: sub === 'rules', run: () => (sub = sub === 'rules' ? '' : 'rules') },
    ], t('Passport Photo'));
    const summary = facts.querySelector('.passfacts__summary')?.textContent ?? t(country.name);
    if (sub === 'country') pe.line('country', () => [h('label', { class: 'studio__slimlabel', for: 'pass-country', text: t('Country') }), select]);
    else if (sub === 'size') pe.line('size', () => [crop.sizeControl]);
    else if (sub === 'rules') pe.words([...facts.querySelectorAll('p')].map((p) => p.textContent).join(' '));
    // Advice that helps a decision (the part in the frame has too few dots), or the country and the photo's size.
    else if (status.textContent) pe.words(status.textContent);
    else pe.words(summary);
  }

  function setCountry(next: Country | null) {
    country = next;
    facts.hidden = !next;
    if (next) {
      const printed = next.print ? (next.sizeWords ? t(next.sizeWords) : t('{width} × {height} mm', { width: num(next.print.widthMm), height: num(next.print.heightMm) })) : '';
      const file = next.file ? t('{width} × {height} dots', { width: next.file.width, height: next.file.height }) : '';
      const head = !next.head
        ? t("{country}'s page gives no head size, so no head guide is drawn.", { country: t(next.name) })
        : next.head.unit === 'mm'
          ? t('Head {size}, {what}.', { size: next.headWords ? t(next.headWords) : t('{min} to {max} mm', { min: num(next.head.min), max: num(next.head.max) }), what: t(next.head.what) })
          : t('In it, {what}.', { what: t(next.head.what) });
      facts.replaceChildren(
        h('summary', { class: 'passfacts__summary' }, `${t(next.name)} · `, h('strong', { text: printed || file })),
        h(
          'p',
          { class: 'passfacts__size' },
          `${t('Sets the size that {country} asks for:', { country: t(next.called ?? next.name) })} `,
          ...(file && printed
            ? [t('{file} for the online form, and {printed} printed.', { file, printed }), ' ']
            : file
              ? [h('strong', { text: file }), `${t(', a file to upload. No printed size is given, so there is no print sheet.')} `]
              : [h('strong', { text: printed }), '. ']),
          head,
        ),
        ...(next.printWords ? [h('p', { class: 'passfacts__print', text: t(next.printWords) })] : []),
        h('p', { class: 'passfacts__bg' }, h('strong', { text: t('Background: {what}.', { what: t(next.background) }) }), ' ', t('This tool does not change the background.')),
        h('p', { class: 'passfacts__decides', text: t('The passport office decides whether a photo is accepted.') }),
        h('p', {
          class: 'passfacts__source',
          text: next.printSource
            ? t('Sources: {site} and {other}, checked 7 December 2026.', { site: next.source.site, other: next.printSource.site })
            : t('Source: {site}, checked 7 December 2026.', { site: next.source.site }),
        }),
      );
      sheetPart.hidden = !next.print;
      drawSheet(next);
      guideWords.textContent = next.head ? t('Move the frame and change its size until the top of the head touches the upper line and the chin sits in the shaded band.') : t('Move the frame and change its size so that your face is in the middle, with a little space above your head.');
      if (photo) crop.show(photo.bitmap, shapeOf(next));
      crop.setGuide(guideFor(next));
    }
    show();
    later(0);
  }

  /** Draws the sheet: the paper, a person in each copy, and the paper's name and how many copies it holds. */
  function drawSheet(c: Country) {
    if (!c.print) return;
    const layout = sheetLayout(PAPER, c.print);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'passpaper__pic');
    svg.setAttribute('viewBox', `-2 -2 ${num(layout.widthMm + 4)} ${num(layout.heightMm + 4)}`);
    svg.setAttribute('aria-hidden', 'true');
    const add = (parent: Element, tag: string, attrs: Record<string, string | number>) => {
      const el = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      parent.append(el);
      return el;
    };
    add(svg, 'rect', { class: 'passpaper__sheet', x: 0, y: 0, width: layout.widthMm, height: layout.heightMm, rx: 2 });
    const { widthMm: w, heightMm: hh } = c.print;
    // The cut lines, as on the printed sheet.
    const cuts = new Set<string>();
    for (const at of layout.copies) {
      for (const x of [at.x, at.x + w]) cuts.add(`M${num(x)} 0V${num(layout.heightMm)}`);
      for (const y of [at.y, at.y + hh]) cuts.add(`M0 ${num(y)}H${num(layout.widthMm)}`);
    }
    add(svg, 'path', { class: 'passpaper__cut', d: [...cuts].join('') });
    for (const at of layout.copies) {
      const g = add(svg, 'g', { transform: `translate(${num(at.x)} ${num(at.y)})` });
      add(g, 'rect', { class: 'passpaper__copy', width: w, height: hh });
      // A head and shoulders, so the drawing reads as a photo of a person.
      add(g, 'circle', { class: 'passpaper__person', cx: w / 2, cy: hh * 0.4, r: Math.min(w, hh) * 0.2 });
      add(g, 'path', { class: 'passpaper__person', d: `M${num(w * 0.18)} ${num(hh)} Q${num(w * 0.5)} ${num(hh * 0.56)} ${num(w * 0.82)} ${num(hh)} Z` });
    }
    const count = layout.copies.length;
    preview.replaceChildren(
      svg,
      h('span', { class: 'passpaper__name', text: `${PAPER.label} photo paper` }),
      h('span', { class: 'passpaper__count', text: count === 1 ? '1 copy' : `${count} copies` }),
    );
  }

  /** The head guide: a line for the top of the head, a band for the chin, and an oval between them. */
  function guideFor(c: Country): SVGElement | null {
    const g = headGuide(c);
    if (!g) return null;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    const add = (tag: string, attrs: Record<string, string | number>) => {
      const el = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      el.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(el);
    };
    const shape = shapeOf(c);
    const chin = (g.chinMin + g.chinMax) / 2;
    const ry = ((chin - g.top) / 2) * 100;
    add('rect', { x: 0, y: g.chinMin * 100, width: 100, height: (g.chinMax - g.chinMin) * 100, fill: 'rgba(255,255,255,0.28)' });
    // An oval about three quarters as wide as it is tall, in real proportions whatever the frame's shape.
    add('ellipse', { cx: 50, cy: (g.top * 100 + chin * 100) / 2, rx: (ry * 0.74) / shape, ry, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-dasharray': '6 4' });
    for (const y of [g.top, g.chinMin, g.chinMax]) add('line', { x1: 0, x2: 100, y1: y * 100, y2: y * 100, stroke: '#fff', 'stroke-width': 1.5 });
    add('line', { x1: 50, x2: 50, y1: 0, y2: 100, stroke: 'rgba(255,255,255,0.6)', 'stroke-width': 1, 'stroke-dasharray': '3 5' });
    return svg;
  }

  async function addFiles(files: File[], rejected: File[]) {
    problems.replaceChildren();
    for (const file of rejected) problems.append(notice('warn', t('"{name}" is not a picture this tool takes. It takes JPG, PNG and WebP.', { name: file.name })));
    const file = files[0];
    if (!file) return;
    if (files.length > 1) problems.append(notice('info', t('One photo at a time, so only "{name}" was opened.', { name: file.name })));
    let opened: ImageBitmap;
    try {
      opened = await createImageBitmap(file);
    } catch {
      problems.append(notice('error', t('"{name}" could not be opened as a picture. This tool takes JPG, PNG and WebP.', { name: file.name })));
      return;
    }
    photo?.bitmap.close();
    photo = { file, bitmap: opened };
    if (country) crop.show(opened, shapeOf(country));
    show();
    later(0);
    host.reveal();
  }

  function resetPhoto() {
    run++;
    saving = false;
    sub = '';
    photo?.bitmap.close();
    photo = null;
    single = null;
    sheet = null;
    problems.replaceChildren();
    host.primary(null);
    show();
    host.reveal();
  }

  function later(pause = 250) {
    run++;
    single = null;
    sheet = null;
    photoButton.disabled = true;
    sheetButton.disabled = true;
    host.primary(null);
    renderPhone();
    if (!photo || !country) return;
    photoSize.waiting();
    status.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(make, pause) as unknown as number;
  }

  async function make() {
    const mine = ++run;
    const c = country;
    const p = photo;
    if (!c || !p) return;
    const part = crop.crop();
    const wanted = photoDots(c);
    const { size, smaller } = outputSize(part, wanted);
    const slug = c.id;
    try {
      // The single photo, at the size the country asks for, or smaller when the part has fewer dots.
      const one = document.createElement('canvas');
      one.width = size.width;
      one.height = size.height;
      draw(one.getContext('2d')!, p.bitmap, part, 0, 0, size.width, size.height);
      const oneBlob = await toBlob(one);
      one.width = 0;
      if (!oneBlob) throw new Error(t('The browser could not write the photo.'));
      let oneBytes: Uint8Array = new Uint8Array(await oneBlob.arrayBuffer());
      if (c.print) oneBytes = withDpi(oneBytes, (size.width / c.print.widthMm) * 25.4);
      if (mine !== run) return;
      // A country that states a file size gets that file; otherwise the printed size names it.
      const label = c.file || !c.print ? `${size.width}x${size.height}` : c.print.widthMm === 50.8 ? '2x2in' : `${c.print.widthMm}x${c.print.heightMm}mm`;
      single = { bytes: oneBytes, name: `passport-photo-${slug}-${label}.jpg` };

      // The print sheet: copies at their real size in millimetres, with thin lines to cut along.
      if (c.print) {
        const layout = sheetLayout(PAPER, c.print);
        const page = document.createElement('canvas');
        page.width = mmToDots(layout.widthMm);
        page.height = mmToDots(layout.heightMm);
        const ctx = page.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, page.width, page.height);
        const w = mmToDots(c.print.widthMm);
        const hgt = mmToDots(c.print.heightMm);
        // Thin light grey lines to cut along, from edge to edge of the paper, along each photo's edges, so every
        // cut is one straight line and each photo keeps its exact size. With a gap they sit just outside the
        // photos; edge to edge they sit on the line where two photos meet. Drawn after the photos.
        for (const at of layout.copies) draw(ctx, p.bitmap, part, mmToDots(at.x), mmToDots(at.y), w, hgt);
        const off = layout.edgeToEdge ? 0 : 1;
        ctx.strokeStyle = '#c9ced6';
        ctx.lineWidth = 2;
        const xs = new Set<number>();
        const ys = new Set<number>();
        for (const at of layout.copies) {
          const x = mmToDots(at.x);
          const y = mmToDots(at.y);
          xs.add(x - off).add(x + w + off);
          ys.add(y - off).add(y + hgt + off);
        }
        ctx.beginPath();
        for (const x of xs) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, page.height);
        }
        for (const y of ys) {
          ctx.moveTo(0, y);
          ctx.lineTo(page.width, y);
        }
        ctx.stroke();
        const sheetBlob = await toBlob(page);
        page.width = 0;
        if (!sheetBlob) throw new Error(t('The browser could not write the print sheet.'));
        const sheetBytes = withDpi(new Uint8Array(await sheetBlob.arrayBuffer()), DPI);
        if (mine !== run) return;
        sheet = { bytes: sheetBytes, name: `passport-photos-${slug}-${PAPER.id}.jpg` };
        const each = c.sizeWords ? t(c.sizeWords) : t('{width} by {height}', { width: mm(c.print.widthMm), height: mm(c.print.heightMm) });
        sheetNote.textContent = layout.edgeToEdge
          ? t('{n} copies on {paper} photo paper, each {each}, touching each other and the edges of the paper, with thin light grey lines to cut along. Print it at actual size, without "fit to page" and without borderless enlarging, or the outer copies lose a little at their edges.', { n: layout.copies.length, paper: t(PAPER.label), each })
          : t('{n} copies on {paper} photo paper, each {each}, with thin light grey lines from edge to edge to cut along. Print it at full size, without "fit to page".', { n: layout.copies.length, paper: t(PAPER.label), each });
      }

      photoSize.set(oneBytes.length, { extra: `${size.width} × ${size.height}` });
      status.textContent = smaller
        ? t('The part in the frame has {have} dots, fewer than the {want} this size is made at. The photo is saved at {size}, because it is never made larger.', { have: `${part.width} × ${part.height}`, want: `${wanted.width} × ${wanted.height}`, size: `${size.width} × ${size.height}` }) + (c.print ? ` ${t('On the print sheet it is enlarged to its real size, so it may look soft.')}` : '')
        : '';
      photoButton.disabled = false;
      sheetButton.disabled = !sheet;
      host.primary({ label: t('Download photo'), enabled: true, run: () => single && host.save(single.name, single.bytes, 'image/jpeg'), element: photoButton });
      renderPhone();
    } catch (error) {
      if (mine !== run) return;
      photoSize.clear();
      status.textContent = error instanceof Error ? error.message : t('The photo could not be made.');
    }
  }

  function draw(ctx: CanvasRenderingContext2D, bitmap: ImageBitmap, part: { x: number; y: number; width: number; height: number }, x: number, y: number, w: number, hgt: number) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, hgt);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, part.x, part.y, part.width, part.height, x, y, w, hgt);
  }
}
