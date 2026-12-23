import { expect, test } from "bun:test";
import { launch } from "./browser";
import { paint } from "../src/adapters/paint";
import { present, type Presentation } from "../src/presentation";

const view: Presentation = {
  ...present({}, undefined, {}),
  nodes: { A: "active", B: "hidden" },
  edges: { a: "active", b: "completed" },
  fallback: "dimmed",
};

const diagram = `<svg viewBox="0 0 300 100" width="600" height="200">
  <defs><marker id="end"><path d="M0 0L10 5L0 10Z"/></marker></defs>
  <g transform="translate(50 50)">
    <path class="flowchart-link" data-id="a" d="M0 0H200" marker-end="url(#end)"/>
    <path class="flowchart-link" data-id="b" d="M0 2H200" marker-end="url(#end)"/>
    <path class="flowchart-link" data-id="constructor" d="M0 5H200"/>
    <g class="node" data-node="A"><rect x="70" y="-30" width="60" height="60"/><text x="80">Test</text></g>
    <g class="node" data-node="B"><circle r="10"/></g>
  </g>
</svg>`;

async function check(run: (page: import("playwright").Page) => Promise<void>) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setContent(diagram);
    await page.evaluate(`window.paint = (${paint.toString()})`);
    await run(page);
  } finally {
    await browser.close();
  }
}

function apply(page: import("playwright").Page, p: Presentation) {
  return page.evaluate(
    `window.paint(document.querySelector('svg'), ${JSON.stringify(p)})`,
  );
}

test("serialized painter recolors shared arrows independently and resets states", () =>
  check(async (page) => {
    await apply(page, view);
    expect(await page.locator("path.active").count()).toBe(1);
    expect(await page.locator("path.completed").count()).toBe(1);
    expect(
      await page
        .locator("path.dim")
        .evaluate((e) => getComputedStyle(e).opacity),
    ).toBe("0.28");
    expect(await page.locator('[data-node="B"]').isVisible()).toBeFalse();
    const colors = () =>
      page.locator("[marker-end]").evaluateAll((paths) =>
        paths.map((path) => {
          const { stroke, markerEnd } = getComputedStyle(path);
          const id = markerEnd.split("#")[1].split('"')[0];
          return [
            stroke,
            getComputedStyle(
              document.getElementById(id)!.querySelector("path")!,
            ).fill,
          ];
        }),
      );
    expect(await colors()).toEqual([
      ["rgb(0, 129, 106)", "rgb(0, 129, 106)"],
      ["rgb(82, 117, 151)", "rgb(82, 117, 151)"],
    ]);
    await apply(page, {
      ...view,
      nodes: {},
      edges: {},
      fallback: "default",
      theme: { ...view.theme, name: "print", line: "black" },
    });
    expect(await page.locator(".active,.completed,.dim").count()).toBe(0);
    expect(await page.locator('[data-state="default"]').count()).toBe(5);
    expect(await page.locator('[data-node="B"]').isVisible()).toBeTrue();
    expect(await colors()).toEqual(
      Array(2).fill(["rgb(0, 0, 0)", "rgb(0, 0, 0)"]),
    );
  }));

test("badge positions avoid nodes and peers in transformed SVGs at any zoom", () =>
  check(async (page) => {
    const numbered = {
      ...view,
      theme: present({}, undefined, { theme: "dark" }).theme,
      badges: [
        { id: "a", numbers: [1, 3], description: "1. <send>\n3. retry" },
        { id: "b", numbers: [2], description: "2. ack" },
      ],
    };
    await apply(page, numbered);
    const badges = page.locator("g[data-badge]");
    expect(await badges.count()).toBe(2);
    expect(await badges.first().locator("title").textContent()).toBe(
      numbered.badges[0].description,
    );
    expect(await badges.first().locator("text").textContent()).toMatch(
      /1,\s*3/,
    );
    const positions = () =>
      badges.evaluateAll((items) =>
        items.map((e) => e.getAttribute("transform")),
      );
    const before = await positions();
    await page
      .locator("svg")
      .evaluate((el) => (el.style.transform = "scale(.7)"));
    await apply(page, numbered);
    expect(await positions()).toEqual(before);
    const boxes = await page
      .locator('[data-node="A"],g[data-badge]')
      .evaluateAll((items) =>
        items.map((e) => e.getBoundingClientRect().toJSON()),
      );
    for (const [i, box] of boxes.entries()) {
      expect(box.width).toBeGreaterThan(0);
      for (const other of boxes.slice(0, i))
        expect(
          box.left >= other.right ||
            box.right <= other.left ||
            box.top >= other.bottom ||
            box.bottom <= other.top,
        ).toBeTrue();
    }
    await apply(page, view);
    expect(await badges.count()).toBe(0);
    expect(await page.locator("svg").getAttribute("viewBox")).toBe(
      "0 0 300 100",
    );
  }));

test("dense fallback keeps grouped numbers inside the original viewBox", () =>
  check(async (page) => {
    await page
      .locator("svg")
      .evaluate((el) => el.setAttribute("viewBox", "120 25 60 50"));
    await apply(page, {
      ...view,
      badges: [{ id: "a", numbers: [1, 3, 7, 10], description: "Retries" }],
    });
    const box = await page.locator("[data-badge]").evaluate((el) => {
      const { x, y, width, height } = (el as SVGGElement).getBBox();
      const matrix = (el as SVGGElement).transform.baseVal.consolidate()!
        .matrix;
      return [
        x + matrix.e,
        y + matrix.f,
        x + matrix.e + width,
        y + matrix.f + height,
      ];
    });
    expect(box[0]).toBeGreaterThanOrEqual(120);
    expect(box[1]).toBeGreaterThanOrEqual(25);
    expect(box[2]).toBeLessThanOrEqual(180);
    expect(box[3]).toBeLessThanOrEqual(75);
  }));
