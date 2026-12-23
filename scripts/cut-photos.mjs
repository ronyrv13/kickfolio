// Makes the background-free copies for photos that do not have one yet. Best run on a Mac (see tools/cutout.swift).
import { all, db } from '../server/db.js';
import { cutOut } from '../server/photos.js';
const todo = all('SELECT file FROM images WHERE cut = 0 ORDER BY shoe_id, position').map((i) => i.file);
let done = 0, kept = 0;
await Promise.all(Array.from({ length: 4 }, async () => { for (let f; (f = todo.shift());) { try { if (await cutOut(f)) done++; else kept++; } catch (e) { kept++; console.log(f, e.message.slice(0, 120)); } } }));
console.log(done, 'cut out,', kept, 'left as they are (close-ups and busy photos)');
db.close();
