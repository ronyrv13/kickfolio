// Looks inside every saved photo for anything a phone writes: location, date, model, captions. Changes nothing.
// Run: docker compose exec -T app node --input-type=module < scripts/check-metadata.mjs
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
for (const [folder, name] of [['gallery', 'Gallery'], ['media', 'Shoes']]) {
  const dir = join(process.env.DATA_DIR ?? 'data', folder), files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.webp')) : [], bad = [];
  for (const f of files) { const m = await sharp(join(dir, f)).metadata(); if (m.exif || m.xmp || m.iptc || m.tifftagPhotoshop || m.comments?.length) bad.push(f); }
  console.log(`${name}: ${files.length} files checked, ${bad.length} with metadata${bad.length ? `: ${bad.join(', ')}` : ''}`);
}
