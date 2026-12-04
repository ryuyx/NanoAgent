"use client";

import { PencilIcon, PlusIcon, SearchIcon, TrashIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CapabilityGauge } from "@/components/admin/capability-gauge";
import { RoleEditorDialog } from "@/components/admin/role-editor-dialog";
import { RoleTypeBadge } from "@/components/admin/role-type-badge";
import { TableEmpty, TableLoading } from "@/components/admin/table-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminApi, type Catalog, type RoleRow } from "@/lib/admin/client";

function monogram(label: string) {
  const ch = label.trim().charAt(0);
  return ch ? ch.toUpperCase() : "•";
}

export default function AdminRolesPage() {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<RoleRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ roles }, cat] = await Promise.all([
        adminApi.listRoles(),
        adminApi.getCatalog().catch(() => null),
      ]);
      setRoles(roles);
      setCatalog(cat);
    } catch (e) {
      toast.error(`加载角色失败: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (role: RoleRow) => {
    if (role.isAdmin) {
      toast.error("平台管理员角色不可删除");
      return;
    }
    if (role.type === "builtin") {
      toast.error("内置角色不可删除");
      return;
    }
    // biome-ignore lint/suspicious/noAlert: admin confirm dialog
    if (!confirm(`确认删除角色「${role.label}」(${role.roleCode})？`)) {
      return;
    }
    setDeletingId(role.id);
    try {
      await adminApi.deleteRole(role.id);
      toast.success("已删除");
      await load();
    } catch (e) {
      toast.error(`删除失败: ${(e as Error).message}`);
    } finally {
      setDeletingId(null);
    }
  };

  const toolTotal = catalog?.tools.length ?? 0;
  const skillTotal = catalog?.skills.length ?? 0;

  const query = search.trim().toLowerCase();
  const visibleRoles = query
    ? roles.filter(
        (r) =>
          r.label.toLowerCase().includes(query) ||
          r.roleCode.toLowerCase().includes(query),
      )
    : roles;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {loading ? "正在读取角色…" : `共 ${visibleRoles.length} 个角色`}
        </p>
        <div className="flex items-center gap-3">
          <div className="relative w-full sm:w-72">
            <SearchIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground" />
            <Input
              className="pl-9"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索角色名称 / 编码…"
              value={search}
            />
          </div>
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            新建角色
          </Button>
        </div>
      </div>

      {loading ? (
        <TableLoading />
      ) : visibleRoles.length === 0 ? (
        <TableEmpty
          hint={search ? "换个关键词试试" : undefined}
          action={
            !search ? (
              <Button onClick={() => setCreating(true)} variant="outline">
                <PlusIcon />
                新建第一个角色
              </Button>
            ) : undefined
          }
          title={search ? `未找到「${search}」相关角色` : "暂无角色"}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">角色</th>
                  <th className="px-4 py-3 font-medium">类型</th>
                  <th className="px-4 py-3 font-medium">说明</th>
                  <th className="px-4 py-3 font-medium">能力范围</th>
                  <th className="w-20 px-4 py-3 font-medium">管理</th>
                  <th className="px-4 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {visibleRoles.map((role) => {
                  const toolsAll = role.allowedTools.includes("*");
                  const skillsAll = role.allowedSkills.includes("*");
                  const toolsCount = toolsAll
                    ? toolTotal
                    : role.allowedTools.length;
                  const skillsCount = skillsAll
                    ? skillTotal
                    : role.allowedSkills.length;
                  return (
                    <tr
                      className="border-b border-border/60 transition-colors last:border-b-0 hover:bg-muted/30"
                      key={role.id}
                    >
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-center gap-3">
                          <span
                            aria-hidden
                            className={`flex size-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold ${
                              role.isAdmin
                                ? "border-foreground/20 bg-foreground text-background"
                                : "border-border bg-muted/50 text-foreground"
                            }`}
                          >
                            {monogram(role.label)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 font-medium">
                              <span className="truncate">{role.label}</span>
                            </div>
                            <div className="break-all font-mono text-[11px] text-muted-foreground">
                              {role.roleCode}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <RoleTypeBadge type={role.type} />
                      </td>
                      <td className="max-w-[260px] px-4 py-3 align-top text-muted-foreground">
                        <span className="line-clamp-2 text-sm">
                          {role.description ?? "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <CapabilityGauge
                          skillsAll={skillsAll}
                          skillsCount={skillsCount}
                          skillsTotal={skillTotal}
                          toolsAll={toolsAll}
                          toolsCount={toolsCount}
                          toolsTotal={toolTotal}
                        />
                      </td>
                      <td className="w-20 px-4 py-3 align-center text-xs text-muted-foreground">
                        {role.isAdmin ? "是" : "—"}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <div className="flex justify-end gap-1">
                          <Button
                            aria-label={`编辑 ${role.label}`}
                            onClick={() => setEditing(role)}
                            size="icon-sm"
                            title="编辑"
                            variant="ghost"
                          >
                            <PencilIcon />
                          </Button>
                          <Button
                            aria-label={`删除 ${role.label}`}
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            disabled={
                              role.isAdmin ||
                              role.type === "builtin" ||
                              deletingId === role.id
                            }
                            onClick={() => handleDelete(role)}
                            size="icon-sm"
                            title={
                              role.type === "builtin"
                                ? "内置角色不可删除"
                                : role.isAdmin
                                  ? "平台管理员角色不可删除"
                                  : "删除"
                            }
                            variant="ghost"
                          >
                            <TrashIcon />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(creating || editing) && (
        <RoleEditorDialog
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
            load();
          }}
          role={editing}
        />
      )}
    </div>
  );
}
