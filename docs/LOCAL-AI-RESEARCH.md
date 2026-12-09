# Local AI research: background removal and face finding

Written 7 December 2026. Research only: nothing here is built, and no dependency was added. What was built from it is described in [finding faces](ARCHITECTURE.md#finding-faces).

## The question

Two features need a trained model:

1. **Passport Photo** (`tools/passport-photo/`): take the person out of the photo and put them on a plain colour.
2. **Blur Image** (`tools/blur-image/`): find every face in a picture, so "blur all faces" is one tap.

UseThisKit's rules decide what can be used:

- The model and the code that runs it are downloaded from UseThisKit's own site, once, and run on the visitor's device. Nothing is fetched from anyone else.
- They run in a worker inside the sealed frame ([security model](SECURITY-MODEL.md)). That frame may not connect to anything. The page around it fetches the big files and hands the bytes in.
- The model's own licence (not only the code's) must allow free public use and fit with AGPL-3.0. Non-commercial or research-only models are refused ([licensing](LICENSING.md)).
- Phones come first, iPhone included.

Every fact below was read on **7 December 2026** at the address shown. "Not stated" means the page did not say, not that the answer is no. Pages were read by an automated reader; where a page refused it, that is listed under "Not checked".

## How to read the licence column

From the combining rules in [licensing](LICENSING.md):

- **MIT, BSD, Apache-2.0:** allowed next to AGPL-3.0. Keep the copyright notice and licence text; for Apache-2.0, also carry over any `NOTICE` file.
- **Non-commercial (for example CC BY-NC) or "research only":** refused. Anyone may use, copy and run UseThisKit, commercially too, so a non-commercial licence cannot be met.
- A repository's licence does not prove the licence of the weights it links to. Where the weights are not named, the table says so.

## 1. Models that separate a person from the background

| Model | Weights licence, holder | Use in a free public site | Download | Works at | Hair and edges, in the source's words | Source |
|---|---|---|---|---|---|---|
| **MODNet** (photographic portrait matting) | Apache-2.0. The README says the code, models and demos are released under it. Maintained by Zhanghan Ke | Allowed | ONNX copy by Xenova: 6,632,188 bytes (8-bit), 12,984,781 bytes (half precision), 25.9 MB (full). Measured: 5.2 MB and 11.9 MB after gzip | Any size; 512 × 512 used in the test below | Not stated. It is a *matting* model: it gives a soft edge (how much of each pixel is person), which is what hair needs | github.com/ZHKKKe/MODNet ; huggingface.co/Xenova/modnet/tree/main/onnx |
| **MediaPipe Selfie Segmenter** (square) | Apache-2.0, Google | Allowed | 249,537 bytes | 256 × 256 | Not stated for hair. Model card: average overlap 95.6–96.7% across Fitzpatrick skin types 1–6. Out of scope: people over 4 m away | huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Square ; developers.google.com/edge/mediapipe/solutions/vision/image_segmenter |
| MediaPipe Selfie Segmenter (landscape) | Apache-2.0, Google | Allowed | 250,177 bytes | 144 × 256 | As above: 95.4–96.6% across skin types | huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Landscape |
| MediaPipe Hair Segmenter | Apache-2.0, Google | Allowed | 781,618 bytes | 512 × 512 | Hair only. "May miss thin hair strands, elongated braids, mohawks, or hair occluded by headwear." Overlap 75.2% (Western Africa) to 86.9% (Southern Asia) | huggingface.co/litert-community/MediaPipe-ImageSegmenter-Hair |
| MediaPipe Selfie Multiclass | Apache-2.0, Google | Allowed | 16,371,837 bytes | 256 × 256 | Its card puts "applications requiring pixel-perfect masks" out of scope. Overlap 68.3% (darkest Monk skin tones 9–10) to 79.2% (tone 6) | huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Multiclass |
| U2-Net / U2-Netp | Apache-2.0 for the repository. Weights not licensed separately | Allowed, on the repository licence | 176.3 MB / 4.7 MB | 320 × 320 | The human-segmentation version "won't give you hair-level accuracy" | github.com/xuebinqin/U-2-Net |
| IS-Net (DIS), general use | Apache-2.0 for code and metric. Weights not licensed separately. Dataset has its own terms (not read) | Unclear for the weights | Not stated by the project. IMG.LY ships it at about 40 MB and 80 MB | Not stated | Its README warns a released model "may not work well" on some targets, humans among them | github.com/xuebinqin/DIS |
| BiRefNet_lite | MIT | Allowed | 224 MB (full), 115 MB (half precision) | 1024 × 1024 | Not stated | github.com/ZhengPeng7/BiRefNet ; huggingface.co/onnx-community/BiRefNet_lite-ONNX/tree/main/onnx |
| BRIA RMBG-1.4 | "Creative Commons license for non-commercial use", BRIA AI | **Refused** | Not stated | 1024 × 1024 | Not stated | huggingface.co/briaai/RMBG-1.4 |
| BRIA RMBG-2.0 | CC BY-NC 4.0, BRIA AI | **Refused** | Not stated; weights behind a sign-up | 1024 × 1024 | Not stated | huggingface.co/briaai/RMBG-2.0 |
| @imgly/background-removal (a library around IS-Net) | Code AGPL-3.0, IMG.LY. Its `ThirdPartyLicenses.json` lists the ISNET model as MIT | Allowed | About 40 MB (small) or 80 MB (default). By default it downloads them from IMG.LY's own servers | Not stated | "Sometimes shows some artifacts" with the small model | github.com/imgly/background-removal-js |

