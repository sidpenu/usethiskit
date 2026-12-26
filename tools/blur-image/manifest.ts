// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'blur-image',
  name: 'Blur Image',
  family: 'image',
  icon: 'eye-slash',
  blurb: 'Black out or blur names, numbers and faces in a picture.',
  title: 'Blur or black out part of a picture, for good',
  description: 'Cover names, numbers and faces in a screenshot or photo. The covered parts are replaced in the picture itself, so they cannot be uncovered. Nothing is uploaded.',
  heading: 'Blur Image',
  lead: 'Cover the parts of a screenshot or photo that others should not see. They are replaced in the picture itself, and your picture never leaves this device.',
  accepts: [JPG, PNG, WEBP],
  produces: [JPG, PNG],
  needs: {
    // "Find faces" runs a WebAssembly engine. Its three files are fetched only when the button is pressed (docs/ARCHITECTURE.md#finding-faces).
    wasm: true,
    assets: [
      { name: 'faces-worker', worker: '@usethiskit/face-finder/worker', onDemand: true },
      { name: 'faces-runtime', package: 'onnxruntime-web', file: 'dist/ort-wasm-simd-threaded.wasm', onDemand: true },
      { name: 'faces-model', path: 'third-party/yunet/face_detection_yunet_2023mar.onnx', onDemand: true },
    ],
  },
  status: 'ready',
  // On a phone, once a picture is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['image-studio', 'remove-photo-location', 'jpg-to-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [
    { name: 'ONNX Runtime Web', license: 'MIT', url: 'https://github.com/microsoft/onnxruntime' },
    { name: 'YuNet face detector (OpenCV Zoo)', license: 'MIT', url: 'https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet' },
  ],
});
