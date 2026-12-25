// SPDX-License-Identifier: AGPL-3.0-or-later
// Two small HEIC photos for the tests. No browser and no Node can write HEIC, so these were written once,
// on 25 December 2026, by tests/heic-fixture.py (pillow-heif 1.9.0, which carries libheif 1.23.7 and x265)
// from a picture that script draws itself, and their bytes are kept here. No real photo is involved.
//
// Both show the same picture when opened: four quarters, red at the top left, green at the top right,
// blue at the bottom left and white at the bottom right. Both carry hidden details the way a phone
// writes them: a camera name and a place.
//   UPRIGHT  64 wide, 48 high, stored as shown.
//   TURNED   stored on its side (64 by 48) with the note "turn me a quarter", as a phone held upright
//            stores a photo. Shown, it is 48 wide and 64 high.

const UPRIGHT =
  'AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAb5tZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIA' +
  'AQAAAAAB4gABAAAAAAAAARcAAgAAAAAC+QABAAAAAAAAALoAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABodmMxAAAAABVpbmZlAgAAAQACAABFeGlm' +
  'AAAAAA5waXRtAAAAAAABAAAA/WlwcnAAAADdaXBjbwAAAHZodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroC' +
  'QGEAAQAqQgEBA3AAAAMAkAAAAwAAAwAeoCCBBZbq5Ka5uAhoMCAAAAMDIAAAAwAhYgABAAZEAcFzwIkAAAATY29scm5jbHgAAQANAAaAAAAAFGlzcGUAAAAA' +
  'AAAAQAAAAEAAAAAoY2xhcAAAAEAAAAABAAAAMAAAAAEAAAAAAAAAAv////AAAAACAAAAEHBpeGkAAAAAAwgICAAAABhpcG1hAAAAAAAAAAEAAQWBAgMFhAAA' +
  'ABppcmVmAAAAAAAAAA5jZHNjAAIAAQABAAAB2W1kYXQAAAETKAGvBjha97bfxKT///ZHPof1U/onRW/GlY2qvQKt9+blH/+WGI7Rdun/zPN0V1gWysDj+xvs' +
  'fN8P/5o33VRL/27H0SXzZJM+jA21G6fZOQQSpyUFUWz9c/u2vdwW//pvJi8ZJbOd+pevE3Uy67Z+kB9Qxy/fM+PlgOxC8/bRmyfdoWEyhSTcC+mN/pCGbjC0' +
  'LHoqt7F6z4nfPkV3VAX4z8tUQJam9Y1HeBfNS6ErVzYzzhLFBsFNwUJU0Hqp7Yp4Pd3g/vMpZT7ObkZSmQ//jDmf086mTb5NmUdl/8szzA5QzRlFLE7YMxhm' +
  '+uGYY0ny4WZv26kjKQAYYX/VOPwP4X4Hq//krLGXMTg5RIKlUHXNVJ0AAAAGRXhpZgAATU0AKgAAAAgAAwEPAAIAAAAXAAAAMgESAAMAAAABAAEAAIglAAQA' +
  'AAABAAAASgAAAABVc2VUaGlzS2l0IHRlc3QgY2FtZXJhAAAABAABAAIAAAACTgAAAAACAAUAAAADAAAAgAADAAIAAAACRQAAAAAEAAUAAAADAAAAmAAAAAAA' +
  'AAAwAAAAAQAAADMAAAABAAAAHgAAAAEAAAACAAAAAQAAABEAAAABAAAAKAAAAAE=';

const TURNED =
  'AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAchtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIA' +
  'AQAAAAAB7AABAAAAAAAAAPMAAgAAAAAC3wABAAAAAAAAALoAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABodmMxAAAAABVpbmZlAgAAAQACAABFeGlm' +
  'AAAAAA5waXRtAAAAAAABAAABB2lwcnAAAADmaXBjbwAAAHZodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroC' +
  'QGEAAQAqQgEBA3AAAAMAkAAAAwAAAwAeoCCBBZbq5Ka5uAhoMCAAAAMDIAAAAwAhYgABAAZEAcFzwIkAAAATY29scm5jbHgAAQANAAaAAAAAFGlzcGUAAAAA' +
  'AAAAQAAAAEAAAAAoY2xhcAAAAEAAAAABAAAAMAAAAAEAAAAAAAAAAv////AAAAACAAAAEHBpeGkAAAAAAwgICAAAAAlpcm90AwAAABlpcG1hAAAAAAAAAAEA' +
  'AQaBAgMFhIYAAAAaaXJlZgAAAAAAAAAOY2RzYwACAAEAAQAAAbVtZGF0AAAA7ygBrwY4Wve23yYH//9e3f/+6USJ0VvxpWNqr4aaffW/7PEjovfn/ZtMqAov' +
  'hBYqss/3cnNmzVVWG/80b7s3wkbCmBZr3n77v0a7Lz/IEfH/Nv9iFTbBNV5QkjlclJh9c/8Aa9486Pa3wVpieIwL/6RIs4CgzDgM/qvHh3W8xbLXD6Nph9mU' +
  'f/d6jL/NYY/xRHlFo1na+Pr/c+9JUPrx0kddZNvCc6+fr2ECwglPW75pv/KwgjZ3SU5mIl/mVGjWwXq+KlpKB/wrq46nZeF+6m/FDRFu67F0AtUjBAwoW4Rl' +
  'cTSJpcAv/RJszG7BxccVAAAABkV4aWYAAE1NACoAAAAIAAMBDwACAAAAFwAAADIBEgADAAAAAQAGAACIJQAEAAAAAQAAAEoAAAAAVXNlVGhpc0tpdCB0ZXN0' +
  'IGNhbWVyYQAAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAIAAAwACAAAAAkUAAAAABAAFAAAAAwAAAJgAAAAAAAAAMAAAAAEAAAAzAAAAAQAAAB4AAAABAAAA' +
  'AgAAAAEAAAARAAAAAQAAACgAAAAB';

const bytesOf = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The photo stored as shown: 64 by 48. */
export const uprightHeic = (): Uint8Array<ArrayBuffer> => bytesOf(UPRIGHT);
/** The photo stored on its side: 48 by 64 once it is turned upright. */
export const turnedHeic = (): Uint8Array<ArrayBuffer> => bytesOf(TURNED);

/** The colours of the four quarters, as red, green and blue: top left, top right, bottom left, bottom right. */
export const QUARTERS = [[220, 30, 30], [30, 170, 60], [30, 60, 220], [240, 240, 240]] as const;
