import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { markdown } from "../src/adapters/markdown";
import { launch } from "./browser";

const status = '<span style="color: var(--paths-active)">**Ready**</span>';
const prose = [
  '# <mark>Release</mark>', '', status, '',
  '<details>', '<summary>See **notes**</summary>', '',
  "<span style='color: red; background-color: #ffeeaa;'>Failed</span> H<sub>2</sub>O x<sup>2</sup> <kbd>F1</kbd>",
  '</details>', '', 'After.',
].join('\n');

test('safe prose keeps Markdown formatting, anchors and flow labels', () => {
  const doc = markdown.parse(prose + '\n\n<!-- paths:flow -->\n1. `go` ' + status);
  expect(doc.title).toBe('Release');
  expect(doc.headings[0].anchor).toBe('release');
  expect(doc.flowBlocks[0].list?.steps[0].text).toBe('Ready');
  const html = doc.html({ anchors: true });
  expect(html).toContain('<mark>Release</mark>');
  expect(html).toContain('<span style="color: var(--paths-active)"><strong>Ready</strong></span>');
  expect(html).toMatch(/<details>\s*<summary>See <strong>notes<\/strong><\/summary>/);
  expect(html).toContain('H<sub>2</sub>O x<sup>2</sup> <kbd>F1</kbd>');
  expect(html).toMatch(/<\/details>\s*<p>After\.<\/p>/);
});

test('inline markup after an architecture link preserves recognition and a plain title', () => {
  const doc = markdown.parse('[System architecture](system.md) <mark>New</mark>');
  expect(doc.links[0].architecture).toBe(true);
  expect(doc.title).toBe('System architecture New');
});

test('architecture links in summaries stay ordinary links while paragraphs embed', () => {
  const link = '[System architecture](system.md)';
  const doc = markdown.parse(`<details>\n<summary>${link}</summary>\n\n${link}\n</details>`);
  expect(doc.links.map(item => item.architecture)).toEqual([false, true]);
  const html = doc.html({ embeds: new Map([[doc.links[1].slot, '<figure></figure>']]) });
  expect(html).toContain('<summary><a href="system.md">System architecture</a></summary>');
  expect(html).toMatch(/<\/p>\s*<figure><\/figure>\s*<\/details>/);
});

test('invalid named colors keep the entire span escaped', () => {
  const html = markdown.parse('<span style="color: notacolor">New</span>').html();
  expect(html).toContain('&lt;span style=&quot;color: notacolor&quot;&gt;New&lt;/span&gt;');
});

test('rejected nested spans stay literal without closing the outer color early', () => {
  const html = markdown.parse('<span style="color:red">A<span style="color:notacolor">B</span>C</span>').html();
  expect(html).toContain('<span style="color: red">A&lt;span style=&quot;color:notacolor&quot;&gt;B&lt;/span&gt;C</span>');
});

test('rejected attributes on nested tags keep both inner boundaries literal', () => {
  for (const tag of ['mark', 'sub', 'sup', 'kbd', 'span']) {
    const html = markdown.parse(`<${tag}>A<${tag} onclick="run()">B</${tag}>C</${tag}>`).html();
    expect(html).toContain(`<${tag}>A&lt;${tag} onclick=&quot;run()&quot;&gt;B&lt;/${tag}&gt;C</${tag}>`);
  }
});

test('a rejected nested disclosure cannot close the outer disclosure', () => {
  const html = markdown.parse('<details>\nA\n<details ontoggle="run()">\nB\n</details>\nC\n</details>').html();
  expect(html).toContain('&lt;details ontoggle=&quot;run()&quot;&gt;');
  expect(html).toMatch(/<details>.*B.*&lt;\/details&gt;.*C.*<\/details>/s);
});

test('untrusted tags, attributes, CSS, code samples and unpaired tags stay literal', () => {
  for (const sample of [
    '<script>alert(1)</script>', '<iframe src="x"></iframe>', '<mark onclick="run()">x</mark>',
    '<span style="color: red" onmouseover="run()">x</span>', '<details ontoggle="run()">',
    '<span style="color: red; position: fixed">x</span>', '<span style="color: url(x)">x</span>',
    '<span style="color: var(--evil)">x</span>', '<span style="color: red&#59;display:none">x</span>',
    '`<mark>code</mark>`', '\\<mark>escaped</mark>', '<span style="color:red">unfinished',
  ]) {
    const html = markdown.parse(sample).html();
    expect(html).not.toMatch(/<\/?(?:script|iframe|span|mark|details)\b/i);
    expect(html).toContain('&lt;');
  }
});

test('wiki and standalone HTML resolve palette colors and native disclosures', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paths-prose-'));
  const browser = await launch();
  try {
    const root = join(dir, 'wiki'), input = join(root, 'index.md');
    await Bun.write(input, prose + '\n\n```mermaid\nflowchart LR\nA --> B\n```');
    await Bun.write(join(root, 'paths.json'), JSON.stringify({ themes: { ocean: { active: '#123456' } }, presentation: { theme: 'ocean' } }));
    const p = await browser.newPage();
    p.setDefaultTimeout(2500);
    for (const [command, src, out, file] of [['build', root, 'site', 'site/index.html'], ['render', input, 'doc.html', 'doc.html']]) {
      const result = Bun.spawnSync([process.execPath, 'index.ts', command, src, '-o', join(dir, out)]);
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      const url = 'file://' + join(dir, file);
      await p.goto(url);
      const ready = p.getByText('Ready', { exact: true });
      expect(await ready.evaluate(el => getComputedStyle(el).color)).toBe('rgb(18, 52, 86)');
      await p.locator('summary').click();
      const failed = p.getByText('Failed', { exact: true });
      expect(await failed.isVisible()).toBe(true);
      expect(await failed.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 238, 170)');
      await p.goto(url + '?theme=print');
      expect(await ready.evaluate(el => getComputedStyle(el).color)).toBe('rgb(0, 0, 0)');
    }
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 20000);
