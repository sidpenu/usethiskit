// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://usethiskit.com',
  trailingSlash: 'always',
  // Every style sheet and script is a separate file from our own origin, so
  // each page's security policy can simply say 'self' (docs/SECURITY-MODEL.md).
  build: { format: 'directory', inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
  devToolbar: { enabled: false },
  server: { host: 'localhost', port: 4173 },
});
