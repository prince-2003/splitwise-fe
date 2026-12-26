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
  if (meta) meta.setAttribute("content", dark ? "#11100d" : "#F6F5F0");

  // Every page is the same index.html, so each one gets its own canonical address here.
  var path = window.location.pathname;
  var canonical = document.createElement("link");
  canonical.rel = "canonical";
  canonical.href = window.location.origin + path;
  document.head.appendChild(canonical);

  // The landing text is for the signed-out home page; hide it before first paint elsewhere.
  var signedIn = false;
  try {
    var store = JSON.parse(localStorage.getItem("splitr-backend-v1"));
    signedIn = !!(store && store.state && store.state.currentUser);
  } catch (e) {
    // Unreadable: treat as signed out.
  }
  if (signedIn || path !== "/" || window.location.search) root.classList.add("no-landing");
})();
