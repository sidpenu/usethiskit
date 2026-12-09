// SPDX-License-Identifier: AGPL-3.0-or-later
// Remove Photo Location's screen. Photos are cleaned as soon as they are added, and each row
// says what was found in that photo and that a second look found nothing left.
// All processing happens in the worker (core.ts).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, h, icon, iconButton, messageOf, notice, plural, sizeLine, spinner } from '@usethiskit/tool-sdk/ui';
import { zipStore } from '@usethiskit/pdf-engine/zip';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import type { CleanResult, Finding } from './core.ts';

interface Photo {
  id: number;
  /** The name the cleaned copy is saved under. */
  name: string;
  original: string;
  result: CleanResult | null;
  error: string;
  preview: string;
  row: HTMLElement;
}

const MIME = 'image/jpeg';

/** "holiday.jpg" becomes "holiday-clean.jpg". */
function cleanName(name: string): string {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  return cleanFileName(`${base}-clean.jpg`, 'photo-clean.jpg');
}

/** A finding in the screen's language. The worker names it in English, which is also the key of its translation. */
const labelOf = (label: string) => {
  const more = /^(\d+) more hidden blocks$/.exec(label);
  return more ? t('{n} more hidden blocks', { n: Number(more[1]) }) : t(label);
};
const sentence = (f: Finding) => (f.detail ? t('{label}: {detail}', { label: labelOf(f.label), detail: t(f.detail) }) : labelOf(f.label));

