"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminApi, type Catalog, type RoleRow } from "@/lib/admin/client";

// Sentinel meaning "all items". Kept local (not imported from
// lib/ai/entitlements, which is server-only) so this client component stays
// safe to bundle for the browser.
const ALLOW_ALL = "*";

type Props = {
  role: RoleRow | null;
  onClose: () => void;
  onSaved: () => void;
};

const MAX_MESSAGES_SENTINEL = Number.MAX_SAFE_INTEGER;

export function RoleEditorDialog({ role, onClose, onSaved }: Props) {
  const isEdit = role !== null;
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [roleCode, setRoleCode] = useState(role?.roleCode ?? "");
  const [label, setLabel] = useState(role?.label ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [toolsAll, setToolsAll] = useState(
    role?.allowedTools.includes(ALLOW_ALL) ?? false
  );
  const [selectedTools, setSelectedTools] = useState<string[]>(
    role ? role.allowedTools.filter((t) => t !== ALLOW_ALL) : []
  );
  const [skillsAll, setSkillsAll] = useState(
    role?.allowedSkills.includes(ALLOW_ALL) ?? false
  );
  const [selectedSkills, setSelectedSkills] = useState<string[]>(
    role ? role.allowedSkills.filter((s) => s !== ALLOW_ALL) : []
  );
  const [maxMessages, setMaxMessages] = useState(
    role?.maxMessagesPerHour ?? MAX_MESSAGES_SENTINEL
  );
  const [unlimitedMessages, setUnlimitedMessages] = useState(
    (role?.maxMessagesPerHour ?? MAX_MESSAGES_SENTINEL) >= MAX_MESSAGES_SENTINEL
  );
  const [isAdmin, setIsAdmin] = useState(role?.isAdmin ?? false);
  const [type, setType] = useState<"custom" | "osw_ie">(
    role?.type === "osw_ie" ? "osw_ie" : "custom"
  );
  const isBuiltin = role?.type === "builtin";
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminApi
      .getCatalog()
      .then(setCatalog)
      .catch((e) => toast.error(`加载目录失败: ${(e as Error).message}`));
  }, []);

  const toggleTool = (name: string) => {
    setSelectedTools((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
  };

  const toggleSkill = (name: string) => {
    setSelectedSkills((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  };

  const handleSave = async () => {
    if (!isEdit && !roleCode.trim()) {
      toast.error("角色码必填");
      return;
    }
    if (!label.trim()) {
      toast.error("名称必填");
      return;
    }

    const allowedTools = toolsAll ? [ALLOW_ALL] : selectedTools;
    const allowedSkills = skillsAll ? [ALLOW_ALL] : selectedSkills;
    const maxMessagesPerHour = unlimitedMessages
      ? MAX_MESSAGES_SENTINEL
      : Math.max(0, Math.floor(maxMessages));

    setSaving(true);
    try {
      if (isEdit && role) {
        await adminApi.updateRole(role.id, {
          label,
          description: description || null,
          allowedTools,
          allowedSkills,
          maxMessagesPerHour,
          // 内置角色的 isAdmin 不可修改（UI 已禁用输入），因此不发送该字段，
          // 避免触发服务端 "Builtin role isAdmin cannot be changed" 校验。
          ...(isBuiltin ? {} : { isAdmin }),
        });
      } else {
        await adminApi.createRole({
          roleCode,
          label,
          description: description || undefined,
          allowedTools,
          allowedSkills,
          maxMessagesPerHour,
          isAdmin,
          type,
        });
      }
      toast.success(isEdit ? "已更新" : "已创建");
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
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-float)]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        role="dialog"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-semibold text-lg">
            {isEdit ? "编辑角色" : "新建角色"}
          </h3>
          <Button
            aria-label="关闭"
            onClick={onClose}
            size="icon-sm"
            variant="ghost"
          >
            <XIcon />
          </Button>
        </div>

        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground">角色码</span>
              <input
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring disabled:opacity-60"
                disabled={isEdit}
                onChange={(e) => setRoleCode(e.target.value)}
                placeholder="如 engineer"
                value={roleCode}
              />
              <span className="text-xs text-muted-foreground">
                唯一标识，与 IAM 同步的角色码匹配，创建后不可修改
              </span>
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground">名称</span>
              <input
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
                onChange={(e) => setLabel(e.target.value)}
                placeholder="如 工程师"
                value={label}
              />
            </label>
          </div>

          {!isEdit && (
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground">类型</span>
              <select
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
                onChange={(e) =>
                  setType(e.target.value === "osw_ie" ? "osw_ie" : "custom")
                }
                value={type}
              >
                <option value="custom">自定义 (custom)</option>
                <option value="osw_ie">IAM 同步 (osw_ie)</option>
              </select>
              <span className="text-xs text-muted-foreground">
                builtin 内置角色不可新建；osw_ie 角色通常由 SSO 登录自动创建
              </span>
            </label>
          )}

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">说明</span>
            <textarea
              className="min-h-16 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
              onChange={(e) => setDescription(e.target.value)}
              value={description}
            />
          </label>

          <section className="rounded-xl border border-border p-4">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="font-medium text-sm">工具权限</h4>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  checked={toolsAll}
                  onChange={(e) => setToolsAll(e.target.checked)}
                  type="checkbox"
                />
                全部工具（*）
              </label>
            </div>
            {toolsAll ? (
              <p className="text-xs text-muted-foreground">
                该角色可使用全部工具（含内置工具）。
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(catalog?.tools ?? []).map((t) => (
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm transition-colors ${
                      selectedTools.includes(t.name)
                        ? "border-foreground/25 bg-muted/30"
                        : "border-border/60 hover:bg-muted/40"
                    }`}
                    key={t.name}
                  >
                    <input
                      checked={selectedTools.includes(t.name)}
                      className="mt-0.5 size-4 accent-foreground"
                      onChange={() => toggleTool(t.name)}
                      type="checkbox"
                    />
                    <div>
                      <div className="font-medium">{t.label}</div>
                      <div className="text-xs text-muted-foreground">
                        {t.description}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            )}
            {!toolsAll && (catalog?.builtinTools.length ?? 0) > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                内置工具（{catalog?.builtinTools.map((t) => t.label).join("、")}
                ）始终启用，无需配置。
              </p>
            )}
          </section>

          <section className="rounded-xl border border-border p-4">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="font-medium text-sm">技能权限</h4>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  checked={skillsAll}
                  onChange={(e) => setSkillsAll(e.target.checked)}
                  type="checkbox"
                />
                全部技能（*）
              </label>
            </div>
            {skillsAll ? (
              <p className="text-xs text-muted-foreground">
                该角色可加载全部技能包。
              </p>
            ) : (catalog?.skills.length ?? 0) === 0 ? (
              <p className="text-xs text-muted-foreground">暂无可用技能</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {catalog?.skills.map((s) => (
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm transition-colors ${
                      selectedSkills.includes(s.name)
                        ? "border-foreground/25 bg-muted/30"
                        : "border-border/60 hover:bg-muted/40"
                    }`}
                    key={s.name}
                  >
                    <input
                      checked={selectedSkills.includes(s.name)}
                      className="mt-0.5 size-4 accent-foreground"
                      onChange={() => toggleSkill(s.name)}
                      type="checkbox"
                    />
                    <div>
                      <div className="font-medium">{s.label}</div>
                      <div className="text-xs text-muted-foreground">
                        {s.description}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border p-4">
            <h4 className="mb-3 font-medium text-sm">速率限制</h4>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                checked={unlimitedMessages}
                onChange={(e) => setUnlimitedMessages(e.target.checked)}
                type="checkbox"
              />
              不限制每小时消息数
            </label>
            {!unlimitedMessages && (
              <label className="mt-2 flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  每小时最大消息数
                </span>
                <input
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring"
                  min={0}
                  onChange={(e) => setMaxMessages(Number(e.target.value))}
                  type="number"
                  value={maxMessages}
                />
              </label>
            )}
          </section>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border p-4 text-sm">
            <input
              checked={isAdmin}
              disabled={isBuiltin}
              onChange={(e) => setIsAdmin(e.target.checked)}
              type="checkbox"
            />
            <span>
              <span className="font-medium">平台管理员</span>
              <span className="ml-1 text-xs text-muted-foreground">
                勾选后持有此角色的用户可访问管理后台
                {isBuiltin && "（内置角色不可修改）"}
              </span>
            </span>
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button disabled={saving} onClick={onClose} variant="outline">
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
