import type { WikiNavigation } from "../ports";
function mountNavigation() {
  // Forward only viewer preferences, not unrelated page query parameters.
  const query = new URLSearchParams(location.search);
  document.documentElement.dataset.theme = query.get("theme") ?? "";
  const preferences = new URLSearchParams();
  for (const key of ["theme", "mode", "controls", "toolbar", "numbers", "flowSelector", "flowSelectorThreshold"]) {
    const value = query.get(key);
    if (value !== null) preferences.set(key, value);
  }
  if (preferences.size) document.addEventListener("DOMContentLoaded", () => {
    for (const frame of document.querySelectorAll<HTMLIFrameElement>(".chart iframe")) {
      const url = new URL(frame.src);
      url.search = preferences.toString();
      frame.src = url.href;
      const link = frame.parentElement?.querySelector("a");
      if (link) link.href = url.href;
    }
  });
  window.addEventListener("message", ({ source, origin, data }) => {
    if (origin !== window.origin) return;
    if (!Number.isSafeInteger(data?.pathsHeight) || data.pathsHeight <= 0) return;
    for (const frame of document.querySelectorAll<HTMLIFrameElement>(".chart iframe")) {
      if (frame.contentWindow === source) frame.height = String(data.pathsHeight);
    }
  });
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
