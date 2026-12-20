// CSV helpers: UTF-8 with a byte-order mark so Excel keeps Vietnamese
// characters, plus long-to-wide pivoting for the analysis file.
import Papa from "papaparse";

export type Row = Record<string, unknown>;

export function toCsv(rows: Row[], columns?: string[]): string {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const data = rows.map((r) =>
    cols.map((c) => {
      const v = r[c];
      if (v === null || v === undefined) return "";
      if (typeof v === "object") return JSON.stringify(v);
      return v as string | number | boolean;
    })
  );
  return Papa.unparse({ fields: cols, data }, { newline: "\r\n" });
}

export function download(filename: string, text: string, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["\ufeff", text], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function parseCsv(text: string): { columns: string[]; rows: Record<string, string>[]; errors: string[] } {
  const res = Papa.parse<Record<string, string>>(text.replace(/^\ufeff/, ""), { header: true, skipEmptyLines: true });
  return {
    columns: res.meta.fields ?? [],
    rows: res.data,
    errors: res.errors.map((e) => `row ${e.row ?? "?"}: ${e.message}`),
  };
}

/** Long rows -> one row per key, with one column per `colKey` value. */
export function pivot(rows: Row[], key: string, colKey: string, valueKey: string, prefix = ""): Map<string, Row> {
  const out = new Map<string, Row>();
  for (const r of rows) {
    const k = String(r[key]);
    const row = out.get(k) ?? { [key]: k };
    row[`${prefix}${r[colKey]}`] = r[valueKey];
    out.set(k, row);
  }
  return out;
}

/** Joins several maps keyed by the same id into wide rows. */
export function joinWide(keyName: string, ...maps: Map<string, Row>[]): Row[] {
  const keys = new Set<string>();
  maps.forEach((m) => m.forEach((_v, k) => keys.add(k)));
  return [...keys].sort().map((k) => Object.assign({ [keyName]: k }, ...maps.map((m) => m.get(k) ?? {})));
}

/** Cronbach's alpha for a set of item columns (listwise deletion). */
export function cronbachAlpha(rows: Row[], items: string[]): number | null {
  const complete = rows
    .map((r) => items.map((i) => (r[i] === null || r[i] === undefined || r[i] === "" ? NaN : Number(r[i]))))
    .filter((v) => v.every((x) => Number.isFinite(x)));
  const k = items.length;
  if (k < 2 || complete.length < 3) return null;
  const variance = (xs: number[]) => {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
  };
  const itemVars = items.map((_, j) => variance(complete.map((r) => r[j])));
  const totalVar = variance(complete.map((r) => r.reduce((a, b) => a + b, 0)));
  if (totalVar === 0) return null;
  return (k / (k - 1)) * (1 - itemVars.reduce((a, b) => a + b, 0) / totalVar);
}

/** Straight-lining: the same answer on every item of a part. */
export function isStraightLine(values: (number | null)[]): boolean {
  const v = values.filter((x): x is number => x !== null);
  return v.length >= 5 && v.every((x) => x === v[0]);
}
