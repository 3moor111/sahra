// Applies the chosen theme before the page paints (System follows Windows / macOS).
(function () {
  var pref = 'system';
  try { pref = localStorage.getItem('sahra.theme') || 'system'; } catch (e) {}
  var mq = window.matchMedia('(prefers-color-scheme: light)');
  function apply() {
    var p = (window.SahraTheme && window.SahraTheme.pref) || pref;
    document.documentElement.dataset.theme = p === 'system' ? (mq.matches ? 'light' : 'dark') : p;
  }
  window.SahraTheme = {
    pref: pref,
    set: function (p) { this.pref = p; try { localStorage.setItem('sahra.theme', p); } catch (e) {} apply(); },
    get current() { return document.documentElement.dataset.theme; },
  };
  mq.addEventListener('change', apply);
  apply();
})();
