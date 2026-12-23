// Screen approximations of the colour names printed on the boxes.
const HEX = {
  'adobe':'#b5654a','alpha orange':'#f0642d','anthracite':'#2f3136','asparagus':'#8a9a5b','baroque brown':'#5a3d2e','black':'#17181b','bliss pink':'#f0b8c4','blue':'#2f62b5','bright concord':'#4a4fa8','brown':'#6b4a36','burnt sienna':'#c0603a','cameo rose':'#d9a79c','carbon':'#3a3d42','carbon beluga':'#4b4d50','cargo khaki':'#6d6a4d','cement grey':'#a3a5a6','charred grey':'#4a4c4f','chrome':'#c3c8cc','cinnabar':'#b5472f','cinnamon':'#a45a2e','clay':'#b98a6c','clear':'#dfe8ea','clementine':'#f08a2c','cloud white':'#f2f3f2','coconut milk':'#ece5d6','cool grey':'#94999e','core black':'#17181b','cream':'#efe6d0','cream white':'#f0ead9','crystal sand':'#d8c8b0','cyber':'#cfe04a','dark loden':'#3e4a35','deep green':'#24493a','deep royal blue':'#1f3f94','diffused taupe':'#b3a196','dragon red':'#c22832','dusty sage':'#a3ad98','feather grey':'#c9cbca','fire red':'#cf2230','flash crimson':'#f0394e','flax':'#c99a5b','flint grey':'#8b9299','football grey':'#a9adaf','footwear white':'#f3f4f3','french blue':'#2f6fb0','game royal':'#1c4fb8','glacier blue':'#9fcbdc','gold metallic':'#b8944c','golden beige':'#cbb083','green':'#3f7a4a','grey':'#9b9ea1','gum':'#b9854f','gum medium brown':'#a87343','gum yellow':'#d9a552','gym red':'#b81f2d','hinoki beige':'#d9c3a0','hydrogen blue':'#8fb8de','hyper crimson':'#f4512c','infrared 23':'#f2505a','iron grey':'#5d6166','legion green':'#4d5b3c','light':'#dcdedd','light bone':'#dcd7c9','light graphite':'#5b5e62','light iron ore':'#a8a49f','light khaki':'#c9bf9e','light orewood brown':'#ddd2c0','light photo blue':'#4fa3e0','light smoke grey':'#c2c5c6','lucid red':'#ee3a37','medium grey':'#85898d','medium olive':'#6f6b45','metallic gold':'#b9964f','metallic silver':'#b9bec2','midnight navy':'#1b2a4a','muslin':'#e6dcc7','navy':'#1f2f5a','neon yellow':'#d8ee3c','neutral grey':'#aeb2b5','neutral olive':'#77764f','night indigo':'#2e3266','night navy':'#1a2340','obsidian':'#1d2a3f','off noir':'#2b2a2d','olive green':'#6c6f42','palomino':'#d9a066','particle grey':'#b9bbb9','persian violet':'#8c86bd','phantom':'#e4e0d5','photon dust':'#d9d9d5','pine green':'#14523f','plum eclipse':'#4f3a4f','pure platinum':'#d9dcdc','purple':'#6a4a9c','red':'#c5283a','ridgerock':'#8e7a68','safety orange':'#ff6a1a','sail':'#ece4d2','sandy pink':'#dfb3a4','semi blue burst':'#6fb4e6','semi lucid red':'#ef5a55','semi solar slime':'#c4e36a','sesame':'#cbb48c','signal green':'#4fe08a','silver':'#bcc1c4','silver metallic':'#b7bcc0','simple brown':'#8a6248','slate grey':'#6d7780','smokey mauve':'#a58a92','solar gold':'#f4b223','solar orange':'#f9762b','solar red':'#ef3b34','speed red':'#d8262c','speed yellow':'#f2c91e','sport royal':'#1e4fa6','steeple grey':'#8f8c88','stone blue':'#6f8fa6','summit white':'#eef0ee','tart':'#d8433f','team maroon':'#6a2130','tech grey':'#a7abab','total orange':'#f26a21','true red':'#c42030','tumbled grey':'#a29f98','university gold':'#f2b51d','university red':'#c4202f','varsity maize':'#f3c13a','varsity red':'#b51f30','varsity royal':'#2447a5','volt tint':'#e4f29a','washed teal':'#7fb3ae','white':'#f4f5f4','wolf grey':'#a6abaf','zero metallic':'#9a9da0',
  'yellow':'#f3cf2b','cave stone':'#b9a88f','moon particle':'#a3948b','golden harvest':'#c98a2e','university blue':'#7fb2de','shadow grey':'#7d8186','birch':'#ddd3bd','fudge':'#5b3a2c','black coffee':'#2e2320',
  'aluminum':'#9fc0d3','regency purple':'#5a4a8a','vapor green':'#b5e08a','dark raisin':'#4a2f3d','daybreak':'#8d93b8','light silver':'#cfd0ca','soft sky':'#b9d3e6','onix':'#7d858a','aurora onix':'#5f676b',
  'multi':'#e0a02a','color':'#3b8f7a',
};
// Colorways missing from the note, taken from the colour words in the shoe's own name.
const FROM_NAME = {
  'nike-air-zoom-pegasus-38-nathan-bell':'Game Royal/White/Black',
  'air-jordan-4-retro-cave-stone-and-black':'Light Orewood Brown/Black',
  'air-jordan-1-retro-low-zion-williamson-voodoo':'Purple/Semi Solar Slime/Black',
  'air-jordan-1-retro-low-chicago':'Varsity Red/White/Black',
  'asics-gel-nyc-white-soft-sky':'White/Hydrogen Blue',
  'air-jordan-5-black-carolina':'Black/Hydrogen Blue/White',
  'air-jordan-1-retro-high-og-sp-chicago-shadow':'Varsity Red/Black/Neutral Grey',
  'nike-nikecraft-general-purpose-shoe-pine-green-university-gold':'Pine Green/University Gold',
  'air-jordan-1-retro-high-og-game-royal':'Game Royal/Black',
  'nike-sb-air-force-1-navy-black':'Navy/Black',
  'new-balance-2011-bark':'Brown/Clay',
};
const UNKNOWN = ['#8d9297', '#c2c5c6'];

