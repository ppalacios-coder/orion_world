// Collapsible map key. Collapsed by default on phones (<= 640px) so the map stays visible,
// expanded on wider screens. The user's toggle wins until reload.
const MOBILE = window.matchMedia('(max-width: 640px)');

export function initLegendToggle() {
  const panel = document.getElementById('layers');
  const button = document.getElementById('layers-toggle');
  if (!panel || !button) return;

  const set = (open) => {
    panel.classList.toggle('collapsed', !open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Hide map key' : 'Show map key');
    document.getElementById('layers-body').inert = !open;
  };

  // Initial state without animation.
  panel.classList.add('no-anim');
  set(!MOBILE.matches);
  requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.remove('no-anim')));

  let userChose = false;
  button.addEventListener('click', () => {
    userChose = true;
    set(panel.classList.contains('collapsed'));
  });
  // Crossing the breakpoint (rotation, window resize) resets to the default unless the user chose.
  MOBILE.addEventListener('change', (e) => { if (!userChose) set(!e.matches); });
}
