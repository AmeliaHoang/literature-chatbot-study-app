import { describe, expect, it } from "vitest";
import { buildXlsx, crc32, zipStored } from "./xlsx";
import { exportRows } from "../staff/pages/results";

describe("xlsx writer", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("writes a zip with the parts Excel needs", () => {
    const bytes = buildXlsx(["Mã", "Điểm"], [["S0001-K7Q", 3], ["S0002-233", null]]);
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const text = new TextDecoder().decode(bytes);
    for (const part of ["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/styles.xml", "_rels/.rels"]) {
      expect(text).toContain(part);
    }
    expect(text).toContain("<v>3</v>");
    expect(text).toContain("Điểm");
    expect(text).toContain("S0002-233");
  });

  it("escapes XML characters", () => {
    const text = new TextDecoder().decode(buildXlsx(["a"], [["<b> & \"c\""]]));
    expect(text).toContain("&lt;b&gt; &amp; &quot;c&quot;");
  });

  it("zip end record counts the files", () => {
    const z = zipStored([{ name: "a.txt", data: new Uint8Array([1]) }, { name: "b.txt", data: new Uint8Array([2, 3]) }]);
    const end = new DataView(z.buffer, z.length - 22);
    expect(end.getUint32(0, true)).toBe(0x06054b50);
    expect(end.getUint16(10, true)).toBe(2);
  });
});

describe("results export", () => {
  it("keeps numbers as numbers and labels in the chosen language", () => {
    const { labels, values } = exportRows([{ student_code: "S0001-K7Q", part1_score: "2.5", part1_max: 4, round_id: "MAIN-TASK" }], "en");
    expect(labels[0]).toBe("Code");
    expect(values[0][0]).toBe("S0001-K7Q");
    expect(values[0][7]).toBe(2.5);
    expect(values[0][4]).toBe("MAIN-TASK");
  });
});
