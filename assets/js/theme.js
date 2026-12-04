/* Runs before first paint: marks JS as available and restores a saved theme
   so the page never flashes the wrong one. Kept external so the CSP can stay
   at script-src 'self' with no inline exceptions. */
(function (root) {
  root.classList.add('js');
  try {
    var saved = localStorage.getItem('zt-theme');
    if (saved === 'carbon' || saved === 'chalk') root.dataset.theme = saved;
  } catch (e) { /* storage unavailable: follow the system */ }
})(document.documentElement);
