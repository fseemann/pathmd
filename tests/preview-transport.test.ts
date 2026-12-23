import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { servePreview } from "../src/adapters/preview";

test("preview exposes only published files on loopback and removes its workspace", async () => {
  const root = mkdtempSync(join(tmpdir(), "paths-source-"));
  let output = "";
  try {
    await Bun.write(join(root, "secret.txt"), "not published");
    const server = await servePreview(root, 0, async (site) => {
      output = site;
      await Bun.write(join(site, "index.html"), "<h1>Welcome</h1>");
      await Bun.write(join(site, "a b.txt"), "published");
      await Bun.write(join(site, ".paths-generated"), "marker");
      symlinkSync(root, join(site, "link"));
      return { changed: ["*"], errors: [] };
    });
    try {
      expect(output.startsWith(root)).toBeFalse();
      expect(new URL(server.url).hostname).toBe("127.0.0.1");
      const get = (path: string, init?: RequestInit) =>
        fetch(new URL(path, server.url), init);
      expect(await (await get("/")).text()).toContain("Welcome");
      const asset = await get("/a%20b.txt", {
        headers: { Origin: "https://example.com" },
      });
      expect(asset.headers.has("access-control-allow-origin")).toBeFalse();
      expect(await asset.text()).toBe("published");
      expect(
        (await get("/", { headers: { Host: "example.com" } })).status,
      ).toBe(403);
      for (const path of [
        "/secret.txt",
        "/link/secret.txt",
        "/.paths-generated",
        "/..%2findex.html",
        "/%00",
        "/%zz",
      ]) {
        expect((await get(path)).ok, path).toBeFalse();
      }
    } finally {
      await server.stop();
    }
    expect(existsSync(dirname(output))).toBeFalse();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
async function until(check: () => Promise<boolean>) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return;
    await Bun.sleep(40);
  }
  throw Error("No preview update");
}

test("recover from errors, ignore excluded files and serialize edits during generation", async () => {
  const root = mkdtempSync(join(tmpdir(), "paths-source-"));
  let calls = 0,
    active = 0,
    peak = 0;
  const server = await servePreview(root, 0, async (site) => {
    calls++;
    peak = Math.max(peak, ++active);
    try {
      if (calls === 1) throw Error("</script><em>unsafe</em>");
      if (calls === 2) {
        await Bun.write(join(root, "nested", "image.png"), "updated");
        await Bun.sleep(450);
        return { changed: [], errors: ["broken link"] };
      }
      await Bun.write(join(site, "index.html"), "<h1>Ready</h1>");
      return { changed: ["index.html"], errors: [] };
    } finally {
      active--;
    }
  });
  try {
    const status = async (page = "index.html") =>
      (
        await fetch(new URL("/.paths-preview?page=" + page, server.url))
      ).json() as Promise<{ errors: string[]; revision: number }>;
    const initial = await (await fetch(server.url)).text();
    expect(initial).toContain("<script");
    expect(initial).not.toContain("<em>unsafe</em>");
    expect((await status()).errors[0]).toContain("unsafe");
    await Bun.write(join(root, ".hidden/a.md"), "ignore");
    await Bun.write(join(root, "node_modules/a.md"), "ignore");
    symlinkSync(join(root, ".hidden"), join(root, "alias"));
    await Bun.sleep(550);
    expect(calls).toBe(1);
    await Bun.write(join(root, "nested/index.md"), "update");
    await until(async () => (await status()).errors[0] === "broken link");
    await until(async () => !(await status()).errors.length);
    expect((await status()).revision).toBeGreaterThan(
      (await status("other.html")).revision,
    );
    expect(await (await fetch(server.url)).text()).toContain("Ready");
    expect(calls).toBe(3);
    expect(peak).toBe(1);
  } finally {
    await server.stop();
    rmSync(root, { recursive: true, force: true });
  }
});