// Reads a questionnaire codebook CSV (see web/public/templates/questionnaire_codebook_template.csv
// and docs/CODEBOOK.md) and checks every row before anything is saved.
import Papa from "papaparse";

export const CODEBOOK_COLUMNS = [
  "item_code", "part", "sort_order", "part_title_vi", "part_title_en", "stem_vi", "stem_en", "text_vi", "text_en",
  "response_kind", "scale_min", "scale_max", "scale_labels_vi", "scale_labels_en", "choices",
  "construct", "subscale", "target_dimension", "orientation", "reverse_scored", "is_marker", "source",
] as const;

export const REQUIRED_COLUMNS = ["item_code", "part", "response_kind"] as const;

export interface Choice { value: number; label_vi: string; label_en: string }

export interface CodebookItem {
  item_code: string;
  part: string;
  sort_order: number;
  part_title_vi: string | null;
  part_title_en: string | null;
  stem_vi: string | null;
  stem_en: string | null;
  text_vi: string | null;
  text_en: string | null;
  response_kind: "likert" | "choice";
  scale_min: number;
  scale_max: number;
  scale_labels_vi: string[] | null;
  scale_labels_en: string[] | null;
  choices: Choice[] | null;
  construct: string | null;
  subscale: string | null;
  target_dimension: string | null;
  orientation: "M" | "P" | null;
  reverse_scored: boolean;
  is_marker: boolean;
  source: string | null;
}

export interface CodebookResult {
  items: CodebookItem[];
  errors: string[];   // the file cannot be saved while there are errors
  warnings: string[]; // saved anyway, but worth a look
  columns: string[];
}

/** Picks the separator from the header line, so files saved by Excel with ";" also work. */
export function detectDelimiter(text: string): string {
  const header = text.replace(/^\ufeff/, "").split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, header.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

const TRUE = new Set(["true", "1", "yes", "y", "x", "có", "co", "đúng", "dung"]);
const FALSE = new Set(["", "false", "0", "no", "n", "không", "khong", "sai"]);

function blank(v: unknown): string | null {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
}

function list(v: unknown): string[] | null {
  const s = blank(v);
  return s ? s.split("|").map((x) => x.trim()) : null;
}

/** "1=Nam|Male;2=Nữ|Female" -> [{value:1,label_vi:"Nam",label_en:"Male"}, ...] */
export function parseChoices(v: string): { choices: Choice[]; error?: string } {
  const choices: Choice[] = [];
  for (const part of v.split(";").map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(-?\d+)\s*=\s*([^|]*)(?:\|(.*))?$/);
    if (!m) return { choices, error: `"${part}" should look like 1=Vietnamese label|English label` };
    const vi = m[2].trim();
    const en = (m[3] ?? "").trim();
    if (!vi && !en) return { choices, error: `choice ${m[1]} has no label` };
    choices.push({ value: Number(m[1]), label_vi: vi || en, label_en: en || vi });
  }
  return { choices };
}

