// A sneaker for a cursor, over the boxes only. On a touch screen it shows up where you tap, kicks, and leaves. Everywhere else the normal pointer stays.
import { dressShoe } from './shoe.js';

export function createKicker(targets, styles) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return { kick() {} };
  const shoe = document.createElement('div');
  shoe.className = 'kicker'; shoe.setAttribute('aria-hidden', 'true'); shoe.innerHTML = '<div></div>';
  document.body.append(shoe);
  const swing = shoe.firstChild; let n = 1; dressShoe(swing, styles[n]);
  addEventListener('pointermove', (e) => {
    const on = e.pointerType === 'mouse' && e.target instanceof Element && Boolean(e.target.closest(targets)) && !e.target.closest('a');
    shoe.classList.toggle('is-on', on);
    if (on) shoe.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  }, { passive: true });
  document.addEventListener('pointerleave', () => shoe.classList.remove('is-on'));
  return {
    kick(at) {
      const visiting = at && !shoe.classList.contains('is-on');
      if (visiting) { shoe.style.transform = `translate(${at.clientX}px, ${at.clientY}px)`; shoe.classList.add('is-on'); }
      swing.animate([
        { transform: 'rotate(8deg)' },
        { transform: 'translate(34px, 10px) rotate(-34deg)', offset: 0.4, easing: 'cubic-bezier(.6,0,1,.6)' },
        { transform: 'translate(-20px, -10px) rotate(38deg)', offset: 0.68, easing: 'ease-out' },
        { transform: 'rotate(8deg)' },
      ], { duration: 460 }).finished.then(() => { if (visiting) shoe.classList.remove('is-on'); dressShoe(swing, styles[++n % styles.length]); });
    },
  };
}
export const HIT = 300; // ms from click to contact
