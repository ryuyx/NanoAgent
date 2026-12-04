import { Loader2Icon } from "lucide-react";

export function TableLoading() {
  return (
    <div className="my-12 flex flex-col items-center gap-2 text-muted-foreground">
      <Loader2Icon className="size-5 animate-spin" />
      <span className="text-sm">加载中…</span>
    </div>
  );
}

export function TableEmpty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="my-10 flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border px-6 py-12 text-center">
      <span className="text-sm font-medium">{title}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