**What this says.** Only two kinds are both licensed for us and small enough for a phone: MediaPipe's selfie models (a quarter of a megabyte, but they draw the outline on a 256 × 256 grid, which is coarse for a passport photo) and MODNet (6.6 MB, a soft edge made for portraits). The models known for the best edges (BiRefNet, IS-Net) are 40–224 MB. The best-known ready-made one (RMBG) is non-commercial.

## 2. Models that find faces

| Model | Weights licence, holder | Use in a free public site | Download | Works at | Accuracy and limits, in the source's words | Source |
|---|---|---|---|---|---|---|
| **YuNet** (OpenCV Zoo, 2023mar) | MIT, "Copyright (c) 2020 Shiqi Yu". Training code BSD-3-Clause | Allowed. Trained on WIDER FACE, whose terms could not be read | 232,589 bytes (202 KB after gzip) | 640 × 640, fixed (read from the file in the test). A newer 2026may file takes any size | WIDER FACE AP: easy 0.884, medium 0.866, hard 0.750. Finds faces "between around 10x10 to 300x300" pixels. No fairness evaluation published | github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet ; github.com/ShiqiYu/libfacedetection.train |
| MediaPipe BlazeFace, short range | Apache-2.0, Google | Allowed | 229,746 bytes | 128 × 128 | Built for faces within about 2 m, filling at least 20% of the picture. Its card puts "counting people in crowds" and "faces turned away" out of scope. Recall 94.7–100% across five skin-tone groups | huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range |
| MediaPipe BlazeFace, full range | Apache-2.0, Google | Allowed | 1,083,786 bytes | 192 × 192 | Faces up to about 5 m and at least 5% of the picture. Returns up to a fixed number (for example 10). Recall 98–100% across skin tones | huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Full-Range |
| Ultra-Light-Fast-Generic-Face-Detector-1MB | MIT (repository label; licence file not read) | Allowed | 1.04–1.1 MB | 320 × 240 or 640 × 480 | Hard-set AP 0.395–0.579, the authors' own figures. "Too small input resolution ... will greatly reduce the recall rate of small faces" | github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB |
| InsightFace SCRFD | Code Apache-2.0 / MIT. Models "available for non-commercial research purposes only" | **Refused** | Not stated | Any | Most accurate here (hard AP up to 0.853) | github.com/deepinsight/insightface |
| face-api.js TinyFaceDetector | MIT (repository label) | Allowed | About 190 KB | 128–608 | "Slightly less well on detecting small faces". No recent release listed | github.com/justadudewhohacks/face-api.js |

