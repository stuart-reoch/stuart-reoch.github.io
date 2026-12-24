/* Every page: copy-email buttons, and the current section in a long page's contents bar. */
(function () {
  "use strict";
  document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const label = b.textContent;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; }
    catch (err) { b.textContent = "Press Ctrl+C"; getSelection().selectAllChildren(b.previousElementSibling); }
    setTimeout(() => { b.textContent = label; }, 1800);
  }));

  const links = [...document.querySelectorAll(".toc a")];
  if (!links.length) return;
  const bar = links[0].parentElement;
  const secs = links.map((a) => document.getElementById(a.hash.slice(1)));
  let on = -1, queued = false;
  const mark = () => {
    queued = false;
    let i = 0;
    secs.forEach((s, j) => { if (s && s.getBoundingClientRect().top < 180) i = j; });
    if (i === on) return;
    on = i;
    links.forEach((a, j) => { if (j === i) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
    bar.scrollLeft = links[i].offsetLeft - bar.clientWidth / 2 + links[i].offsetWidth / 2;
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(mark); } }, { passive: true });
  mark();
})();
