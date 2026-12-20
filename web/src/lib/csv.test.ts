import { describe, expect, it } from "vitest";
import { cronbachAlpha, isStraightLine, joinWide, parseCsv, pivot, toCsv } from "./csv";

describe("csv helpers", () => {
  it("keeps Vietnamese text and quotes commas", () => {
    const csv = toCsv([{ code: "S0001-K7Q", text: "Đáp án, gợi ý" }]);
    expect(csv).toContain('"Đáp án, gợi ý"');
    const back = parseCsv("\ufeff" + csv);
    expect(back.rows[0].text).toBe("Đáp án, gợi ý");
  });

  it("pivots long rows to wide and joins on the code", () => {
    const long = [
      { student_code: "A", item: "B1", v: 4 },
      { student_code: "A", item: "B2", v: 2 },
      { student_code: "B", item: "B1", v: 5 },
    ];
    const wide = joinWide("student_code", pivot(long, "student_code", "item", "v"), new Map([["B", { grade: 8 }]]));
    expect(wide).toEqual([
      { student_code: "A", B1: 4, B2: 2 },
      { student_code: "B", B1: 5, grade: 8 },
    ]);
  });

  it("computes Cronbach's alpha", () => {
    const rows = [
      { a: 1, b: 1, c: 2 }, { a: 2, b: 2, c: 2 }, { a: 3, b: 3, c: 3 }, { a: 4, b: 4, c: 5 }, { a: 5, b: 4, c: 5 },
    ];
    const alpha = cronbachAlpha(rows, ["a", "b", "c"])!;
    expect(alpha).toBeGreaterThan(0.9);
    expect(cronbachAlpha(rows.slice(0, 2), ["a", "b"])).toBeNull();
  });

  it("flags straight-lining", () => {
    expect(isStraightLine([3, 3, 3, 3, 3])).toBe(true);
    expect(isStraightLine([3, 3, 4, 3, 3])).toBe(false);
    expect(isStraightLine([3, 3])).toBe(false);
  });
});
