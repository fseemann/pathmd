import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../src/build";
import { help, options, parsePresentation } from "../src/options";
import { runtime, preview } from "../src/runtime";
import { serve } from "../src/serve";

test("presentation help and validation are shared across commands", async () => {
  expect(parsePresentation({}, true)).toStrictEqual({});
  expect(parsePresentation({ toolbar: "none" }, true)).toStrictEqual({ toolbar: [] });
  for (const command of ["serve", "build", "render"]) {
    for (const flag of ["numbers", "no-numbers", "theme", "mode", "controls", "toolbar", "flow-selector", "flow-selector-threshold"])
      expect(help(command)).toContain(`--${flag}`);
  }
  for (const flag of ["--theme", "--mode", "--controls", "--toolbar", "--flow-selector", "--flow-selector-threshold"]) {
    const args = ["missing-wiki", flag, flag === "--toolbar" ? "fit,fit" : "invalid"];
    await expect(build(["build", ...args])).rejects.toThrow(`Expected ${flag}`);
    await expect(serve(args, runtime, preview)).rejects.toThrow(`Expected ${flag}`);
  }
  for (const flag of ["--controls", "--toolbar"]) {
    await expect(build(["build", "missing-wiki", "--format", "github-markdown", flag, "none"]))
      .rejects.toThrow(`${flag} requires`);
  }
});

test("render distinguishes explicit false from omitted presentation options", () => {
  expect(options(["map.md", "--no-numbers"]).presentation.numbers).toBe(false);
  expect(options(["map.md"]).presentation).toStrictEqual({ all: false });
  expect(() => options(["map.md", "--numbers", "--no-numbers"])).toThrow("--no-numbers");
  expect(() => options(["map.md", "--mode", "progress"])).toThrow("requires --step");
});

function presentation(html: string) {
  return JSON.parse(html.match(/id="model">(.*?)<\/script>/)![1]).presentation;
}

test("build and serve carry presentation flags into published widgets", async () => {
  const dir = mkdtempSync(join(tmpdir(), "paths-options-"));
  const root = join(dir, "wiki");
  const out = join(dir, "widgets");
  const flags = ["--theme", "dark", "--toolbar", "fit,zoom", "--controls", "compact",
    "--flow-selector", "scroll", "--flow-selector-threshold", "7"];
  const shared = { theme: "dark", toolbar: ["fit", "zoom"], controls: "compact",
    flowSelector: "scroll", flowSelectorThreshold: 7 };
  try {
    await Bun.write(join(root, "map.md"), "```mermaid\nflowchart LR\n A first@--> B\n```");
    await build(["build", root, "-o", out, "--format", "widgets", ...flags, "--mode", "step", "--numbers"]);
    expect(presentation(await Bun.file(join(out, "map.html")).text())).toMatchObject({
      ...shared, mode: "step", numbers: true,
    });
    const child = Bun.spawn([process.execPath, "index.ts", "serve", root, "--port", "0", ...flags, "--mode", "progress", "--no-numbers"], { stdout: "pipe", stderr: "inherit" });
    try {
      const first = await child.stdout.getReader().read();
      const url = new TextDecoder().decode(first.value).split("pathmd preview: ")[1].trim();
      const response = await fetch(new URL("/map.widget.html", url));
      expect(presentation(await response.text())).toMatchObject({
        ...shared, mode: "progress", numbers: false,
      });
    } finally {
      child.kill();
      await child.exited;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
