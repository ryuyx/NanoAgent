"use client";

import { CheckIcon, LockKeyholeIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { RoleTypeBadge } from "@/components/admin/role-type-badge";
import { Button } from "@/components/ui/button";
import { type AdminUser, adminApi, type RoleRow } from "@/lib/admin/client";

export function UserEditorDialog({
  user,
  roles,
  onClose,
  onSaved,
}: {
  user: AdminUser;
  roles: RoleRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState<string[]>(user.roleCodes);
  const [locked, setLocked] = useState(user.rolesLocked);
  const [saving, setSaving] = useState(false);

  const toggle = (code: string) => {
    setSelected((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await adminApi.updateUser(user.id, {
        roleCodes: selected,
        rolesLocked: locked,
      });
      toast.success("已更新");
      onSaved();
    } catch (e) {
      toast.error(`保存失败: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: modal overlay
    // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay click-to-close
    // biome-ignore lint/a11y/useKeyWithClickEvents: handled below
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onClose();
        }
      }}
      role="button"
      tabIndex={-1}
    >
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: stop propagation */}
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-float)]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        role="dialog"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50 text-base font-semibold"
            >
              {user.name?.trim().charAt(0).toUpperCase() ?? "?"}
            </span>
            <div>
              <h3 className="font-semibold text-lg">
                {user.name ?? "未命名用户"}
              </h3>
              <p className="font-mono text-xs text-muted-foreground">
                {user.email}
                {user.workNumber ? ` · ${user.workNumber}` : ""}
              </p>
            </div>
          </div>
          <Button
            aria-label="关闭"
            onClick={onClose}
            size="icon-sm"
            variant="ghost"
          >
            <XIcon />
          </Button>
        </div>

        <section className="mb-5">
          <h4 className="mb-2 font-medium text-sm">分配角色</h4>
          {roles.length === 0 ? (
            <p className="text-xs text-muted-foreground">暂无角色</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {roles.map((r) => (
                <label
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-sm transition-colors ${
                    selected.includes(r.roleCode)
                      ? "border-foreground/25 bg-muted/30"
                      : "border-border hover:bg-muted/30"
                  }`}
                  key={r.id}
                >
                  <input
                    checked={selected.includes(r.roleCode)}
                    className="size-4 accent-foreground"
                    onChange={() => toggle(r.roleCode)}
                    type="checkbox"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-medium">
                      {r.label}
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {r.roleCode}
                      </span>
                      <RoleTypeBadge type={r.type} />
                    </div>
                    {r.description && (
                      <div className="line-clamp-1 text-xs text-muted-foreground">
                        {r.description}
                      </div>
                    )}
                  </div>
                </label>
              ))}
            </div>
          )}
        </section>

        <label
          className="mb-6 flex cursor-pointer items-start gap-2.5 rounded-xl border border-border p-3.5 text-sm transition-colors hover:bg-muted/30"
          htmlFor="roles-locked"
        >
          <input
            checked={locked}
            className="mt-0.5 size-4 accent-foreground"
            id="roles-locked"
            onChange={(e) => setLocked(e.target.checked)}
            type="checkbox"
          />
          <div>
            <div className="flex items-center gap-1.5 font-medium">
              <LockKeyholeIcon className="size-4 text-muted-foreground" />
              锁定本地角色
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              开启后，该用户 SSO 登录时不会用 IAM 下发的角色覆写此处配置。适用于
              IAM 角色码与本地角色定义不匹配、需手动固定角色的场景。
            </div>
          </div>
        </label>

        <div className="flex justify-end gap-2">
          <Button
            disabled={saving}
            onClick={onClose}
            size="default"
            variant="outline"
          >
            取消
          </Button>
          <Button disabled={saving} onClick={handleSave}>
            <CheckIcon />
            {saving ? "保存中…" : "保存"}
          </Button>
        </div>
      </div>
    </div>
  );
}
