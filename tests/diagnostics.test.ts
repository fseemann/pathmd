import { expect, test } from "bun:test";
import { diagnostic, formatDiagnostic, suggest } from "../src/diagnostics";
import { report } from "../src/reports";

test("unknown edges include the nearest plausible ID and source location", () => {
  const hint = suggest("authorise", ["AuthoriseX", "authorize", "refund"]);
  expect(hint).toBe("authorize");
  expect(suggest("typo", ["refund", "capture"])).toBeUndefined();
  expect(suggest("pay", [])).toBeUndefined();
  const d = diagnostic(
    "P001",
    "orders.md",
    "unknown edge authorise",
    7,
    4,
    hint,
  );
  expect(d.severity).toBe("error");
  const text = formatDiagnostic(d);
  for (const part of [
    "orders.md: unknown edge authorise",
    "7:4",
    "P001",
    "error",
    "authorize",
  ])
    expect(text).toContain(part);
});

const summary = { pages: 1, diagrams: 2, useCases: 3, edges: 5 };
const warning = diagnostic("P101", "orders.md", "unused edge");
const info = diagnostic("P201", "orders.md", "overview");

test("JSON reports are versioned and strictness changes validity, not severity", () => {
  expect(warning).toMatchObject({ severity: "warning", line: 1, column: 1 });
  expect(info.severity).toBe("info");
  const diagnostics = [warning, info];
  for (const strict of [false, true]) {
    const result = report(diagnostics, strict, "json", summary);
    expect(result.stderr).toBe("");
    expect(result.exitCode).toBe(strict ? 1 : 0);
    expect(JSON.parse(result.stdout)).toEqual({
      version: 1,
      summary,
      diagnostics,
      valid: !strict,
    });
  }
  expect(report([info], true, "json", summary).exitCode).toBe(0);
});

test("text reports separate diagnostics from page and directory summaries", () => {
  expect(report([warning], false, "text", summary)).toEqual({
    stdout: "Valid: 3 use cases, 5 edges",
    stderr: formatDiagnostic(warning),
    exitCode: 0,
  });
  expect(report([], true, "text", { ...summary, pages: 2 }).stdout).toBe(
    "Validated: 2 pages, 2 diagrams",
  );
  const error = diagnostic("P010", "orders.md", "duplicate");
  const failure = report([info, error], false, "text", summary);
  expect(failure.exitCode).toBe(1);
  expect(failure.stderr).toBe([info, error].map(formatDiagnostic).join("\n"));
  expect(failure.stdout).not.toContain("Valid:");
});