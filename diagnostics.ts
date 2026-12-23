export type Diagnostic = {
  code: string;
  severity: "error" | "warning" | "info";
  path: string;
  line: number;
  column: number;
  message: string;
  suggestion?: string;
};

export function diagnostic(
  code: string,
  path: string,
  message: string,
  line = 1,
  column = 1,
  suggestion?: string,
): Diagnostic {
  const severity = code.startsWith("P2")
    ? "info"
    : code.startsWith("P1")
      ? "warning"
      : "error";
  return {
    code,
    severity,
    path,
    line,
    column,
    message,
    ...(suggestion ? { suggestion } : {}),
  };
}

export function formatDiagnostic(d: Diagnostic): string {
  const hint = d.suggestion ? ` (suggestion: ${d.suggestion})` : "";
  return `${d.severity} ${d.code} ${d.line}:${d.column} ${d.path}: ${d.message}${hint}`;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] =
        a[i - 1] === b[j - 1]
          ? diagonal
          : 1 + Math.min(diagonal, above, row[j - 1]);
      diagonal = above;
    }
  }
  return row[b.length];
}

export function suggest(id: string, candidates: string[]): string | undefined {
  if (!id) return undefined;
  let limit = Math.min(3, Math.ceil(id.length / 4));
  let best: string | undefined;
  for (const candidate of candidates) {
    if (!candidate || Math.abs(candidate.length - id.length) > limit) continue;
    const distance = editDistance(id, candidate);
    if (distance === 0) return undefined;
    if (distance <= limit) {
      best = candidate;
      limit = distance - 1;
    }
  }
  return best;
}
