export type Role = "supplier" | "item_manager" | "procurement" | "admin";

export const ROLES: Role[] = ["supplier", "item_manager", "procurement", "admin"];

export type Action =
  | "submission.create"
  | "submission.read_own"
  | "submission.withdraw_own"
  | "submission.read_all"
  | "submission.decide"
  | "export.create"
  | "export.read"
  | "procurement.view"
  | "procurement.explain"
  | "user.manage"
  | "supplier.manage"
  | "legacy.import"
  | "backup.create"
  | "audit.read";

const MATRIX: Record<Role, Action[]> = {
  supplier: ["submission.create", "submission.read_own", "submission.withdraw_own"],
  item_manager: ["submission.read_all", "submission.decide", "export.create", "export.read", "procurement.view"],
  procurement: ["submission.read_all", "procurement.view", "procurement.explain"],
  admin: ["submission.read_all", "user.manage", "supplier.manage", "legacy.import", "backup.create", "audit.read"],
};

export function can(role: Role | undefined | null, action: Action): boolean {
  if (!role) return false;
  return MATRIX[role]?.includes(action) ?? false;
}

export function homeFor(role: Role): string {
  switch (role) {
    case "supplier":
      return "/supplier/submit";
    case "item_manager":
      return "/manager/queue";
    case "procurement":
      return "/procurement";
    case "admin":
      return "/admin/users";
  }
}
