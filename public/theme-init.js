/*
 * Runs before first paint (loaded synchronously from index.html) so the page
 * never flashes the wrong theme. Keep in sync with src/core/theme.ts.
 */
(function () {
  var pref = "system";
  try {
    var saved = localStorage.getItem("splitr_theme");
    if (saved === "light" || saved === "dark") pref = saved;
  } catch (e) {
    // Storage blocked: follow the system setting.
  }
  var dark =
    pref === "dark" ||
    (pref === "system" &&
      !!window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  var root = document.documentElement;
  root.setAttribute("data-theme", dark ? "dark" : "light");
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#11100d" : "#121316");
})();