export function swatches(pair) {
  const text = pair.colorway ?? FROM_NAME[pair.slug];
  if (!text) return UNKNOWN;
  const found = text.split(/[/-]/).map((n) => HEX[n.trim().toLowerCase()]).filter(Boolean);
  const unique = [...new Set(found)];
  return unique.length > 1 ? unique : [...unique, ...UNKNOWN].slice(0, 2);
}

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000;
};
const spread = (hex) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...v) - Math.min(...v);
};
// A shoe box is printed in one loud colour. Use the liveliest one in the colorway, and the
// strongest contrast to it for the lid, so white-based shoes do not turn the wall white.
// House boxes. Nike general releases ship in plain orange or red boxes, not in the shoe's colours:
// orange for running and training, red for the lifestyle models. Approximate, and easy to override per shoe.
const ORANGE = { main: '#f2611c', lid: '#f2611c', mark: '#ffffff', lidMark: '#ffffff' };
const RED = { main: '#cf1f2b', lid: '#cf1f2b', mark: '#ffffff', lidMark: '#ffffff' };
const HOUSE = {
  Nike: ORANGE,
  Jordan: { main: '#1a1b1e', lid: '#1a1b1e', mark: '#d3202e', lidMark: '#d3202e' },
  adidas: { main: '#1f56b5', lid: '#1f56b5', mark: '#ffffff', lidMark: '#ffffff' },
  Asics: { main: '#1c2f73', lid: '#f1f2f1', mark: '#ffffff', lidMark: '#1c2f73' },
  'New Balance': { main: '#c8202f', lid: '#f1f2f1', mark: '#ffffff', lidMark: '#c8202f' },
  'Gully Labs': { main: '#e3cfa6', lid: '#b5472f', mark: '#141a24', lidMark: '#f6f7f6' },
};
const RUNNING = /Pegasus|Vomero|Tech Challenge|Rodriguez|G\.T\.|Mind 00/;
const SPECIAL = /^SB |LeBron|Kobe|Tiempo/;
function house(pair) {
  if (pair.brand !== 'Nike') return null;
  if (pair.slug === 'nike-air-zoom-pegasus-38-nathan-bell') return ORANGE; // the owner's own box
  if (pair.collab || SPECIAL.test(pair.model)) return null;
  return RUNNING.test(pair.model) ? ORANGE : RED;
}
const isGrey = (hex) => spread(hex) < 34 && light(hex) > 70 && light(hex) < 225;

export function boxColours(pair) {
  const read = (g) => (light(g) > 150 ? '#141a24' : '#ffffff');
  if (pair.boxMain) return { main: pair.boxMain, lid: pair.boxLid ?? pair.boxMain, mark: read(pair.boxMain), lidMark: read(pair.boxLid ?? pair.boxMain), all: swatches(pair) };
  const own = house(pair);
  if (own) return { ...own, all: swatches(pair) };
  const all = swatches(pair);
  const body = [...all].sort((a, b) => spread(b) - spread(a))[0];
  const main = spread(body) > 60 ? body : all[0];
  if (isGrey(main) && HOUSE[pair.brand]) return { ...HOUSE[pair.brand], all };
  const lid = all.filter((c) => c !== main).sort((a, b) => Math.abs(light(b) - light(main)) - Math.abs(light(a) - light(main)))[0];
  // print the mark in the shoe's own second colour when it reads clearly, else in white or ink
  const on = (ground, wish) => (Math.abs(light(wish) - light(ground)) > 90 ? wish : light(ground) > 140 ? '#141a24' : '#f6f7f6');
  return { main, lid, all, mark: on(main, lid), lidMark: on(lid, main) };
}
