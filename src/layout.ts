import { relative, dirname } from "node:path";
import { paletteVariables, themes, type PresentationOptions } from "./presentation";
import { escapeHtml as esc } from './escape';
export function layout(
  entries: { path: string; title: string; text: string }[],
  current: string,
  title: string,
  body: string,
  script: string,
  theme?: PresentationOptions["theme"],
) {
  const href = (path: string) =>
    relative(dirname(current), path)
      .split("/")
      .map(encodeURIComponent)
      .join("/");
  const home = entries.find((x) => x.path === "index.html")!;
  const groups = new Map<string, string[]>();
  for (const item of [home, ...entries.filter((x) => x !== home)]) {
    const dir = dirname(item.path);
    if (!groups.has(dir)) groups.set(dir, []);
    groups
      .get(dir)!
      .push(
        `<a href="${href(item.path)}" ${current === item.path ? 'aria-current="page"' : ""} data-search="${esc(item.text)}">${esc(item.title)}</a>`,
      );
  }
  const nav = [...groups]
    .map(
      ([name, links]) =>
        `<div><strong>${name === "." ? "Start here" : esc(name.replaceAll("/", " / "))}</strong>${links.join("")}</div>`,
    )
    .join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · pathmd</title><style>
 *{box-sizing:border-box}body{margin:0;color:#1b3439;background:#fff;font:16px/1.65 system-ui,sans-serif;display:grid;grid-template-columns:264px minmax(0,1fr)}aside{height:100vh;position:sticky;top:0;overflow:auto;background:#f3f7f5;border-right:1px solid #dfe7e3;padding:22px 15px}aside>a{display:block;color:#175846;letter-spacing:3px;font-weight:800;margin:0 10px 20px}input{font:inherit;font-size:14px;width:100%;padding:10px 12px;border:1px solid #c8d6d1;border-radius:8px}nav strong,header{display:block;color:#607872;font-size:11px;letter-spacing:1.55px;text-transform:uppercase;font-weight:700}nav strong{margin:20px 10px 6px}a{color:#00725e;text-underline-offset:3px}aside a{text-decoration:none}nav a{display:block;padding:7px 10px;color:#304945;font-size:14px;border-radius:6px;line-height:1.4}nav a:hover{background:#e3eeea}nav a[aria-current]{background:#15584b;color:white}[hidden]{display:none!important}article{width:min(100%,1170px);padding:36px 5% 90px;overflow-wrap:anywhere}header{border-bottom:1px solid #dfe7e3;padding-bottom:16px}h1,h2,h3{line-height:1.18;letter-spacing:-.035em}h1{font-size:clamp(34px,4vw,48px);margin:30px 0 15px}h2{margin:36px 0 12px}p,li{max-width:78ch;color:#375259}h1+p{font-size:18px}li{padding-bottom:5px}code{font-size:.92em;color:#006550;background:#ecf6f1;border-radius:4px;padding:2px 4px}pre{background:#132f33;color:#dcf6ef;overflow:auto;padding:16px;border-radius:10px}pre code{color:inherit;background:none}blockquote{padding:10px 20px;margin:20px 0;background:#eff8f4;border-left:3px solid #158369}table{border-collapse:collapse;display:block;overflow:auto}td,th{padding:10px;border:1px solid #dce5e0;text-align:left}th{background:#eff6f3}img{max-width:100%}.chart>a{font-size:13px;display:block;text-align:right;margin-bottom:8px}iframe{display:block;width:100%;border:0}button{display:none} @media(max-width:850px){body{display:block}aside{height:auto;position:static;padding:13px 5%}aside>a{display:inline-block;margin:4px 0}button{display:block;float:right;background:white;border:1px solid #c8d6d1;border-radius:6px;padding:8px 12px}aside:not(.open) :is(input,nav,small){display:none}nav{max-height:55vh;overflow:auto}article{padding-top:18px}}
 :root{${paletteVariables(theme)}}
 ${themes.map(name => `:root[data-theme="${name}"]{${paletteVariables(name)}}`).join("")}
 </style><aside><button aria-expanded="false">Search & menus</button><a href="${href(home.path)}">⌘ pathmd</a><input type="search" placeholder="Search ${entries.length} pages" aria-label="Search wiki"><nav>${nav}</nav><small hidden>No matching pages</small></aside><script>${script}</script><article><header>${esc(home.title)} &nbsp; / &nbsp; ${dirname(current) === "." ? "Guide" : esc(dirname(current))}</header>${body}</article>
</html>`;
}
