import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseChoices, parseCodebook, responseTemplateColumns } from "./codebook";

const template = readFileSync(new URL("../../public/templates/questionnaire_codebook_template.csv", import.meta.url), "utf8");
const header = template.replace(/^\ufeff/, "").split(/\r?\n/)[0];

describe("codebook template", () => {
  it("reads the sample file with no errors", () => {
    const r = parseCodebook(template);
    expect(r.errors).toEqual([]);
    expect(r.items.map((i) => i.item_code)).toEqual(["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "D1"]);
    const a1 = r.items[0];
    expect(a1.response_kind).toBe("choice");
    expect(a1.choices).toEqual([
      { value: 1, label_vi: "Nam", label_en: "Male" },
      { value: 2, label_vi: "Nữ", label_en: "Female" },
      { value: 3, label_vi: "Không muốn trả lời", label_en: "Prefer not to say" },
    ]);
    const b3 = r.items.find((i) => i.item_code === "B3")!;
    expect(b3.reverse_scored).toBe(true);
    expect(b3.scale_labels_en).toHaveLength(5);
    expect(r.items.find((i) => i.item_code === "C1")!.scale_max).toBe(4);
    expect(r.items.find((i) => i.item_code === "D1")!.is_marker).toBe(true);
  });

  it("also reads a file that Excel saved with semicolons", () => {
    const semi = template.replace(/^\ufeff/, "").split(/\r?\n/).filter(Boolean)
      .map((line) => line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => (c.includes(";") && !c.startsWith('"') ? `"${c}"` : c)).join(";"))
      .join("\n");
    const r = parseCodebook(semi);
    expect(r.errors).toEqual([]);
    expect(r.items).toHaveLength(9);
  });
});

describe("codebook checks", () => {
  it("rejects a likert row whose labels do not match the scale", () => {
    const r = parseCodebook(`${header}\nX1,B,1,,,,,,Item,likert,1,5,a|b|c,a|b|c,,,,,,false,false,`);
    expect(r.errors.join(" ")).toMatch(/3 labels but the scale 1–5 has 5 points/);
  });
  it("rejects repeated item codes and bad choices", () => {
    const r = parseCodebook(`${header}\nX1,A,1,,,,,,Q,choice,,,,,1=Yes|Có;one=No,,,,,false,false,\nx1,A,2,,,,,,Q2,likert,1,2,,a|b,,,,,,false,false,`);
    const all = r.errors.join(" ");
    expect(all).toMatch(/same as row 2/);
    expect(all).toMatch(/should look like/);
  });
  it("works out the scale from the choices when min and max are empty", () => {
    const r = parseCodebook(`${header}\nQ1,A,1,,,,,Câu,Q,choice,,,,,0=Không|No;1=Có|Yes,,,,,false,false,`);
    expect(r.errors).toEqual([]);
    expect([r.items[0].scale_min, r.items[0].scale_max]).toEqual([0, 1]);
  });
  it("parses choices and builds a response template", () => {
    expect(parseChoices("1=A|B").choices).toEqual([{ value: 1, label_vi: "A", label_en: "B" }]);
    expect(responseTemplateColumns([{ item_code: "B1", sort_order: 2 }, { item_code: "A1", sort_order: 1 }])).toEqual(["student_code", "A1", "B1"]);
  });
});
