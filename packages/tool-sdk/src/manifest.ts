// SPDX-License-Identifier: AGPL-3.0-or-later
// The description every tool gives of itself. Pages, lists, search, the sitemap
// and the security policy are all generated from this. See docs/ARCHITECTURE.md#the-tool-contract.

export type Family = 'pdf' | 'image' | 'data' | 'text' | 'file' | 'safe';

/** A kind of file a tool reads or writes. */
export interface FileKind {
  /** Short label shown to people, for example "PDF". */
  label: string;
  mime: string;
  /** Lower-case extensions without the dot. */
  ext: string[];
}

/**
 * A large file the tool's engine needs, such as a WebAssembly binary. It comes from one of three places:
 * a file inside an npm package, a file kept in this repository, or a worker script the build makes.
 */
export type EngineAsset = {
  /** Name the tool asks for at run time. */
  name: string;
  /**
   * Fetched only when the tool asks for it (`host.load`), not with the page, so visitors who never use
   * the feature never download it. The offline copy keeps it only once it has been used (docs/SECURITY-MODEL.md#the-offline-copy).
   */
  onDemand?: boolean;
} & (
  | {
      /** npm package that contains the file. Looked up from the engine packages in packages/. */
      package: string;
      /** Path of the file inside that package. */
      file: string;
    }
  | {
      /** A file kept in this repository, from its root, for example a model under third-party/. */
      path: string;
    }
  | {
      /**
       * A module whose `api` becomes a second worker the tool's frame starts itself (`startWorker`).
       * Built like the tool's own worker. For third-party code only the tool needs on demand.
       */
      worker: string;
    }
);

/** Someone else's work that the tool is built on. Shown on the tool's page. */
export interface Credit {
  name: string;
  license: string;
  url: string;
}

export interface ToolManifest {
  /** Folder name, and the page address: /<id>/. Never changes once public. */
  id: string;
  /** Short name for lists, for example "Merge PDF". */
  name: string;
  family: Family;
  /** Phosphor icon name. */
  icon: string;
  /** One line for cards and lists. */
  blurb: string;
  /** Page <title>, without the site name. The task first, in the searcher's words. */
  title: string;
  /** Meta description. */
  description: string;
  /** The page's h1. */
  heading: string;
  /** One or two sentences under the h1. */
  lead: string;
  accepts: FileKind[];
  produces: FileKind[];
  /** What the tool needs from the browser. The security policy is built from this. */
  needs: {
    /** True when the tool runs WebAssembly. */
    wasm: boolean;
    assets: EngineAsset[];
  };
  /** Only "ready" tools get a page. */
  status: 'ready' | 'test';
  /** Other tool ids to suggest on this tool's page. */
  related: string[];
  /**
   * 'workspace': on a computer the tool's frame takes the full width of the window and the window's height, and the
   * tool lays itself out inside that (PDF Studio, docs/ARCHITECTURE.md#the-two-studios). Other tools leave it out. Phones are not affected.
   */
  layout?: 'workspace';
  /**
   * True for an editor that should fill a phone's screen while it holds the visitor's work (Image Studio). On a
   * window under 64rem wide, while the tool says it is busy, the page shows only the tool, edge to edge, and the
   * browser's Back returns to the normal page (packages/tool-sdk/src/shell.ts). Other tools leave it out.
   */
  phoneEditor?: true;
  /**
   * True for the main tool of its kind of file (PDF Studio). Wherever tools are listed, its icon is drawn filled in
   * the family's colour, so that it stands out from the single-purpose tools. Other tools leave it out.
   */
  standout?: boolean;
  /** SPDX id of the tool's own code. */
  license: string;
  credits: Credit[];
}

export const defineTool = (manifest: ToolManifest): ToolManifest => manifest;

export const PDF: FileKind = { label: 'PDF', mime: 'application/pdf', ext: ['pdf'] };
export const JSON_FILE: FileKind = { label: 'JSON', mime: 'application/json', ext: ['json'] };
export const JPG: FileKind = { label: 'JPG', mime: 'image/jpeg', ext: ['jpg', 'jpeg'] };
export const PNG: FileKind = { label: 'PNG', mime: 'image/png', ext: ['png'] };
export const WEBP: FileKind = { label: 'WebP', mime: 'image/webp', ext: ['webp'] };
/** The photos an iPhone saves. Some devices give them no type at all, so the ending decides as well. */
export const HEIC: FileKind = { label: 'HEIC', mime: 'image/heic', ext: ['heic'] };
export const HEIF: FileKind = { label: 'HEIF', mime: 'image/heif', ext: ['heif', 'hif'] };
export const ZIP: FileKind = { label: 'ZIP', mime: 'application/zip', ext: ['zip'] };
export const TEXT: FileKind = { label: 'TXT', mime: 'text/plain', ext: ['txt'] };

/** True when a file looks like one of the given kinds, by type or by extension. */
export function matchesKind(file: { name: string; type: string }, kinds: FileKind[]): boolean {
  const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase() : '';
  return kinds.some((k) => (file.type && file.type === k.mime) || k.ext.includes(ext));
}

/** The value for an <input type="file" accept="…"> that takes these kinds. */
export function acceptAttribute(kinds: FileKind[]): string {
  return kinds.flatMap((k) => [k.mime, ...k.ext.map((e) => '.' + e)]).join(',');
}
