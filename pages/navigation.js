// Only published examples get site navigation, never an embedded preview.
if (window === window.top) {
  const base = new URL(".", document.currentScript.src);
  const path = location.pathname.slice(base.pathname.length);
  const section = path.split("/")[0].replace(/^index\.html$/, "");
  const bar = document.createElement("paths-bar");
  const root = bar.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      :host{display:block;position:sticky;top:0;grid-column:1/-1;z-index:1000;background:#f8fafc;color:#17283b;border-bottom:1px solid #ccd7e1;font:600 16px/1.4 system-ui,sans-serif}
      .row{width:min(92%,1120px);margin:auto;min-height:68px;display:flex;align-items:center;gap:22px}
      a,summary{color:#006953;text-decoration:none;cursor:pointer;padding:9px 0}
      a:hover,summary:hover,a[aria-current]{text-decoration:underline;text-underline-offset:5px}
      .brand{margin-right:auto;font-size:22px;letter-spacing:-.04em;color:#17283b}
      details{position:relative} summary{list-style:none}summary::after{content:'';display:inline-block;margin:0 0 3px 6px;border:4px solid transparent;border-top-color:currentColor;border-bottom:0}details[open] summary::after{transform:rotate(180deg)}
      .menu{position:absolute;right:0;top:100%;width:min(330px,88vw);max-height:70vh;overflow:auto;background:white;border:1px solid #ccd7e1;border-radius:12px;box-shadow:0 12px 30px #17283b16;padding:10px;display:grid;grid-template-columns:repeat(2,1fr);box-sizing:border-box}
      .menu a{padding:10px;font-size:14px;border-radius:6px}.menu a:hover{background:#edf6f3}
      .mobile{display:none}@media(max-width:760px){.mobile{display:block}.row{gap:12px;font-size:14px;min-height:56px}.brand{font-size:19px}.extra{display:none}details{position:static}.menu{right:4%}}
      @media(max-width:470px){.row{gap:9px;font-size:13px}.github{display:none}}
    </style>
    <div role="navigation" aria-label="Paths examples" class="row">
      <a class="brand" href="index.html">Paths</a>
      <a href="playground/index.html">Playground</a>
      <a class="extra" href="index.html#start">Get started</a>
      <details><summary>Examples</summary><div class="menu"></div></details>
      <a class="github" href="https://github.com/fseemann/paths">GitHub ↗</a>
    </div>`;
  const menu = root.querySelector(".menu");
  for (const [label, href] of [
    ["Widget", "playground/widget.html"], ["Full page", "playground/orders.html"],
    ["SVG", "playground/index.html?view=svg"], ["All SVGs", "playground/index.html?view=all"],
    ["GitHub Markdown", "playground/wiki.html"], ["Example wiki", "wiki/index.html"],
    ["Horizontal map", "parcel/parcel.html"], ["Vertical map", "parcel/vertical.html"],
    ["Isolated path", "parcel/isolate.html?flow=track-a-parcel"], ["Large diagram", "parcel/index.html"],
    ["Validate", "playground/index.html?view=validate"], ["Inspect", "playground/index.html?view=inspect"],
    ["Diagnostics", "playground/index.html?view=diagnostics"], ["Get started", "index.html#start"], ["GitHub ↗", "https://github.com/fseemann/paths"],
  ]) {
    const link = document.createElement("a");
    link.textContent = label;
    link.setAttribute("href", href);
    if (label === "Get started") link.className = "mobile";
    menu.append(link);
  }
  for (const link of root.querySelectorAll("a")) {
    const href = link.getAttribute("href");
    if (href === (section ? section + "/" : "") + "index.html")
      link.setAttribute("aria-current", "page");
    link.href = new URL(href, base);
  }
  const details = root.querySelector("details");
  menu.addEventListener("click", () => { details.open = false; });
  document.addEventListener("click", e => { if (!e.composedPath().includes(details)) details.open = false; });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && details.open) {
      details.open = false;
      root.querySelector("summary").focus();
    }
  });
  document.body.prepend(bar);
  document.body.dataset.site = section || "home";
  const style = document.createElement("style");
  style.textContent = `
    html{scroll-padding-top:80px}
    body[data-site]{margin:0;padding:0;max-width:none;font-family:system-ui,sans-serif}
    body[data-site]:not([data-theme=dark]){background:#f8fafc;color:#17283b}
    body[data-site] > main{width:min(92%,1120px);max-width:none;margin:auto;padding:28px 0 56px}
    body[data-site] > main > h1{font-size:clamp(30px,4vw,48px);letter-spacing:-.045em;line-height:1.13;margin:0 0 14px}
    body[data-site=playground] > main > header{padding:0 0 14px;margin-bottom:20px}
    body[data-site=wiki] > aside > a{display:none}
    @media(min-width:851px){body[data-site=wiki] > aside{top:69px;height:calc(100vh - 69px)}}
    body[data-site=wiki] > article{margin-inline:auto}
    body[data-site=parcel] > main > a{max-width:760px}
  `;
  document.head.append(style);
}
