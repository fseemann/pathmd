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
      a:hover,summary:hover,a[aria-current],details:has([aria-current]) summary{text-decoration:underline;text-underline-offset:5px}
      .brand{margin-right:auto;font-size:22px;letter-spacing:-.04em;color:#17283b}
      details{position:relative} summary{list-style:none}summary::after{content:'';display:inline-block;margin:0 0 3px 6px;border:4px solid transparent;border-top-color:currentColor;border-bottom:0}details[open] summary::after{transform:rotate(180deg)}
      .menu{position:absolute;right:0;top:100%;width:min(190px,88vw);max-height:70vh;overflow:auto;background:white;border:1px solid #ccd7e1;border-radius:12px;box-shadow:0 12px 30px #17283b16;padding:6px;display:grid;box-sizing:border-box}
      .menu a{padding:10px;font-size:14px;border-radius:6px}.menu a:hover{background:#edf6f3}
      @media(max-width:760px){.row{gap:12px;font-size:14px;min-height:56px}.brand{font-size:19px}details{position:static}.menu{right:4%}}
      @media(max-width:520px){.row{gap:10px;font-size:13px;flex-wrap:wrap}.brand{font-size:17px}.start{display:none}}
      .compact{display:none}
      @media(max-width:365px){.row{gap:7px;font-size:12px}.brand{font-size:16px}.wide{display:none}.compact{display:inline}}
    </style>
    <div role="navigation" aria-label="pathmd examples" class="row">
      <a class="brand" href="index.html">pathmd</a>
      <a href="playground/index.html">Playground</a>
      <a class="start" href="index.html#start">Get started</a>
      <details><summary>Examples</summary><div class="menu">
        <a href="playground/widget.html">Order widget</a>
        <a href="parcel/index.html">Delivery map</a>
        <a href="wiki/index.html">Parcel handbook</a>
      </div></details>
      <a href="https://github.com/fseemann/pathmd" aria-label="Source code on GitHub"><span class="wide">GitHub ↗</span><span class="compact">Code</span></a>
    </div>`;
  const menu = root.querySelector(".menu");
  const current = path === "playground/widget.html" ? path : (section ? section + "/" : "") + "index.html";
  for (const link of root.querySelectorAll("a")) {
    const href = link.getAttribute("href");
    if (href === current)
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
  // Keep the original download control and its handlers, not the CLI masthead.
  const content = document.querySelector("body > main, body > article");
  const header = content.querySelector(":scope > header");
  const download = header?.querySelector("#download, a[download]");
  header?.remove();
  if (section) {
    const row = document.createElement("div");
    row.className = "site-title";
    const title = content.querySelector(":scope > h1") || document.createElement("h1");
    if (!title.textContent) {
      title.textContent = section === "wiki" ? "Parcel handbook" : "Order widget";
      document.title = `${title.textContent} · pathmd`;
    }
    row.append(title);
    if (download) row.append(download);
    bar.after(row);
  }
  const style = document.createElement("style");
  style.textContent = `
    html{scroll-padding-top:80px}
    body[data-site]{margin:0;padding:0;max-width:none;font:17px/1.55 system-ui,sans-serif}
    body[data-site]:not([data-theme=dark]){background:#f8fafc;color:#17283b}
    body[data-site] > main,.site-title{width:min(92%,1120px);max-width:none;margin:0 auto;padding:0 0 56px}
    .site-title{grid-column:1/-1;display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:28px 0 16px}
    .site-title > :is(button,a){font:600 14px/1.4 system-ui,sans-serif;border:1px solid #ccd7e1;border-radius:8px;padding:8px 13px;background:white;color:#006953;text-decoration:none}
    body[data-site=home] > main{padding-top:28px}
    .intro,.site-title{align-items:flex-start}
    .intro h1,.site-title h1{font-size:clamp(30px,4vw,48px);letter-spacing:-.045em;line-height:1.13;margin:0;text-wrap:balance}
    body[data-site] > main > p:first-child{margin:0 0 20px;max-width:68ch}
    body[data-site]:not([data-theme=dark]) > main > p:first-child{color:#425870}
    body[data-site=wiki]:has(>article){--sidebar:min(24vw,260px);grid-template-columns:1fr var(--sidebar) calc(min(92%,1120px) - var(--sidebar)) 1fr;grid-template-rows:auto auto 1fr;min-height:100vh}
    body[data-site=wiki] > aside > a{display:none}
    body[data-site=wiki] > aside{grid-column:2;background:white;border:1px solid #ccd7e1;border-radius:12px;padding:14px}
    body[data-site=wiki] > article{min-width:0;padding:0 0 56px 28px}
    body[data-site=wiki] > article > :first-child{margin-top:0}
    @media(min-width:851px){body[data-site=wiki] > aside{top:85px;height:calc(100vh - 101px)}}
    @media(max-width:850px){body[data-site=wiki] > :is(aside,article){width:92%;margin:0 auto 16px;padding:0}body[data-site=wiki] > aside{padding:12px}}
    body[data-site=parcel] > main > a{color:#006953;border-color:#ccd7e1;border-radius:12px}
  `;
  document.head.append(style);
}
