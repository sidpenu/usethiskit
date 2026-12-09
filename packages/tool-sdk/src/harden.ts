// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs before anything else in a tool frame: it is the first import of the
// frame's script, so no tool code can keep a copy of what is removed here.
//
// A browser's content policy governs fetch, images, sockets and navigation,
// but not WebRTC. A tool has no use for WebRTC, so it is taken away. Together
// with the sandbox (an inner frame is a stranger to its parent, so a fresh copy
// cannot be borrowed from one) this closes the last route out of the frame.
// See docs/SECURITY-MODEL.md and tests/e2e/sealed-frame.spec.ts.
for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'mozRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate', 'WebTransport']) {
  try {
    Object.defineProperty(globalThis, name, { value: undefined, configurable: false, writable: false });
  } catch {
    /* already locked */
  }
}

export {};
