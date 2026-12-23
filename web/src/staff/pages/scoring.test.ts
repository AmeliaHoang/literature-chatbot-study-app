import { describe, expect, it } from "vitest";
import { scoreSteps } from "./scoring";

describe("short-answer grading", () => {
  it("offers whole and half points up to the maximum", () => {
    expect(scoreSteps(2)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(scoreSteps(1)).toEqual([0, 0.5, 1]);
  });
});
