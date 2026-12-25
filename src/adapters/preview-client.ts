// Serialized into preview responses only. Keep this function self-contained.
export function previewClient(revision: number, generation: number) {
  const page = decodeURIComponent(location.pathname.slice(1)) || "index.html";
  // The generator invalidates the owning page with each widget. Only that
  // page polls, so a child reload cannot race its parent's selection snapshot.
  const data = document.documentElement.dataset;
  data.pathsPreview = "";
  const embedded =
    window.frameElement &&
    parent.document.documentElement.hasAttribute("data-paths-preview");
  const owner = embedded ? parent : window;
  function key(doc: Document) {
    const frame = doc.defaultView?.frameElement;
    if (frame?.tagName !== "IFRAME") return doc.URL;
    let occurrence = 0;
    for (const candidate of owner.document.querySelectorAll("iframe")) {
      if (candidate === frame) break;
      if (candidate.src === (frame as HTMLIFrameElement).src) occurrence++;
    }
    return `${occurrence}:${(frame as HTMLIFrameElement).src}`;
  }
  const saved = owner.history.state?.pathsSelections?.[key(document)];
  if (saved) {
    data.previewFlow = saved.slug;
    data.previewStep = saved.step;
  }
  if (embedded) return;

  function remember() {
    const pathsSelections: Record<string, { slug: string; step: string }> = {};
    function save(doc: Document | null) {
      const state = doc?.documentElement?.dataset;
      if (
        doc &&
        state?.previewFlow !== undefined &&
        state.previewStep !== undefined
      )
        pathsSelections[key(doc)] = {
          slug: state.previewFlow,
          step: state.previewStep,
        };
    }
    save(document);
    for (const frame of document.querySelectorAll("iframe"))
      save(frame.contentDocument);
    history.replaceState({ ...history.state, pathsSelections }, "");
  }
  async function refreshSearch() {
    const input = document.querySelector<HTMLInputElement>('aside input[type="search"]');
    if (!input) return;
    const response = await fetch(location.href);
    if (!response.ok) throw Error("Preview unavailable");
    const fresh = new DOMParser().parseFromString(await response.text(), "text/html");
    const selector = "aside nav a[data-search]";
    const entries = new Map<string, string>();
    for (const link of fresh.querySelectorAll<HTMLAnchorElement>(selector))
      entries.set(link.href, link.dataset.search!);
    for (const link of document.querySelectorAll<HTMLAnchorElement>(selector)) {
      const text = entries.get(link.href);
      if (text !== undefined) link.dataset.search = text;
    }
    input.dispatchEvent(new Event("input"));
  }
  const alert = document.createElement("pre");
  alert.id = "paths-diagnostics";
  alert.setAttribute("role", "alert");
  alert.style.cssText =
    "position:fixed;inset:0 0 auto;z-index:2147483647;margin:0;padding:16px;background:#501923;color:white;max-height:45vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere";
  async function check() {
    try {
      const response = await fetch(
        "/.paths-preview?page=" + encodeURIComponent(page),
      );
      const state = await response.json();
      if (state.revision !== revision) {
        remember();
        location.reload();
        return;
      }
      if (state.errors.length) {
        alert.textContent = state.errors.join("\n");
        if (!alert.isConnected) document.body.append(alert);
      } else alert.remove();
      if (state.generation !== generation) {
        await refreshSearch();
        generation = state.generation;
      }
    } catch {
      /* Retry after a transient connection failure. */
    }
    setTimeout(check, 300);
  }
  window.addEventListener("DOMContentLoaded", check);
}
