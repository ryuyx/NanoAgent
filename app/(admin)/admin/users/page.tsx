"use client";

import { LockIcon, SearchIcon, UnlockIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { TableEmpty, TableLoading } from "@/components/admin/table-states";
import { UserEditorDialog } from "@/components/admin/user-editor-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type AdminUser, adminApi, type RoleRow } from "@/lib/admin/client";

const PAGE_SIZE = 20;

function initials(name?: string | null) {
  if (!name?.trim()) return "?";
  return name.trim().charAt(0).toUpperCase();
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [editing, setEditing] = useState<AdminUser | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersData, rolesData] = await Promise.all([
        adminApi.listUsers({
          page,
          pageSize: PAGE_SIZE,
          search: search || undefined,
        }),
        adminApi.listRoles(),
      ]);
      setUsers(usersData.users);
      setTotal(usersData.total);
      setRoles(rolesData.roles);
    } catch (e) {
      toast.error(`加载用户失败: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {loading ? "正在读取用户…" : `共 ${total} 位用户`}
        </p>
        <div className="relative w-full sm:w-72">
          <SearchIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="搜索姓名 / 邮箱 / 工号…"
            value={search}
          />
        </div>
      </div>

      {loading ? (
        <TableLoading />
      ) : users.length === 0 ? (
        <TableEmpty
          hint={search ? "换个关键词试试" : undefined}
          title={search ? `未找到「${search}」相关用户` : "暂无用户"}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">用户</th>
                  <th className="px-4 py-3 font-medium">角色</th>
                  <th className="px-4 py-3 font-medium">本地角色</th>
                  <th className="px-4 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr
                    className="border-b border-border/60 transition-colors last:border-b-0 hover:bg-muted/30"
                    key={u.id}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden
                          className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-sm font-semibold"
                        >
                          {initials(u.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {u.name ?? "未命名用户"}
                          </div>
                          <div className="truncate font-mono text-[11px] text-muted-foreground">
                            {u.email}
                            {u.workNumber ? ` · ${u.workNumber}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.roleCodes.length === 0 ? (
                          <span className="text-xs text-muted-foreground">
                            无
                          </span>
                        ) : (
                          u.roleCodes.map((c) => (
                            <span
                              className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground"
                              key={c}
                            >
                              {c}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                        title={
                          u.rolesLocked
                            ? "SSO 登录不会覆写本地角色"
                            : "SSO 登录会覆写本地角色"
                        }
                      >
                        {u.rolesLocked ? (
                          <LockIcon className="size-3.5 text-amber-600" />
                        ) : (
                          <UnlockIcon className="size-3.5" />
                        )}
                        {u.rolesLocked ? "锁定" : "跟随外部同步"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end">
                        <Button
                          onClick={() => setEditing(u)}
                          size="sm"
                          variant="outline"
                        >
                          编辑角色
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            共 {total} 条，第 {page}/{totalPages} 页
          </span>
          <div className="flex gap-2">
            <Button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              size="sm"
              variant="outline"
            >
              上一页
            </Button>
            <Button
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              size="sm"
              variant="outline"
            >
              下一页
            </Button>
          </div>
        </div>
      )}

      {editing && (
        <UserEditorDialog
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
          roles={roles}
          user={editing}
        />
      )}
    </div>
  );
}
