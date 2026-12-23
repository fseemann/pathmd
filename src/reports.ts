import { type Diagnostic, formatDiagnostic } from "./diagnostics";

type Summary = {
  pages: number;
  diagrams: number;
  useCases: number;
  edges: number;
};

export function report(
  diagnostics: Diagnostic[],
  strict: boolean,
  format: "json" | "text",
  summary: Summary,
): { stdout: string; stderr: string; exitCode: number } {
  const valid = !diagnostics.some(
    (d) => d.severity === "error" || (strict && d.severity === "warning"),
  );
  const exitCode = valid ? 0 : 1;
  if (format === "json") {
    return {
      stdout: JSON.stringify({ version: 1, summary, diagnostics, valid }),
      stderr: "",
      exitCode,
    };
  }
  const counts =
    summary.pages === 1
      ? `${summary.useCases} use cases, ${summary.edges} edges`
      : `${summary.pages} pages, ${summary.diagrams} diagrams`;
  const label = !valid
    ? "Invalid"
    : summary.pages === 1
      ? "Valid"
      : "Validated";
  return {
    stdout: `${label}: ${counts}`,
    stderr: diagnostics.map(formatDiagnostic).join("\n"),
    exitCode,
  };
}
