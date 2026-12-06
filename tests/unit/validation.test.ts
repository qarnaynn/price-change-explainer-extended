import { describe, expect, it } from "vitest";
import { isIsoDate, priceProblem, reasonProblem } from "../../shared/utils/validation";
import { submissionSchema } from "../../server/utils/schemas";
import { input } from "../helpers";

describe("price validation", () => {
  it.each(["1", "0.5", "123456789.123456", "1.8250"])("accepts %s", (v) => expect(priceProblem(v)).toBeNull());
  it.each(["", "0", "0.0", "-1", "1e3", "1,5", "abc", "1.1234567", "1234567890"])("rejects %s", (v) => expect(priceProblem(v)).not.toBeNull());
});

describe("reason validation", () => {
  it("accepts a real reason", () => expect(reasonProblem("Aluminium ingot cost up 8%")).toBeNull());
  it.each(["", "short", "?????????????", "aaaaaaaaaaaa", "n/a", "1234567890 12"])("rejects %j", (v) => expect(reasonProblem(v)).not.toBeNull());
});

describe("dates", () => {
  it("checks real calendar dates", () => {
    expect(isIsoDate("2027-02-28")).toBe(true);
    expect(isIsoDate("2027-02-30")).toBe(false);
    expect(isIsoDate("27-01-01")).toBe(false);
  });
});

describe("submission schema", () => {
  it("accepts per 1, 100 and 1000 only", () => {
    for (const per of [1, 100, 1000]) expect(submissionSchema.safeParse(input({ per })).success).toBe(true);
    for (const per of [0, 10, 5000]) expect(submissionSchema.safeParse(input({ per })).success).toBe(false);
  });
  it("keeps the price as an exact decimal string", () => {
    const r = submissionSchema.parse(input({ price: "0.1" }));
    expect(r.price).toBe("0.1");
  });
  it("rejects a price sent as a float-like exponent", () => {
    expect(submissionSchema.safeParse(input({ price: "1e-7" })).success).toBe(false);
  });
});
