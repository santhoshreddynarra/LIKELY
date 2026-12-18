import { describe, expect, it } from "vitest";
import {
  formatCompensation,
  formatDeadline,
  formatGradYears,
  formatPostedDate,
  formatStringList
} from "@/lib/format";

describe("format helpers", () => {
  it("formats internship stipend range in INR and returns Not specified when unknown", () => {
    expect(
      formatCompensation({
        opportunityType: "INTERNSHIP",
        stipendMin: 40000,
        stipendMax: 55000,
        ctcMinLpa: null,
        ctcMaxLpa: null
      })
    ).toBe("₹40,000–₹55,000 / mo");

    expect(
      formatCompensation({
        opportunityType: "INTERNSHIP",
        stipendMin: null,
        stipendMax: null,
        ctcMinLpa: null,
        ctcMaxLpa: null
      })
    ).toBe("Not specified");
  });

  it("formats fresher CTC range in LPA and returns Not specified when unknown", () => {
    expect(
      formatCompensation({
        opportunityType: "FRESHER_JOB",
        stipendMin: null,
        stipendMax: null,
        ctcMinLpa: 10.5,
        ctcMaxLpa: 14
      })
    ).toBe("10.5–14 LPA");

    expect(
      formatCompensation({
        opportunityType: "FRESHER_JOB",
        stipendMin: null,
        stipendMax: null,
        ctcMinLpa: null,
        ctcMaxLpa: null
      })
    ).toBe("Not specified");
  });

  it("formats null dates and empty eligibility arrays as Not specified", () => {
    expect(formatDeadline(null)).toBe("Not specified");
    expect(formatPostedDate(null)).toBe("Not specified");
    expect(formatGradYears([])).toBe("Not specified");
    expect(formatGradYears([2026, 2027])).toBe("2026, 2027");
    expect(formatStringList([])).toBe("Not specified");
  });
});
