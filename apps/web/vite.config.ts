import react from '@vitejs/plugin-react';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

const iconsVersion = crypto
  .createHash('sha256')
  .update(readFileSync(fileURLToPath(new URL('./public/img/icons.svg', import.meta.url))))
  .digest('hex')
  .slice(0, 10);

const brotliAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

const COMPRESSIBLE_EXT = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.mjs',
  '.otf',
  '.svg',
  '.ttf',
  '.txt',
  '.xml',
]);

async function walkFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function precompressAssets(): Plugin {
  let outDir = 'dist';
  return {
    name: 'sytime-precompress',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const files = await walkFiles(outDir);
      await Promise.all(
        files.map(async (file) => {
          const ext = path.extname(file).toLowerCase();
          if (!COMPRESSIBLE_EXT.has(ext)) return;
          const raw = await fs.readFile(file);
          if (raw.byteLength < 1024) return;
          const [br, gz] = await Promise.all([
            brotliAsync(raw, {
              params: {
                [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
                [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
              },
            }),
            gzipAsync(raw, { level: 9 }),
          ]);
          const tasks: Promise<unknown>[] = [];
          if (br.byteLength < raw.byteLength) tasks.push(fs.writeFile(`${file}.br`, br));
          if (gz.byteLength < raw.byteLength) tasks.push(fs.writeFile(`${file}.gz`, gz));
          await Promise.all(tasks);
        }),
      );
    },
  };
}

export default defineConfig({
  define: {
    __ICONS_VERSION__: JSON.stringify(iconsVersion),
  },
  plugins: [react(), precompressAssets()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/uploads': 'http://127.0.0.1:3000',
      '/menu-json-rules.md': 'http://127.0.0.1:3000',
    },
  },
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-maplibre', test: /node_modules[\\/]maplibre-gl[\\/]/, priority: 30 },
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 25,
            },
            { name: 'vendor-tanstack', test: /node_modules[\\/]@tanstack[\\/]/, priority: 20 },
            { name: 'vendor-md-editor', test: /node_modules[\\/]@uiw[\\/]/, priority: 18 },
            {
              name: 'vendor-markdown',
              test: /node_modules[\\/](react-markdown|remark-|rehype-|mdast-|hast-|micromark|unified|unist-)/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
});
