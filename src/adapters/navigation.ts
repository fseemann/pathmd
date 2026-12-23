import type { WikiNavigation } from "../ports";
function mountNavigation() {
  const q = document.querySelector("input")!,
    menu = document.querySelector("button")!;
  menu.onclick = () => {
    const open = document.querySelector("aside")!.classList.toggle("open");
    menu.setAttribute("aria-expanded", String(open));
    if (open) q.focus();
  };
  q.oninput = () => {
    const terms = q.value.toLowerCase().trim().split(/\s+/);
    for (const a of document.querySelectorAll<HTMLAnchorElement>("nav a"))
      a.hidden = !terms.every((t) => a.dataset.search!.includes(t));
    for (const g of document.querySelectorAll<HTMLElement>("nav div"))
      g.hidden = !g.querySelector("a:not([hidden])");
    document.querySelector("small")!.hidden = !!document.querySelector(
      "nav a:not([hidden])",
    );
  };
}
export const navigation: WikiNavigation = {
  script: () => `(${mountNavigation})();`,
};
