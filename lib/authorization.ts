import type { AdminRole } from "@/lib/auth";

export type AdminPermission =
  | "workforce:read"
  | "workforce:manage"
  | "workforce:team"
  | "workforce:approve"
  | "staff-accounts:manage"
  | "requests:manage"
  | "customers:manage"
  | "operations:manage"
  | "finance:manage"
  | "analytics:read"
  | "cms:manage"
  | "settings:manage"
  | "self-service";

const permissions: Record<AdminRole, readonly AdminPermission[]> = {
  SUPER_ADMIN: [
    "workforce:read",
    "workforce:manage",
    "workforce:team",
    "workforce:approve",
    "staff-accounts:manage",
    "requests:manage",
    "customers:manage",
    "operations:manage",
    "finance:manage",
    "analytics:read",
    "cms:manage",
    "settings:manage",
    "self-service",
  ],
  ADMIN: [
    "workforce:read",
    "workforce:manage",
    "workforce:team",
    "workforce:approve",
    "requests:manage",
    "customers:manage",
    "operations:manage",
    "analytics:read",
    "self-service",
  ],
  MANAGER: [
    "workforce:read",
    "workforce:manage",
    "workforce:team",
    "workforce:approve",
    "requests:manage",
    "customers:manage",
    "operations:manage",
    "analytics:read",
    "self-service",
  ],
  SUPERVISOR: [
    "workforce:read",
    "workforce:team",
    "operations:manage",
    "self-service",
  ],
  ACCOUNTANT: ["finance:manage", "analytics:read", "self-service"],
  STAFF: ["self-service"],
};

export function hasPermission(
  role: AdminRole | string,
  permission: AdminPermission
): boolean {
  return (
    Object.hasOwn(permissions, role) &&
    permissions[role as AdminRole].includes(permission)
  );
}

export function getRoleLabel(role: AdminRole | string): string {
  if (role === "ADMIN") return "Manager";
  return role.replaceAll("_", " ");
}
