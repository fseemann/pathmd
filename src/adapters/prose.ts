import type MarkdownIt from "markdown-it";
import { paletteKeys } from "../presentation";

type Parser = InstanceType<typeof MarkdownIt>;
type Token = ReturnType<Parser["parse"]>[number];

const namedColors = new Set(`
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
  cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod
  darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon
  darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray
  dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green
  greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon
  lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon
  lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta
  maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen
  mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive
  olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff
  peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen
  seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato
  transparent turquoise violet wheat white whitesmoke yellow yellowgreen
`.trim().split(/\s+/));

// Parse a tiny color grammar rather than forwarding arbitrary CSS or HTML.
function colors(source: string) {
  const declarations = new Map<string, string>();
  for (const part of source.split(";")) {
    if (!part.trim()) continue;
    const pair = /^\s*(color|background-color)\s*:\s*(.*?)\s*$/.exec(part);
    if (!pair || declarations.has(pair[1])) return;
    const value = pair[2];
    if (!namedColors.has(value.toLowerCase()) &&
        !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value) &&
        !paletteKeys.some(key => value === `var(--paths-${key})`)) return;
    declarations.set(pair[1], value);
  }
  return [...declarations].map(([key, value]) => `${key}: ${value}`).join("; ");
}

// Only balanced pairs become markup. Unmatched candidates render as escaped text.
function pairTags(tokens: Token[]) {
  const stack: Token[] = [];
  for (const token of tokens) {
    if (token.type !== "paths_tag") continue;
    token.type = "text";
    if (!token.content.startsWith("</")) {
      stack.push(token);
      continue;
    }
    const open = stack.at(-1);
    if (!open || open.tag !== token.tag || open.level !== token.level) continue;
    stack.pop();
    // Rejected openings consume their own close, but both stay escaped text.
    if (open.meta?.rejected) continue;
    open.type = "paths_open";
    token.type = "paths_close";
    open.nesting = 1;
    token.nesting = -1;
    open.content = token.content = "";
  }
}

// Recognize boundaries separately from deciding which attributes are safe.
function tagBoundary(source: string) {
  const match = /^<(\/?)(mark|sub|sup|kbd|span|details)(\s(?:[^<>"']|"[^"]*"|'[^']*')*)?>/.exec(source);
  if (!match) return;
  const [raw, closing, tag, attrs] = match;
  if ((closing && attrs) || raw.endsWith("/>")) return;
  return { raw, tag, attrs };
}

export function prose(md: Parser) {
  md.inline.ruler.before("html_inline", "paths_tag", (state, silent) => {
    if (state.src[state.pos] !== "<") return false;
    const match = tagBoundary(state.src.slice(state.pos, state.posMax));
    if (!match || match.tag === "details") return false;
    const { raw, tag, attrs } = match;
    if (!silent) {
      const token = state.push("paths_tag", tag, 0);
      token.content = raw;
      if (attrs) {
        const declaration = /^<span[ \t]+style=(['"])([^'"<>\n]*)\1>$/.exec(raw);
        const style = declaration && colors(declaration[2]);
        if (style) token.attrSet("style", style);
        else token.meta = { rejected: true };
      }
    }
    state.pos += raw.length;
    return true;
  });

  // Standalone disclosure lines interrupt paragraphs without swallowing Markdown
  // blocks, diagram fences or pathmd markers inside the disclosure.
  md.block.ruler.before("paragraph", "paths_details", (state, line, _end, silent) => {
    if (state.level || state.sCount[line] >= 4) return false;
    const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]).trimEnd();
    const summary = /^<summary>(.*)<\/summary>$/.exec(text);
    const details = tagBoundary(text);
    if (!summary && (details?.tag !== "details" || details.raw !== text)) return false;
    if (silent) return true;
    if (summary) {
      const open = state.push("paths_tag", "summary", 0);
      open.content = "<summary>";
      const inline = state.push("inline", "", 0);
      inline.content = summary[1];
      inline.children = [];
      inline.map = [line, line + 1];
      state.push("paths_tag", "summary", 0).content = "</summary>";
    } else {
      const token = state.push("paths_tag", "details", 0);
      token.content = text;
      if (details?.attrs) token.meta = { rejected: true };
    }
    state.line = line + 1;
    return true;
  }, { alt: ["paragraph", "reference"] });

  md.core.ruler.after("inline", "paths_pairs", state => {
    pairTags(state.tokens);
    for (const token of state.tokens) {
      if (token.type !== "inline" || !token.children) continue;
      pairTags(token.children);
    }
  });
}
