// Search on the Pairs page. The words stay in the address, so Back returns to the same results.
const box = document.querySelector('#find');
if (box) {
  const rows = [...document.querySelectorAll('[data-find]')], few = document.querySelector('#few'), said = document.querySelector('#found'), wait = document.querySelector('#wait');
  const at = new URLSearchParams(location.search);
  box.value = at.get('q') ?? ''; few.checked = at.has('few');
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase();
  const run = () => {
    const has = (text, w) => (/^\d{1,2}$/.test(w) ? text.split(/[^a-z0-9.]+/).includes(w) : text.includes(w)); // "4" means the model, not a digit in a code
    const words = plain(box.value).split(/\s+/).filter(Boolean);
    let n = 0;
    for (const r of rows) { const ok = words.every((w) => has(plain(r.dataset.find), w)) && (!few.checked || Number(r.dataset.photos) < 2); r.hidden = !ok; if (ok) n++; }
    said.textContent = n ? `${n} ${n === 1 ? 'pair' : 'pairs'}` : 'Nothing matches. Try a brand, a name or a style code.';
    if (wait) wait.hidden = Boolean(words.length || few.checked);
    const q = new URLSearchParams(); if (box.value) q.set('q', box.value); if (few.checked) q.set('few', '1');
    history.replaceState(null, '', q.size ? `?${q}` : location.pathname);
  };
  box.addEventListener('input', run); few.addEventListener('change', run);
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') rows.find((r) => !r.hidden)?.querySelector('a').click(); });
  addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); box.focus(); } });
  run();
}

// Photos go up one by one, so many large ones never fill the server's memory at once.
for (const form of document.querySelectorAll('form[data-each]')) form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = form.dataset.each, files = [...form.elements[name].files], button = form.querySelector('button'), label = button.textContent, refused = [];
  if (!files.length) return;
  button.disabled = true;
  for (const [i, file] of files.entries()) {
    button.textContent = `Uploading ${i + 1} of ${files.length}`;
    const body = new FormData(form); body.set(name, file);
    try {
      const r = await fetch(form.action, { method: 'POST', body }), at = new URL(r.url);
      if (at.pathname === '/admin/login') { location.href = '/admin/login'; return; }
      if (!r.ok || at.searchParams.has('oops')) refused.push(file.name);
    } catch { refused.push(file.name); }
  }
  button.textContent = label;
  const good = files.length - refused.length, count = `${good} ${good === 1 ? 'photo' : 'photos'} added.`;
  location.href = `${location.pathname}?${new URLSearchParams(refused.length ? { oops: `${count} Not accepted: ${refused.join(', ')}. Use iPhone photos (HEIC), JPEG, PNG or WebP.` } : { done: count })}`;
});

// Tap a photo to see it full screen. Arrows move through the others, Esc or a tap closes it.
const shots = [...document.querySelectorAll('a.zoom')];
if (shots.length) {
  const view = document.createElement('dialog'), img = document.createElement('img');
  view.className = 'view';
  const button = (label, text, className, work) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = className; b.setAttribute('aria-label', label); b.addEventListener('click', (e) => { e.stopPropagation(); work(); }); return b; };
  let at = 0;
  const show = (i) => { at = (i + shots.length) % shots.length; img.src = shots[at].href; img.alt = shots[at].querySelector('img').alt; };
  view.append(img, button('Close', '×', 'shut', () => view.close()));
  if (shots.length > 1) view.append(button('Previous photo', '‹', 'back', () => show(at - 1)), button('Next photo', '›', 'on', () => show(at + 1)));
  document.body.append(view);
  shots.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); show(i); view.showModal(); }));
  view.addEventListener('click', () => view.close());
  view.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
}