export function mount({ root, host, engine }: FrameContext): void {
  const photos: Photo[] = [];
  let nextId = 1;
  let working = 0;

  const list = h('ul', { class: 'photolist', 'aria-label': t('Your photos') });
  const messages = h('div', { class: 'photomessages' });
  const summary = h('p', { class: 'work__count', role: 'status', 'aria-live': 'polite' });
  const addInput = fileInput(manifest.accepts, true, addFiles);
  const allButton = button(t('Download all'), { kind: 'primary', size: 'lg', icon: 'download', onClick: downloadAll });
  const addButton = button(t('Add more photos'), { kind: 'secondary', size: 'lg', icon: 'plus', onClick: () => addInput.click() });
  const againButton = button(t('Start again'), { kind: 'quiet', size: 'lg', onClick: reset });

  const zone = dropZone({
    title: t('Drop photos here'),
    touchTitle: t('Choose the photos to clean'),
    hint: t('JPG photos. You see what each one gives away, and get a clean copy.'),
    buttonLabel: t('Choose photos'),
    icon: 'image',
    accepts: manifest.accepts,
    multiple: true,
    touch: host.touch,
    onFiles: addFiles,
  });
  const filled = h(
    'div',
    { class: 'photofilled', hidden: true },
    summary,
    messages,
    list,
    h('div', { class: 'photoactions' }, allButton, addButton, againButton, addInput),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Cleaned on your device. Nothing was uploaded.')),
  );
  const view = h('section', { class: 'work photowork', 'aria-label': t('Remove Photo Location') }, zone, filled);
  root.append(view);
  acceptDrops(filled, manifest.accepts, addFiles);
  host.onFiles((files) => addFiles(files.filter((f) => /\.jpe?g$/i.test(f.name) || f.type === MIME), files.filter((f) => !(/\.jpe?g$/i.test(f.name) || f.type === MIME))));
  host.primary(null);

  function reset() {
    for (const p of photos) if (p.preview) URL.revokeObjectURL(p.preview);
    photos.length = 0;
    list.replaceChildren();
    messages.replaceChildren();
    refresh();
    host.reveal();
  }

  function refresh() {
    const done = photos.filter((p) => p.result);
    zone.hidden = photos.length > 0 || messages.childElementCount > 0;
    filled.hidden = !zone.hidden;
    allButton.hidden = done.length < 2;
    allButton.disabled = working > 0;
    host.busy(photos.length > 0);
    // While photos are being cleaned: the ring, and the words for screen readers only.
    if (working) summary.replaceChildren(spinner('md'), h('span', { class: 'visually-hidden', text: t('Cleaning {photos}…', { photos: plural(working, 'photo') }) }));
    else if (!done.length) summary.replaceChildren();
    else {
      const withLocation = done.filter((p) => p.result!.found.some((f) => f.kind === 'location')).length;
      const said = !withLocation
        ? t('None of them held a location.')
        : withLocation === done.length && done.length > 1
          ? t('All of them said where they were taken.')
          : withLocation === 1
            ? t('{photos} said where it was taken.', { photos: plural(withLocation, 'photo') })
            : t('{photos} said where they were taken.', { photos: plural(withLocation, 'photo') });
      summary.textContent = `${t('{photos} cleaned.', { photos: plural(done.length, 'photo') })} ${done.length === 1 ? (withLocation ? t('It said where it was taken.') : t('It held no location.')) : said}`;
    }
  }

  function addFiles(files: File[], rejected: File[] = []) {
    for (const file of rejected) messages.append(notice('warn', t('"{name}" is not a JPG photo, so it was not added. This tool cleans JPG photos only.', { name: file.name })));
    for (const file of files) void addOne(file);
    refresh();
  }

  async function addOne(file: File) {
    const photo: Photo = { id: nextId++, name: cleanName(file.name), original: file.name, result: null, error: '', preview: '', row: h('li', { class: 'photorow' }) };
    // Two photos with the same name must not overwrite each other in a ZIP.
    let n = 2;
    const dot = photo.name.lastIndexOf('.');
    while (photos.some((p) => p.name.toLowerCase() === photo.name.toLowerCase())) photo.name = `${cleanName(file.name).slice(0, dot)} (${n++}).jpg`;
    photos.push(photo);
    list.append(photo.row);
    working++;
    draw(photo);
    refresh();
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      photo.result = await engine.call<CleanResult>('clean', { bytes }, { transfer: [bytes.buffer] });
      photo.preview = URL.createObjectURL(new Blob([photo.result.bytes as BlobPart], { type: MIME }));
    } catch (error) {
      photo.error = messageOf(error);
    }
    working--;
    draw(photo);
    refresh();
  }

  function remove(photo: Photo) {
    if (photo.preview) URL.revokeObjectURL(photo.preview);
    photos.splice(photos.indexOf(photo), 1);
    photo.row.remove();
    refresh();
  }

  function draw(photo: Photo) {
    const removeButton = iconButton('x', t('Remove {name} from the list', { name: photo.original }), () => remove(photo));
    const name = h('p', { class: 'photorow__name', text: photo.original });
    if (photo.error) {
      photo.row.className = 'photorow is-failed';
      photo.row.replaceChildren(h('span', { class: 'photorow__thumb' }, icon('warning', 22)), h('div', { class: 'photorow__body' }, name, h('p', { class: 'photorow__problem', role: 'alert', text: photo.error })), h('div', { class: 'photorow__actions' }, removeButton));
      return;
    }
    const result = photo.result;
    if (!result) {
      photo.row.className = 'photorow is-working';
      photo.row.replaceChildren(h('span', { class: 'photorow__thumb' }, spinner('md')), h('div', { class: 'photorow__body' }, name, h('p', { class: 'visually-hidden', text: t('Looking inside…') })), h('div', { class: 'photorow__actions' }, removeButton));
      return;
    }
    photo.row.className = 'photorow is-done';
    const found = result.found.length
      ? [h('p', { class: 'photorow__meta', text: t('Removed from this photo:') }), h('ul', { class: 'photorow__found' }, ...result.found.map((f) => h('li', { class: f.kind === 'location' ? 'is-location' : '', text: sentence(f) })))]
      : [h('p', { class: 'photorow__meta', text: t('Nothing hidden was found in this photo. It is safe as it is.') })];
    const checked = result.left.length
      ? h('p', { class: 'photorow__problem', role: 'alert', text: t('Something could not be removed: {what}. Do not treat this copy as clean.', { what: result.left.map(sentence).join('; ') }) })
      : result.found.length
        ? h('p', { class: 'photorow__checked' }, icon('check', 16), h('span', { text: t('Checked again: nothing left. The picture itself is untouched.') }))
        : null;
    // The clean copy's size, with the original's beside it (docs/DESIGN.md).
    const size = sizeLine('row');
    size.set(result.bytesAfter, { before: result.bytesBefore });
    size.element.querySelector('[role="status"]')?.removeAttribute('role');
    const thumb = h('img', { class: 'photorow__thumb', src: photo.preview, alt: '', width: '64', height: '64', decoding: 'async' });
    photo.row.replaceChildren(
      thumb,
      h('div', { class: 'photorow__body' }, name, size.element, ...found, checked),
      h(
        'div',
        { class: 'photorow__actions' },
        button(t('Download'), { kind: 'secondary', size: 'sm', icon: 'download', ariaLabel: t('Download {name}', { name: photo.name }), onClick: () => host.save(photo.name, result.bytes, MIME) }),
        host.canShare ? button(t('Share'), { kind: 'secondary', size: 'sm', icon: 'share', ariaLabel: t('Share {name}', { name: photo.name }), onClick: () => host.share(photo.name, result.bytes, MIME) }) : null,
        removeButton,
      ),
    );
  }

  function downloadAll() {
    const done = photos.filter((p) => p.result);
    if (!done.length) return;
    const zip = zipStore(done.map((p) => ({ name: p.name, bytes: p.result!.bytes })));
    host.save('clean-photos.zip', zip, 'application/zip');
  }
}
