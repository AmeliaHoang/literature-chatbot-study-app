import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import guide from "./user-guide.json";

describe("user guide", () => {
  it("has both languages for every section", () => {
    for (const s of guide.sections) {
      expect(s.title.vi && s.title.en && s.body.vi && s.body.en, s.id).toBeTruthy();
      for (const r of s.roles) expect(Object.keys(guide.roles)).toContain(r);
    }
  });
  it("covers every role", () => {
    for (const r of Object.keys(guide.roles)) {
      expect(guide.sections.some((s) => s.roles.includes(r)), r).toBe(true);
    }
  });
  it("shows students only the student part", () => {
    const ids = guide.sections.filter((s) => s.roles.includes("student")).map((s) => s.id);
    expect(ids).toEqual(["student"]);
  });
  it("matches docs/USER_GUIDE.md (run scripts/make-user-guide.py after editing)", () => {
    const md = readFileSync(new URL("../../../docs/USER_GUIDE.md", import.meta.url), "utf8");
    for (const s of guide.sections) {
      expect(md).toContain(s.body.en);
      expect(md).toContain(s.body.vi);
    }
  });
});
