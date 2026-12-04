export type RoleType = "builtin" | "osw_ie" | "custom";

export type RoleRow = {
  id: number;
  roleCode: string;
  label: string;
  description: string | null;
  type: RoleType;
  allowedTools: string[];
  allowedSkills: string[];
  maxMessagesPerHour: number;
  isAdmin: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CatalogTool = {
  name: string;
  label: string;
  description: string;
};

export type CatalogSkill = {
  name: string;
  label: string;
  description: string;
  version?: string;
};

export type Catalog = {
  tools: CatalogTool[];
  builtinTools: CatalogTool[];
  skills: CatalogSkill[];
};

export type AdminUser = {
  id: number;
  email: string;
  workNumber: string | null;
  phone: string | null;
  name: string | null;
  rolesLocked: boolean;
  createdAt: string;
  updatedAt: string;
  roleCodes: string[];
};

export type AdminCase = {
  id: number;
  title: string;
  description: string | null;
  category: string;
  tags: string[];
  chatId: string | null;
  createdAt: string;
};

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText} ${text}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const adminApi = {
  listRoles: () => jsonFetch<{ roles: RoleRow[] }>("/api/admin/roles"),
  createRole: (body: {
    roleCode: string;
    label: string;
    description?: string;
    allowedTools: string[];
    allowedSkills: string[];
    maxMessagesPerHour: number;
    isAdmin: boolean;
    type?: RoleType;
  }) =>
    jsonFetch<{ role: RoleRow }>("/api/admin/roles", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateRole: (
    id: number,
    patch: Partial<{
      label: string;
      description: string | null;
      allowedTools: string[];
      allowedSkills: string[];
      maxMessagesPerHour: number;
      isAdmin: boolean;
    }>
  ) =>
    jsonFetch<{ role: RoleRow }>(`/api/admin/roles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteRole: (id: number) =>
    jsonFetch<void>(`/api/admin/roles/${id}`, { method: "DELETE" }),
  getCatalog: () => jsonFetch<Catalog>("/api/admin/catalog"),
  listUsers: (params: { page: number; pageSize: number; search?: string }) => {
    const sp = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
    });
    if (params.search) {
      sp.set("search", params.search);
    }
    return jsonFetch<{
      users: AdminUser[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/api/admin/users?${sp.toString()}`);
  },
  getUser: (id: number) =>
    jsonFetch<{ user: AdminUser; roleCodes: string[] }>(
      `/api/admin/users/${id}`
    ),
  updateUser: (
    id: number,
    patch: { roleCodes?: string[]; rolesLocked?: boolean }
  ) =>
    jsonFetch<{ user: AdminUser; roleCodes: string[] }>(
      `/api/admin/users/${id}`,
      { method: "PATCH", body: JSON.stringify(patch) }
    ),
  listCases: () => jsonFetch<{ cases: AdminCase[] }>("/api/admin/cases"),
  updateCase: (
    id: number,
    patch: Partial<{
      title: string;
      description: string | null;
      category: string;
      tags: string[];
    }>
  ) =>
    jsonFetch<{ case: AdminCase }>("/api/admin/cases", {
      method: "PATCH",
      body: JSON.stringify({ id, ...patch }),
    }),
  deleteCase: (id: number) =>
    jsonFetch<void>(`/api/admin/cases?id=${id}`, { method: "DELETE" }),
};
