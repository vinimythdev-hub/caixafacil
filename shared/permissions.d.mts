export type UserRole = 'admin' | 'manager' | 'user' | 'viewer';
export type UserStatus = 'active' | 'suspended';

export type PermissionKey =
  | 'viewTotals'
  | 'createLoan'
  | 'receiveInterest'
  | 'reverseInterest'
  | 'editCapital'
  | 'deleteRecords'
  | 'printSheets'
  | 'editWhatsappConfig'
  | 'manageBackups';

export type UserPermissions = Record<PermissionKey, boolean>;
export type CustomPermissions = Partial<UserPermissions> | null;

export interface RoleMetadataItem {
  label: string;
  shortLabel: string;
  description: string;
}

export interface PermissionMetadataItem {
  key: PermissionKey;
  group: 'finance' | 'tools';
  label: string;
  description: string;
}

export declare const USER_ROLES: readonly UserRole[];
export declare const USER_STATUSES: readonly UserStatus[];
export declare const PERMISSION_KEYS: readonly PermissionKey[];
export declare const ROLE_METADATA: Record<UserRole, RoleMetadataItem>;
export declare const PERMISSION_METADATA: readonly PermissionMetadataItem[];
export declare const ROLE_PERMISSION_PRESETS: Record<UserRole, UserPermissions>;

export declare function isValidRole(role: unknown): role is UserRole;
export declare function isValidUserStatus(status: unknown): status is UserStatus;
export declare function sanitizeCustomPermissions(raw: unknown): CustomPermissions;
export declare function resolveEffectivePermissions(
  role: UserRole | string | null | undefined,
  customPermissions?: unknown,
): UserPermissions;
export declare function countEnabledPermissions(permissions: Partial<UserPermissions> | null | undefined): number;
export declare function validateStateMutationByPermissions(
  prevData: unknown,
  nextData: unknown,
  role: UserRole | string,
  permissions?: unknown,
): { ok: true } | { ok: false; error: string };
