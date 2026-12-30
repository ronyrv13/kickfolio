// Tells Rony on Telegram when a visitor does something. It only sends: nothing can be done to the site from Telegram.
// Never put an email address or a purchase price in a message. They stay in the admin.
const SOON = 2_000, LIKES = 120_000, GAP = 60_000, AGAIN = 300_000, MOST = 12;
const keys = () => [process.env.TELEGRAM_BOT_TOKEN?.trim(), process.env.TELEGRAM_CHAT_ID?.trim()];
export const telegramReady = () => keys().every(Boolean);

// Returns null when it worked, otherwise the reason. The address holds the token, so it must never reach a log.
async function send(text) {
  const [token, chat] = keys();
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }),
    });
    if (r.ok) { console.log(`${new Date().toISOString()} Telegram: message sent`); return null; }
    return { later: r.status === 429 || r.status >= 500, why: { 400: 'Telegram does not know this chat ID. Send your bot a message first, then check TELEGRAM_CHAT_ID.', 401: 'Telegram refused the token. Check TELEGRAM_BOT_TOKEN.', 403: 'The bot may not write to you. Open it in Telegram and press Start.', 404: 'Telegram refused the token. Check TELEGRAM_BOT_TOKEN.' }[r.status] ?? `Telegram answered ${r.status}.` };
  } catch { return { later: true, why: 'Telegram could not be reached.' }; }
}

let news = [], more = 0, likes = new Map(), timer = null, due = Infinity, last = -Infinity;
function plan(wait) {
  const at = Math.max(Date.now() + wait, last + GAP); // at most one message a minute, however busy it gets
  if (at >= due) return;
  clearTimeout(timer); due = at; timer = setTimeout(flush, at - Date.now()); timer.unref();
}
// Telegram reads a little HTML, so whatever a visitor typed is made harmless first.
const safe = (s) => String(s).replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[x]);
const short = (s, max = 250) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max)}…` : t; };
const when = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const HELLO = '👋 Hello Rony, this is Kickfolio.';
const people = ({ names, guests }) => {
  const l = [...names].slice(0, 5); if (names.size > 5) l.push(`${names.size - 5} more people`);
  if (guests) l.push(guests === 1 ? 'a visitor who is not signed in' : `${guests} visitors who are not signed in`);
  return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
};
const seen = (s) => s.replace(/<\/?b>/g, '').replace(/&(amp|lt|gt);/g, '.').length; // Telegram counts what is shown, not the tags
function likeList() {
  const n = [...likes.values()].reduce((sum, l) => sum + l.names.size + l.guests, 0), rows = []; let size = 0;
  for (const [what, l] of likes) { const row = `• <b>${safe(what)}</b>\n   from ${safe(people(l))}`; size += seen(row); if (rows.length === MOST || size > 1800) break; rows.push(row); }
  if (likes.size > rows.length) rows.push(`• and ${likes.size - rows.length} more`);
  return [`❤️ <b>${n} new ${n === 1 ? 'like' : 'likes'}</b>`, ...rows].join('\n');
}
export async function flush() {
  clearTimeout(timer); due = Infinity;
  if (!telegramReady() || (!news.length && !likes.size)) return;
  // Telegram takes 4,096 characters. Whole entries only, so no entry is cut in the middle.
  const tail = likes.size ? likeList() : '', batch = [HELLO]; let size = seen(tail), left = more;
  for (const n of news) { if (size + seen(n) > 3700) left++; else { batch.push(n); size += seen(n) + 2; } }
  if (left) batch.push(`➕ And ${left} more. Open the admin to see them all.`);
  if (tail) batch.push(tail);
  const kept = { news, more, likes }; news = []; more = 0; likes = new Map(); last = Date.now();
  const bad = await send(batch.join('\n\n'));
  if (!bad) return;
  console.error(`${new Date().toISOString()} Telegram: ${bad.why}${bad.later ? ' Trying again in 5 minutes.' : ''}`);
  if (!bad.later) return;
  const room = [...kept.news, ...news]; more += kept.more + Math.max(0, room.length - MOST); news = room.slice(0, MOST);
  for (const [what, l] of kept.likes) { const now = likes.get(what); likes.set(what, now ? { names: new Set([...l.names, ...now.names]), guests: l.guests + now.guests } : l); }
  plan(AGAIN);
}
// c is the request: what Rony does through the admin door is not news.
// facts are [label, value] pairs, and empty ones are left out. next says where to deal with it.
export function tell(c, title, intro, facts, next) {
  if (!telegramReady() || c.get('door') !== 'public') return;
  if (news.length < MOST) news.push([`<b>${safe(title)}</b>`, safe(short(intro)), ...[...facts, ['When', when()]].filter(([, v]) => v).map(([k, v]) => `• <b>${k}:</b> ${safe(short(v))}`), `👉 ${safe(next)}`].join('\n')); else more++;
  plan(SOON);
}
// name is empty for people who are not signed in
export function tellLike(c, what, name) {
  if (!telegramReady() || c.get('door') !== 'public') return;
  const key = short(what, 80), l = likes.get(key) ?? { names: new Set(), guests: 0 };
  if (name) l.names.add(short(name, 60)); else l.guests++;
  likes.set(key, l); plan(LIKES);
}
export const tryTelegram = async () => (telegramReady() ? (await send(`${HELLO}\n\n✅ <b>Test message</b>\nAlerts are working. You will hear from me about:\n• offers\n• guestbook notes\n• photo comments\n• requests to see the total\n• new likes`))?.why ?? null : 'Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to .env first, then restart.');