**What this says.** For "blur all faces" the hard case is the point: small faces at the back of a group photo, faces turned aside. YuNet is the strongest licensed model on that measure and is tiny. BlazeFace has better published fairness data, but its own card says it is for selfies and short distances, and puts crowds out of scope.

## 3. Runtimes: the code that runs a model in the browser

How UseThisKit makes workers matters here (`packages/tool-sdk/src/frame.ts`, `build.mjs`, `policy.ts`): each tool's worker is one **classic script made from text** (`new Worker(blob:)`), created inside a frame with an **opaque origin**. The frame's policy allows scripts **only by hash**, WebAssembly, workers from `blob:` only, and **no connection at all**. The site sends `Cross-Origin-Opener-Policy` but not `Cross-Origin-Embedder-Policy`, so the page is **not cross-origin isolated**: `SharedArrayBuffer`, and so multi-threaded WebAssembly, is not available. A runtime must therefore run in one thread, take its WebAssembly and its model as bytes, and never load another script by address.

| Runtime | Licence | Files to ship | Runs from bytes, no network | Threads | Fits the sealed worker | Source |
|---|---|---|---|---|---|---|
| **ONNX Runtime Web** 1.31.1 | MIT, Microsoft | `ort-wasm-simd-threaded.wasm` 14,848,852 bytes (3.8 MB after gzip) and `ort.wasm.bundle.min.mjs` 77,024 bytes. The WebGPU build is 29.5 MB more | Yes. `env.wasm.wasmBinary` takes the WebAssembly as bytes ("the `wasmPaths` property will be ignored"); a session takes the model as bytes | `numThreads = 1`: "no worker thread will be spawned". More threads need cross-origin isolation | **Yes, tested** (below) | onnxruntime.ai/docs/api/js/interfaces/Env.WebAssemblyFlags.html ; onnxruntime.ai/docs/tutorials/web/ ; npm package as downloaded |
| MediaPipe Tasks Vision 1.3.0 | Apache-2.0, Google | `vision_wasm_internal.wasm` 14.9 MB and a 337 kB loader script, plus a 156 kB bundle | Models yes (`modelAssetBuffer`). Its loader is given by address (`FilesetResolver`), which the sealed frame forbids. How it loads the loader is not stated | Not stated | Not tried. Would need the loader folded into the worker by hand | developers.google.com/edge/mediapipe/solutions/setup_web ; app.unpkg.com/@mediapipe/tasks-vision@1.3.0 |
| TensorFlow.js 4.22 | Apache-2.0, Google | Main script plus `tfjs-backend-wasm*.wasm`; sizes not read | WebAssembly given by path or file map. Loading from memory not confirmed | Threads need cross-origin isolation; otherwise "the backend will fallback to the WASM binary with SIMD-only support" | Not tried. The candidate models are not published in its format | github.com/tensorflow/tfjs ; github.com/tensorflow/tfjs/tree/master/tfjs-backend-wasm |
| OpenCV.js | Apache-2.0 (OpenCV 4.x) | Not read | Not read | Not read | Not tried | github.com/opencv/opencv/blob/4.x/LICENSE |
| Hand-written inference | Ours (AGPL) | Only the model | Yes | One | Possible for YuNet (a quarter-megabyte network of plain layers). Not realistic for MODNet | (no source: an engineering estimate) |

## What was tried, and what happened

A throwaway experiment ran **outside the repository**, in a temporary folder, on 7 December 2026. Nothing was installed into the repository: ONNX Runtime Web 1.31.1 was unpacked from npm into the temporary folder, the model files were downloaded there, and the repository's existing Playwright and esbuild were used only to run it. A copy of the script and its raw results is kept in the shared session notes folder, not in the repository.

**What it copied from UseThisKit.** A shell page with a policy like the real one. Inside it, a `srcdoc` frame with `sandbox="allow-scripts"` and the real frame policy: script by hash, `'wasm-unsafe-eval'`, `worker-src blob:`, `connect-src 'none'`. The frame turned the worker's source text into a `blob:` address and started a **classic** worker, as `frame.ts` does. ONNX Runtime's wasm bundle was turned into one classic script with esbuild, as the real build does with MuPDF. The shell fetched the WebAssembly file and three model files from its own server and handed the bytes to the frame, which passed them to the worker.

