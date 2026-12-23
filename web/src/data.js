export const site = JSON.parse(document.getElementById('data').textContent);
const raw = site.pairs;
import { boxColours } from './colours.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
export const monthIndex = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;

const every = raw.map((p) => ({
  ...p,
  title: p.nickname ?? p.model,
  full: [p.model, p.nickname].filter(Boolean).join(' '),
  short: [p.model.replace('Air Jordan', 'Jordan').replace(/ (Retro|High|Low|OG|SP|Pro|EP|PF)\b.*$/, ''), p.nickname].filter(Boolean).join(' '),
  sizeText: `UK ${p.size}`,
  ...boxColours(p),
}));
// The wall, the counter and the collection hold pairs that have arrived. The rest wait in their own section.
export const pairs = every.filter((p) => p.status === 'owned');
export const waiting = every.filter((p) => p.status === 'on_the_way');
export const shelf = [...pairs, ...waiting];
shelf.forEach((p, i) => { p.index = i; });

const quarter = (m) => `${m.slice(0, 4)}-${Math.floor((Number(m.slice(5)) - 1) / 3)}`;
const SPAN = ['January to March', 'April to June', 'July to September', 'October to December'];
export const months = [...Map.groupBy(pairs, (p) => p.month)].map(([month, list]) => ({ month, list }));
export const quarters = [...Map.groupBy(pairs, (p) => quarter(p.month))].map(([key, list]) => ({
  year: key.slice(0, 4), name: SPAN[key.slice(5)], list, first: list[0].month, last: list.at(-1).month,
}));
