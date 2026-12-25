# SPDX-License-Identifier: AGPL-3.0-or-later
# Writes the HEIC photos the tests use. Nothing in Node or a browser can write HEIC, so they were written
# once, on 25 December 2026, with pillow-heif 1.9.0 (which carries libheif 1.23.7 and the x265 encoder),
# from pictures our own scripts draw. No real photo is involved. The results are kept in the repository:
#   tools/heic-to-jpg/fixture.ts   two tiny photos of four coloured quarters, as text (printed by this script)
#   tests/heic/*.heic              three drawn landscapes, from the PNGs tests/make-fixtures.mjs draws
# Run by hand, only if those photos ever need to be made again. It is not part of the build or the tests:
#   python -m pip install pillow pillow-heif
#   node tests/make-fixtures.mjs
#   python tests/heic-fixture.py
import base64, io, os
from PIL import Image, ImageDraw
import pillow_heif

pillow_heif.register_heif_opener()
here = os.path.dirname(os.path.abspath(__file__))


def quarters(w, h):
    im = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w // 2 - 1, h // 2 - 1], fill=(220, 30, 30))      # top left: red
    d.rectangle([w // 2, 0, w - 1, h // 2 - 1], fill=(30, 170, 60))      # top right: green
    d.rectangle([0, h // 2, w // 2 - 1, h - 1], fill=(30, 60, 220))      # bottom left: blue
    d.rectangle([w // 2, h // 2, w - 1, h - 1], fill=(240, 240, 240))    # bottom right: white
    return im


def details(orientation, place=True):
    """Hidden details as a phone writes them: how the photo is turned, a camera name and a place."""
    ex = Image.Exif()
    ex[0x0112] = orientation
    ex[0x010F] = 'UseThisKit test camera'
    if place:
        ex[0x8825] = {1: 'N', 2: (48.0, 51.0, 30.0), 3: 'E', 4: (2.0, 17.0, 40.0)}
    return ex.tobytes()


def heic(im, quality, orientation=1):
    out = io.BytesIO()
    im.save(out, format='HEIF', quality=quality, exif=details(orientation))
    return out.getvalue()


# The two tiny photos. The second is stored on its side, as a phone held upright stores a photo: the file
# says "turn me a quarter to show me", and pillow-heif writes that as the HEIC's own turn (irot).
side = quarters(48, 64).transpose(Image.Transpose.ROTATE_90)
assert side.size == (64, 48)
for name, data in [('UPRIGHT', heic(quarters(64, 48), 90)), ('TURNED', heic(side, 90, 6))]:
    text = base64.b64encode(data).decode()
    print(f'const {name} =')
    print(' +\n'.join(f"  '{text[i:i + 120]}'" for i in range(0, len(text), 120)) + ';\n')

# The three landscapes, at the size and quality that keeps each under 20 KB. The third is stored on its side.
os.makedirs(os.path.join(here, 'heic'), exist_ok=True)
for name, source, size, turned in [('scene', 'scene.png', (960, 640), False), ('dusk', 'scene-dusk.png', (960, 640), False), ('sea-turned', 'scene-sea.png', (640, 852), True)]:
    im = Image.open(os.path.join(here, 'fixtures', 'out', source)).convert('RGB').resize(size, Image.LANCZOS)
    if turned:
        im = im.transpose(Image.Transpose.ROTATE_90)
    data = heic(im, 45, 6 if turned else 1)
    with open(os.path.join(here, 'heic', f'{name}.heic'), 'wb') as f:
        f.write(data)
    print(name, len(data), 'bytes')