export function parseCodebook(text: string): CodebookResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const res = Papa.parse<Record<string, string>>(text.replace(/^\ufeff/, ""), {
    header: true, skipEmptyLines: "greedy", delimiter: detectDelimiter(text),
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const columns = res.meta.fields ?? [];
  for (const e of res.errors) errors.push(`Row ${(e.row ?? 0) + 2}: ${e.message}`);
  for (const c of REQUIRED_COLUMNS) if (!columns.includes(c)) errors.push(`The column "${c}" is missing.`);
  const unknown = columns.filter((c) => !(CODEBOOK_COLUMNS as readonly string[]).includes(c));
  if (unknown.length) warnings.push(`These columns are not used and will be ignored: ${unknown.join(", ")}.`);
  if (errors.length) return { items: [], errors, warnings, columns };

  const items: CodebookItem[] = [];
  const seen = new Map<string, number>();
  res.data.forEach((r, i) => {
    const line = i + 2; // row 1 is the header
    const err = (m: string) => errors.push(`Row ${line} (${r.item_code || "no code"}): ${m}`);
    const code = blank(r.item_code);
    if (!code) return err("item_code is empty.");
    if (!/^[A-Za-z0-9_.-]{1,30}$/.test(code)) err("item_code may use only letters, digits, _ . - (up to 30).");
    if (seen.has(code.toLowerCase())) err(`item_code is the same as row ${seen.get(code.toLowerCase())}.`);
    seen.set(code.toLowerCase(), line);

    const part = blank(r.part);
    if (!part) err("part is empty.");
    const sortRaw = blank(r.sort_order);
    const sort = sortRaw === null ? i + 1 : Number(sortRaw);
    if (!Number.isInteger(sort)) err("sort_order must be a whole number.");

    const text_vi = blank(r.text_vi);
    const text_en = blank(r.text_en);
    if (!text_vi && !text_en) err("text_vi and text_en are both empty.");
    else if (!text_vi) warnings.push(`Row ${line} (${code}): no Vietnamese wording yet, so students will see the English.`);

    const kind = (blank(r.response_kind) ?? "").toLowerCase();
    if (kind !== "likert" && kind !== "choice") err('response_kind must be "likert" or "choice".');

    let choices: Choice[] | null = null;
    const chRaw = blank(r.choices);
    if (kind === "choice") {
      if (!chRaw) err("a choice item needs its choices, e.g. 1=Nam|Male;2=Nữ|Female.");
      else {
        const p = parseChoices(chRaw);
        if (p.error) err(p.error);
        choices = p.choices;
        const values = p.choices.map((c) => c.value);
        if (new Set(values).size !== values.length) err("two choices have the same number.");
      }
    } else if (chRaw) warnings.push(`Row ${line} (${code}): choices are ignored for a likert item.`);

    let min = blank(r.scale_min) === null ? NaN : Number(r.scale_min);
    let max = blank(r.scale_max) === null ? NaN : Number(r.scale_max);
    if (kind === "choice" && choices?.length) {
      const vs = choices.map((c) => c.value);
      if (Number.isNaN(min)) min = Math.min(...vs);
      if (Number.isNaN(max)) max = Math.max(...vs);
      if (vs.some((v) => v < min || v > max)) err(`every choice number must be between scale_min ${min} and scale_max ${max}.`);
    }
    if (!Number.isInteger(min) || !Number.isInteger(max)) err("scale_min and scale_max must be whole numbers.");
    else if (min >= max) err("scale_min must be smaller than scale_max.");

    const labels_vi = list(r.scale_labels_vi);
    const labels_en = list(r.scale_labels_en);
    if (kind === "likert" && Number.isInteger(min) && Number.isInteger(max)) {
      const n = max - min + 1;
      if (!labels_vi && !labels_en) err(`a likert item needs its scale labels (${n} labels, separated by |).`);
      if (labels_vi && labels_vi.length !== n) err(`scale_labels_vi has ${labels_vi.length} labels but the scale ${min}–${max} has ${n} points.`);
      if (labels_en && labels_en.length !== n) err(`scale_labels_en has ${labels_en.length} labels but the scale ${min}–${max} has ${n} points.`);
    }

    const bool = (name: string) => {
      const v = String(r[name] ?? "").trim().toLowerCase();
      if (TRUE.has(v)) return true;
      if (!FALSE.has(v)) err(`${name} must be true or false.`);
      return false;
    };
    const orientation = (blank(r.orientation) ?? "").toUpperCase();
    if (orientation && orientation !== "M" && orientation !== "P") err('orientation must be empty, "M" or "P".');

    items.push({
      item_code: code, part: part ?? "", sort_order: sort,
      part_title_vi: blank(r.part_title_vi), part_title_en: blank(r.part_title_en),
      stem_vi: blank(r.stem_vi), stem_en: blank(r.stem_en), text_vi, text_en,
      response_kind: kind as "likert" | "choice", scale_min: min, scale_max: max,
      scale_labels_vi: kind === "likert" ? labels_vi ?? labels_en : null,
      scale_labels_en: kind === "likert" ? labels_en ?? labels_vi : null,
      choices, construct: blank(r.construct), subscale: blank(r.subscale), target_dimension: blank(r.target_dimension),
      orientation: (orientation || null) as "M" | "P" | null,
      reverse_scored: bool("reverse_scored"), is_marker: bool("is_marker"), source: blank(r.source),
    });
  });
  if (!res.data.length) errors.push("The file has no item rows.");
  if (!seen.has("a1")) warnings.push("There is no item A1. The app stores A1 as the student's gender (1 male, 2 female, 3 prefer not to say); leave it out if you don't ask about gender.");
  return { items, errors, warnings, columns };
}

/** A blank response file for paper forms: student_code plus one column per item, in order. */
export function responseTemplateColumns(items: { item_code: string; sort_order: number }[]): string[] {
  return ["student_code", ...[...items].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.item_code)];
}
