import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../../../', import.meta.url));

export async function syncAppIcon() {
  const html = await fs.readFile(path.join(root, 'apps/web/index.html'), 'utf8');
  const link = html.match(/<link\b[^>]*\brel=["']icon["'][^>]*>/i)?.[0];
  const href = link?.match(/\bhref=["']([^"']+)["']/i)?.[1];
  if (!href?.startsWith('/')) throw new Error('Website favicon must reference a public asset');
  const source = path.join(root, 'apps/web/public', href.split(/[?#]/)[0]);
  const output = path.join(
    root,
    'apps/ios/Sytime/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon.png',
  );
  await sharp(source, { density: 1024 })
    .resize(1024, 1024)
    .flatten({ background: '#ffffff' })
    .png()
    .toFile(output);
  console.log(`App icon synchronized from ${href}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await syncAppIcon();
}
