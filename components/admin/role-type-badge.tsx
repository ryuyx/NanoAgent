import { Badge } from "@/components/ui/badge";
import type { RoleType } from "@/lib/admin/client";

const TYPE_META: Record<
  RoleType,
  { label: string; variant: "outline" | "secondary" }
> = {
  builtin: { label: "内置", variant: "outline" },
  osw_ie: { label: "IAM", variant: "secondary" },
  custom: { label: "自定义", variant: "secondary" },
};

export function RoleTypeBadge({ type }: { type: RoleType }) {
  const meta = TYPE_META[type] ?? { label: type, variant: "secondary" };
  return (
    <Badge className="gap-1" variant={meta.variant}>
      {meta.label}
    </Badge>
  );
}