**What the worker did.** Set `wasmBinary` to the handed-over bytes and `numThreads` to 1, opened each model from bytes, and ran it twice on a made-up picture (a fixed pattern, not a photo).

**Results.** Desktop Windows PC; one thread; times in milliseconds.

| | Chromium 159 | Firefox 161 (installed) | WebKit 27.2 |
|---|---|---|---|
| Worker started, runtime loaded from bytes | Yes | Yes | Yes |
| Cross-origin isolated / SharedArrayBuffer | No / no | No / no | No / no |
| YuNet: open, first run, second run (640 × 640) | 243, 77, 42 | 144, 66, 49 | 128, 64, 44 |
| MODNet 8-bit: open, first, second (512 × 512) | 299, 1,123, 1,071 | 278, 1,385, 1,629 | 267, 1,194, 1,246 |
| MODNet half precision: open, first, second | 189, 1,937, 1,919 | 175, 2,098, 2,083 | 157, 1,942, 1,901 |
| Requests the server received | The page, its script, the four files | Same | Same |
| Requests to anywhere else | None (only the worker's own `blob:` address) | None | None |
| Errors in the console | None | None | None |

Every model gave outputs of the expected shapes: YuNet its twelve tables of candidate boxes and face points, MODNet a 512 × 512 mask.

**One finding to keep.** ONNX Runtime's bundle still contains a dynamic `import()` (for paths not used with one thread). It was never called. In the sealed frame it would be refused anyway, because scripts are allowed only by hash. A real build should check that it stays unused, as `build.mjs` already checks for leftover `import` statements.

**The first run failed, and the fault was mine.** The test page's own script contained the text `</script>` and was cut short. It was fixed and run again. The fault was in the experiment, not in any runtime.

## Not checked

- **Quality on real photos.** No real portrait or group photo was used. Nothing here shows how well MODNet handles hair, glasses, hats, dark or light skin against similar backgrounds, or poor light, or how many faces YuNet misses. The test proves the models *run*; it says nothing about how *well*.
- **Whether YuNet's boxes are right.** The decoding step that turns its tables into boxes was not written. Only the shapes of the outputs were checked.
- **Phones.** Nothing ran on a real iPhone or Android phone. Speed, memory use and whether iPhone Safari keeps a 15 MB WebAssembly runtime plus a model in memory are unknown. No primary source on iOS WebAssembly memory limits was found: webkit.org's blog index pages say nothing on it, and bugs.webkit.org was not read.
- **Phone-sized screens in Playwright.** The experiment ran at desktop size only.
- **WebGPU.** Not tried. It would need the 29.5 MB WebGPU build and is not available in every browser.
- **MediaPipe Tasks, TensorFlow.js, OpenCV.js.** Not run. The OpenCV.js documentation and the npm pages refused the automated reader (HTTP 403).
- **WIDER FACE terms.** YuNet was trained on WIDER FACE. Its homepage failed (a certificate error, and the old university address only points to it). Whether the dataset's terms reach the trained weights is not known. YuNet's own licence is MIT.
- **MODNet's training data** and the licence of that data: not stated on the pages read. The pretrained files are on Google Drive, which was not opened; the ONNX copies used are a community export by Xenova on Hugging Face, not files published by MODNet's author. Their fingerprints were recorded in the experiment, not compared with an original.
- **The MediaPipe model-card PDFs themselves.** Their licence and fairness figures were read from Hugging Face's pages that summarise them.
- **BiRefNet's licence file** (the repository label and the model page say MIT), **U2-Net's human model size**, **IS-Net's dataset terms**.
- **Passport rules on edited photos.** Whether a country accepts a photo whose background was replaced on a device was not researched. Some may not.
- **Memory and battery use**, and what happens when a large photo (for example 48 megapixels) is resized for the model on a phone.
