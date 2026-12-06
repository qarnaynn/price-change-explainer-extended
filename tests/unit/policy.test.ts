import { describe, expect, it } from "vitest";
import { can, ROLES, type Action } from "../../server/utils/policy";

const ALL: Action[] = ["submission.create", "submission.read_own", "submission.withdraw_own", "submission.read_all", "submission.decide", "export.create", "export.read", "procurement.view", "procurement.explain", "user.manage", "supplier.manage", "legacy.import", "backup.create", "audit.read"];

const EXPECT: Record<string, Action[]> = {
  supplier: ["submission.create", "submission.read_own", "submission.withdraw_own"],
  item_manager: ["submission.read_all", "submission.decide", "export.create", "export.read", "procurement.view"],
  procurement: ["submission.read_all", "procurement.view", "procurement.explain"],
  admin: ["submission.read_all", "user.manage", "supplier.manage", "legacy.import", "backup.create", "audit.read"],
};

describe("role permissions", () => {
  for (const role of ROLES) {
    it(`${role} gets exactly its own actions`, () => {
      for (const a of ALL) expect(can(role, a), `${role} ${a}`).toBe(EXPECT[role].includes(a));
    });
  }
  it("nobody without a role can do anything", () => {
    for (const a of ALL) expect(can(null, a)).toBe(false);
  });
  it("the administrator cannot approve prices", () => expect(can("admin", "submission.decide")).toBe(false));
  it("a supplier cannot see all submissions", () => expect(can("supplier", "submission.read_all")).toBe(false));
});
