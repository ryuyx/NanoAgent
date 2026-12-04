"use client";

import { XIcon } from "lucide-react";
import { useState } from "react";
import { MAX_TAGS } from "@/lib/cases/form-config";
import { cn } from "@/lib/utils";

export function TagInput({
  value,
  onChange,
  placeholder = "输入后回车添加",
  max = MAX_TAGS,
  id,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  max?: number;
  id?: string;
}) {
  const [draft, setDraft] = useState("");

  const commit = () => {
    const tag = draft.trim().replace(/^,|,$/g, "").trim();
    if (!tag) {
      setDraft("");
      return;
    }
    if (value.includes(tag)) {
      setDraft("");
      return;
    }
    if (value.length >= max) {
      setDraft("");
      return;
    }
    onChange([...value, tag]);
    setDraft("");
  };

  const removeTag = (tag: string) => {
    onChange(value.filter((t) => t !== tag));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commit();
    } else if (e.key === "Backspace" && !draft && value.length > 0) {
      removeTag(value[value.length - 1]);
    }
  };

  return (
    <div
      className={cn(
        "flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none transition-colors",
        "focus-within:border-ring"
      )}
    >
      {value.map((tag) => (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium"
          key={tag}
        >
          {tag}
          <button
            aria-label={`移除标签 ${tag}`}
            className="text-muted-foreground transition-colors hover:text-foreground"
            onClick={() => removeTag(tag)}
            type="button"
          >
            <XIcon className="size-3" />
          </button>
        </span>
      ))}
      <input
        className={cn(
          "min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground",
          value.length >= max && "hidden"
        )}
        id={id}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={commit}
        placeholder={value.length === 0 ? placeholder : ""}
        value={draft}
      />
      {value.length >= max && (
        <span className="px-2 text-xs text-muted-foreground">
          最多 {max} 个
        </span>
      )}
    </div>
  );
}