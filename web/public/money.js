// Rupee boxes: only digits get in, and the commas place themselves the Indian way (₹1,20,000).
// Works for every input with class "money", on the site and in the admin.
{
  const digits = (s) => s.replace(/^\D+/, '').split('.')[0].replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 8);
  const show = (d) => (d ? `₹${Number(d).toLocaleString('en-IN')}` : '');
  const mine = (e) => e.target instanceof HTMLInputElement && e.target.classList.contains('money');
  addEventListener('beforeinput', (e) => {
    if (!mine(e)) return;
    const box = e.target, at = box.selectionStart;
    if (e.inputType === 'insertText' && /\D/.test(e.data ?? '')) e.preventDefault();
    // Backspace right after a comma should take the digit before it.
    if (e.inputType === 'deleteContentBackward' && at === box.selectionEnd && box.value[at - 1] === ',') box.setSelectionRange(at - 1, at - 1);
  });
  addEventListener('input', (e) => {
    if (!mine(e)) return;
    const box = e.target, after = box.value.slice(box.selectionStart).replace(/\D/g, '').length;
    box.value = show(digits(box.value));
    let at = box.value.length;
    for (let left = after; left > 0 && at > 1; at--) if (/\d/.test(box.value[at - 1])) left--;
    box.setSelectionRange(at, at);
  });
}
