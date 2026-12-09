// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up pictures of faces for the tests of "Find faces" in Blur Image (docs/ARCHITECTURE.md#finding-faces).
//
// Where they come from: every face is drawn here, from ellipses, curves and gradients, by the code
// below, in a browser canvas. No photo is used, of anyone, and nothing is downloaded. The pictures
// are cartoon heads that the face finder (YuNet) happens to recognise as faces. They may be committed
// and published freely: they are our own work, under the project's licence.
//
// What they can and cannot show: that the tool finds faces, places ovals in the right places, covers
// them in the saved file and stays quiet on a picture with none. They say nothing about how well the
// finder does on real photos of real people, of any skin tone, age or lighting. That needs a set of
// consented photos (docs/ARCHITECTURE.md#finding-faces, point 4).
//
// Used by tests/make-fixtures.mjs (for the browser tests) and scripts/screenshots.mjs.

/** The faces of each picture: centre x, centre y, size (about the height of the head), skin colour, hair colour. */
export const FACE_PICTURES = {
  // Four people side by side, of different sizes and skin colours, and two plain shapes that are not faces.
  'faces.png': {
    width: 1600,
    height: 1000,
    type: 'image/png',
    faces: [
      [260, 420, 300, [224, 172, 140], '#2b1d14'],
      [700, 380, 240, [141, 85, 54], '#151010'],
      [1100, 430, 200, [255, 219, 180], '#a0662e'],
      [1420, 460, 150, [198, 134, 66], '#3b2a1c'],
    ],
    shapes: true,
  },
  // A large photo, as a phone takes them: 4000 by 3000 dots, six small heads far apart, two of them on
  // the borders between the parts the tool searches separately.
  'faces-large.jpg': {
    width: 4000,
    height: 3000,
    type: 'image/jpeg',
    faces: [
      [420, 600, 170, [224, 172, 140], '#2b1d14'],
      [1500, 900, 150, [141, 85, 54], '#151010'],
      [2280, 1450, 160, [255, 219, 180], '#a0662e'],
      [3500, 700, 150, [198, 134, 66], '#3b2a1c'],
      [900, 2300, 180, [92, 56, 38], '#0e0b0a'],
      [3200, 2350, 160, [234, 192, 160], '#5b3a1e'],
    ],
    shapes: true,
  },
};

/** The drawing, run inside the browser page. Kept as one function so it can be sent there whole. */
function draw(spec) {
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  const k = spec.height / 1000;
  const bg = ctx.createLinearGradient(0, 0, 0, spec.height);
  bg.addColorStop(0, '#cfd8dc');
  bg.addColorStop(1, '#8d9ba3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, spec.width, spec.height);
  const shade = (c, f) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * f)))).join(',')})`;
  const ellipse = (x, y, rx, ry, from = 0, to = Math.PI * 2) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, from, to);
    ctx.fill();
  };
  for (const [cx, cy, s, skin, hair] of spec.faces) {
    // Neck and shoulders.
    ctx.fillStyle = shade(skin, 0.8);
    ctx.fillRect(cx - s * 0.18, cy + s * 0.45, s * 0.36, s * 0.35);
    ctx.fillStyle = '#3a5a8c';
    ellipse(cx, cy + s * 1.05, s * 0.75, s * 0.35, Math.PI, 0);
    // Hair behind, ears, then the face with a soft shadow at its edge.
    ctx.fillStyle = hair;
    ellipse(cx, cy - s * 0.08, s * 0.47, s * 0.58);
    ctx.fillStyle = shade(skin, 0.9);
    for (const d of [-1, 1]) ellipse(cx + d * s * 0.4, cy + s * 0.02, s * 0.07, s * 0.12);
    const face = ctx.createRadialGradient(cx - s * 0.08, cy - s * 0.1, s * 0.05, cx, cy, s * 0.55);
    face.addColorStop(0, shade(skin, 1.12));
    face.addColorStop(0.7, shade(skin, 1));
    face.addColorStop(1, shade(skin, 0.72));
    ctx.fillStyle = face;
    ellipse(cx, cy, s * 0.4, s * 0.52);
    ctx.fillStyle = hair;
    ellipse(cx, cy - s * 0.42, s * 0.42, s * 0.18, Math.PI, 0);
    // Eyebrows.
    ctx.strokeStyle = 'rgb(60,40,30)';
    ctx.lineWidth = s * 0.035;
    ctx.lineCap = 'round';
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + d * s * 0.24, cy - s * 0.17);
      ctx.quadraticCurveTo(cx + d * s * 0.16, cy - s * 0.22, cx + d * s * 0.07, cy - s * 0.18);
      ctx.stroke();
    }
    // Eyes: a shadow, the white, the iris, the pupil and a glint.
    for (const d of [-1, 1]) {
      const ex = cx + d * s * 0.155;
      const ey = cy - s * 0.07;
      ctx.fillStyle = shade(skin, 0.85);
      ellipse(ex, ey, s * 0.11, s * 0.065);
      ctx.fillStyle = '#f4f1ec';
      ellipse(ex, ey, s * 0.085, s * 0.042);
      ctx.fillStyle = '#5a3b22';
      ellipse(ex, ey, s * 0.036, s * 0.036);
      ctx.fillStyle = '#111';
      ellipse(ex, ey, s * 0.017, s * 0.017);
      ctx.fillStyle = '#fff';
      ellipse(ex - s * 0.012, ey - s * 0.012, s * 0.008, s * 0.008);
    }
    // Nose and nostrils.
    ctx.strokeStyle = shade(skin, 0.7);
    ctx.lineWidth = s * 0.02;
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.02, cy - s * 0.05);
    ctx.quadraticCurveTo(cx + s * 0.07, cy + s * 0.09, cx + s * 0.03, cy + s * 0.12);
    ctx.stroke();
    ctx.fillStyle = shade(skin, 0.55);
    for (const d of [-1, 1]) ellipse(cx + d * s * 0.035, cy + s * 0.125, s * 0.018, s * 0.01);
    // Mouth.
    ctx.fillStyle = 'rgb(170,70,70)';
    ellipse(cx, cy + s * 0.27, s * 0.12, s * 0.04);
    ctx.strokeStyle = 'rgb(90,30,30)';
    ctx.lineWidth = s * 0.012;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.12, cy + s * 0.27);
    ctx.quadraticCurveTo(cx, cy + s * 0.3, cx + s * 0.12, cy + s * 0.27);
    ctx.stroke();
  }
  if (spec.shapes) {
    // Things that are not faces: a box and a round shape.
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(80 * k, 800 * k, 300 * k, 150 * k);
    ctx.fillStyle = '#e3b23c';
    ellipse(spec.width * 0.56, 850 * k, 70 * k, 70 * k);
  }
  return canvas.toDataURL(spec.type, 0.9).split(',')[1];
}

/** Draws every picture in a browser page and returns the files' bytes by name. */
export async function makeFacePictures(page) {
  const out = {};
  for (const [name, spec] of Object.entries(FACE_PICTURES)) out[name] = Buffer.from(await page.evaluate(draw, spec), 'base64');
  return out;
}
