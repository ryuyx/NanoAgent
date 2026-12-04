"use client";

import { XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TagInput } from "@/components/ui/tag-input";
import { Textarea } from "@/components/ui/textarea";
import { type AdminCase, adminApi } from "@/lib/admin/client";
import { PRESET_CATEGORIES } from "@/lib/cases/form-config";
import { cn } from "@/lib/utils";

type Props = {
  caseItem: AdminCase;
  onClose: () => void;
  onSaved: () => void;
};

export function CaseEditorDialog({ caseItem, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(caseItem.title);
  const [description, setDescription] = useState(caseItem.description ?? "");
  const [category, setCategory] = useState(caseItem.category);
  const [tags, setTags] = useState<string[]>(caseItem.tags);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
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
      await adminApi.updateCase(caseItem.id, {
        title: title.trim(),
        description: description.trim() || null,
        category: category.trim(),
        tags,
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
          <div>
            <h3 className="font-semibold text-lg">编辑案例</h3>
            <p className="text-xs text-muted-foreground">
              修改案例的标题、分类、标签与描述。
            </p>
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
            <Label htmlFor="edit-case-title">标题 *</Label>
            <Input
              id="edit-case-title"
              onChange={(e) => setTitle(e.target.value)}
              placeholder="案例标题"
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
            <Label htmlFor="edit-case-tags">标签</Label>
            <TagInput
              id="edit-case-tags"
              onChange={setTags}
              placeholder="输入后回车添加标签"
              value={tags}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="edit-case-desc">描述</Label>
            <Textarea
              className={cn("min-h-20 resize-none")}
              id="edit-case-desc"
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简要描述该案例解决的问题与亮点…"
              value={description}
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button disabled={saving} onClick={onClose} variant="outline">
            取消
          </Button>
          <Button disabled={saving} onClick={handleSave}>
            {saving ? "保存中…" : "保存"}
          </Button>
        </div>
      </div>
    </div>
  );
}
