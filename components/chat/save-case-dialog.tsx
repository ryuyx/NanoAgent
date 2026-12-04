"use client";

import { BookOpenIcon, CheckIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TagInput } from "@/components/ui/tag-input";
import { Textarea } from "@/components/ui/textarea";
import { PRESET_CATEGORIES } from "@/lib/cases/form-config";
import { cn } from "@/lib/utils";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function SaveCaseDialog({
  chatId,
  initialTitle,
  onClose,
  onSaved,
}: {
  chatId: string;
  initialTitle: string;
  onClose: () => void;
  onSaved: (id: number) => void;
}) {
  const [title, setTitle] = useState(initialTitle || "未命名案例");
  const [category, setCategory] = useState("数据分析");
  const [tags, setTags] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!title.trim()) {
      toast.error("请填写标题");
      return;
    }
    if (!category.trim()) {
      toast.error("请填写分类");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${BASE}/api/admin/cases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId,
          title,
          description: description.trim() || undefined,
          category,
          tags,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(data.message || `请求失败 (${res.status})`);
      }
      const data = (await res.json()) as { case?: { id: number } };
      toast.success("已存入案例库");
      onSaved(data.case?.id ?? 0);
    } catch (e) {
      toast.error(`保存失败: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const host = useMemo(
    () => (typeof document !== "undefined" ? document.body : null),
    []
  );

  if (!host) {
    return null;
  }

  return createPortal(
    // biome-ignore lint/a11y/useSemanticElements: modal overlay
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
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-float)]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        role="dialog"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50 text-base"
            >
              <BookOpenIcon className="size-5 text-foreground/70" />
            </span>
            <div>
              <h3 className="font-semibold text-lg">存入案例库</h3>
              <p className="text-xs text-muted-foreground">
                将当前对话保存为公开案例，供案例库浏览。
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

        <div className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="save-case-title">标题 *</Label>
            <Input
              id="save-case-title"
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：销售数据月度趋势分析"
              value={title}
            />
          </div>

          <div className="grid gap-1.5">
            <Label>分类 *</Label>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_CATEGORIES.map((cat) => (
                <button
                  className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                    category === cat
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                  key={cat}
                  onClick={() => setCategory(cat)}
                  type="button"
                >
                  {cat}
                </button>
              ))}
            </div>
            <Input
              className="mt-1"
              onChange={(e) => setCategory(e.target.value)}
              placeholder="或输入自定义分类"
              value={category}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="save-case-tags">标签</Label>
            <TagInput
              id="save-case-tags"
              onChange={setTags}
              placeholder="输入后回车添加标签"
              value={tags}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="save-case-desc">描述</Label>
            <Textarea
              className={cn("min-h-20 resize-none")}
              id="save-case-desc"
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简要描述该案例解决的问题与亮点…"
              value={description}
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button
            disabled={saving}
            onClick={onClose}
            size="default"
            variant="outline"
          >
            取消
          </Button>
          <Button disabled={saving} onClick={submit}>
            <CheckIcon />
            {saving ? "保存中…" : "保存"}
          </Button>
        </div>
      </div>
    </div>,
    host
  );
}
