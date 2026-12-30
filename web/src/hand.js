// What the visitor holds over the wall: the can they picked, or the eraser. A mouse carries it; under a finger it shows while painting.
import { CAN, ERASER } from './cans.js';

export function createHand(pin, { still }) {
  const hand = document.createElement('div'), thing = document.createElement('div'); let fresh = false, shake = null;
  hand.className = 'hand'; hand.setAttribute('aria-hidden', 'true'); hand.hidden = true; hand.append(thing); pin.append(hand);
  const rattle = () => { fresh = false; if (!still) shake = thing.animate([0, -16, 12, -16, 12, -12, 8, 0].map((d, i) => ({ transform: `translateY(${i % 2 ? -11 : i ? 9 : 0}px) rotate(${d}deg)` })), { duration: 620, easing: 'ease-in-out' }); };
  const put = (x, y) => { hand.style.transform = `translate(${x}px, ${y}px)`; if (hand.hidden) { hand.hidden = false; if (fresh) rattle(); } };
  const away = () => { hand.hidden = true; };
  pin.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const b = pin.getBoundingClientRect(); // over a box the sneaker takes over
    if (e.target.id === 'stage' && !e.target.classList.contains('is-hit')) put(e.clientX - b.left, e.clientY - b.top); else away();
  }, { passive: true });
  pin.addEventListener('pointerleave', away);
  return {
    // picked = somebody chose it, so it gets a shake when it comes to the wall
    take(colour, picked) { thing.innerHTML = colour ? CAN : ERASER; hand.classList.toggle('is-eraser', !colour); hand.style.setProperty('--can', colour ?? ''); fresh = Boolean(picked && colour); },
    press(at) { shake?.cancel(); fresh = false; hand.classList.add('is-down'); if (at) put(at.x, at.y); },
    move(at) { put(at.x, at.y); },
    lift(finger) { hand.classList.remove('is-down'); if (finger) away(); },
  };
}
