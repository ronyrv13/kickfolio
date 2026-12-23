// Turns Notes/myCollections.txt into data/raw.json, one record per pair.
// It never edits the note. Lines it does not understand end up in `extra`.
import { readFileSync, writeFileSync } from 'node:fs';

const [src = 'Notes/myCollections.txt', out = 'data/raw.json'] = process.argv.slice(2);
const lines = readFileSync(src, 'utf8').split(/\r?\n/).map((l) => l.trim());

const pairs = [];
let month = null;
let cur = null;
const start = (line) => pairs.push((cur = { line, month, title: [], extra: [] }));

let prevBlank = true;
lines.forEach((l, i) => {
  if (!l) { prevBlank = true; return; }
  const m = l.match(/^(\d{2})\/(\d{4})-$/);
  if (m) { month = `${m[2]}-${m[1]}`; cur = null; prevBlank = true; return; }
  if (!month) return; // file heading
  const isPrice = l.startsWith('₹');
  // A blank line starts a new pair, except when it only separates a price from its shoe.
  if (!cur || (prevBlank && !(isPrice && cur.price === undefined))) start(i + 1);
  prevBlank = false;

  let r;
  if (isPrice) {
    const [amount, ...rest] = l.slice(1).split('+');
    // "17,600", "15 245", "26.160" are thousands; "19,295.00" has paise.
    cur.price = Number(amount.trim().replace(/\.00$/, '').replace(/[ ,.]/g, ''));
    if (rest.length) cur.feesPending = true;
  } else if ((r = l.match(/^(?:SKU|Style)\s*[-: ]\s*(.+)$/i))) cur.sku = r[1].trim();
  else if ((r = l.match(/^(?:CW|Colorway1?)\s*[-: ]\s*(.+)$/i))) cur.colorway = r[1].trim();
  else if ((r = l.match(/^RD-\s*(.+)$/))) cur.released = r[1];
  else if ((r = l.match(/^(?:PF|Source)-\s*(.+)$/)) || (r = l.match(/^via\s+(.+)$/i))) {
    const s = r[1].match(/^(.*?)-?\s*UK ?([\d.]+)$/);
    cur.source = (s ? s[1] : r[1]).trim();
    if (s) cur.sizeUk = Number(s[2]);
  } else if ((r = l.match(/^(?:Size:\s*)?UK ?([\d.]+)$/))) cur.sizeUk = Number(r[1]);
  else if (cur.sku === undefined && cur.sizeUk === undefined && cur.price === undefined) {
    const s = l.match(/^(.*?)\s+UK ?([\d.]+)$/);
    cur.title.push(s ? s[1] : l);
    if (s) cur.sizeUk = Number(s[2]);
  } else cur.extra.push(l);
});

for (const p of pairs) p.title = p.title.join(' ');
writeFileSync(out, JSON.stringify(pairs, null, 1) + '\n');
console.log(`${pairs.length} pairs, total ₹${pairs.reduce((a, p) => a + (p.price || 0), 0).toLocaleString('en-IN')}`);
