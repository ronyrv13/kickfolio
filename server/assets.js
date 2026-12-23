// Adds a fingerprint of the file to its address (/site.js?v=1a2b3c4d), so a new version is never hidden by a browser's saved copy.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
export const asset = (path) => `${path}?v=${createHash('sha256').update(readFileSync(new URL(`../web/public${path}`, import.meta.url))).digest('hex').slice(0, 10)}`;
