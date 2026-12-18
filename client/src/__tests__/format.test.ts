import { describe, expect, it } from "vitest";
import { formatCompensation, formatDeadline } from "@/lib/format";

describe("format helpers", () => {
  it("formats internship stipend range in INR", () => {
    expect(
      formatCompensation({
        opportunityType: "INTERNSHIP",
        stipendMin: 40000,
        stipendMax: 55000,
        ctcMinLpa: null,
        ctcMaxLpa: null
      })
    ).toBe("₹40,000–₹55,000 / mo");
  });

  it("formats fresher CTC range in LPA", () => {
    expect(
      formatCompensation({
        opportunityType: "FRESHER_JOB",
        stipendMin: null,
        stipendMax: null,
        ctcMinLpa: 10.5,
        ctcMaxLpa: 14
      })
    ).toBe("10.5–14 LPA");
  });

  it("formats null deadline as rolling review", () => {
    expect(formatDeadline(null)).toBe("Rolling review");
  });
});
