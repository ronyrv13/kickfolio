// One way to listen for a mouse, a pencil or a finger. While a finger scrolls the page, browsers stop sending pointer
// events, but touch events keep coming. So fingers are followed through those, and scrolling still works as usual.
export function stir(area, move, end = () => {}) {
  let was = null;
  area.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') move({ x: e.clientX, y: e.clientY, dx: e.movementX, dy: e.movementY, finger: false, down: false }); }, { passive: true });
  area.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') end(); });
  const touch = (e) => {
    const t = e.changedTouches[0], down = e.type === 'touchstart';
    if (!t) return;
    if (down || !was) was = { x: t.clientX, y: t.clientY };
    move({ x: t.clientX, y: t.clientY, dx: t.clientX - was.x, dy: t.clientY - was.y, finger: true, down });
    was = { x: t.clientX, y: t.clientY };
  };
  for (const kind of ['touchstart', 'touchmove']) area.addEventListener(kind, touch, { passive: true });
  for (const kind of ['touchend', 'touchcancel']) area.addEventListener(kind, () => { was = null; end(); }, { passive: true });
}
