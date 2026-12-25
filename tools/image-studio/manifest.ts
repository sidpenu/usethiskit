// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'image-studio',
  name: 'Image Studio',
  family: 'image',
  icon: 'image',
  blurb: 'Crop, turn, brighten, hide a part and resize photos, all in one place.',
  title: 'Photo editor: crop, rotate, brighten and resize pictures',
  description: 'Crop, rotate, straighten, brighten, blur a part and resize one photo or several in one place, then save as JPG, PNG or WebP. Nothing is uploaded.',
  heading: 'Image Studio',
  lead: 'Open one picture or several, crop, turn, brighten, hide a part and resize, then save. Your pictures never leave this device.',
  accepts: [JPG, PNG, WEBP],
  produces: [JPG, PNG, WEBP, ZIP],
  needs: {
    // "Find faces" in the Hide tool runs a WebAssembly engine. Its three files are fetched only when the button is pressed (docs/ARCHITECTURE.md#finding-faces).
    wasm: true,
    assets: [
      { name: 'faces-worker', worker: '@usethiskit/face-finder/worker', onDemand: true },
      { name: 'faces-runtime', package: 'onnxruntime-web', file: 'dist/ort-wasm-simd-threaded.wasm', onDemand: true },
      { name: 'faces-model', path: 'third-party/yunet/face_detection_yunet_2023mar.onnx', onDemand: true },
    ],
  },
  status: 'ready',
  // The main picture tool: its tile is filled in the picture family's colour wherever tools are listed, as PDF Studio's is.
  standout: true,
  // On a phone, the editor fills the screen while pictures are open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['resize-image', 'compress-image', 'blur-image'],
  license: 'AGPL-3.0-or-later',
  credits: [
    { name: 'ONNX Runtime Web', license: 'MIT', url: 'https://github.com/microsoft/onnxruntime' },
    { name: 'YuNet face detector (OpenCV Zoo)', license: 'MIT', url: 'https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet' },
  ],
});
