import { cn } from "@/lib/utils";

/**
 * Single mini coverage bar. Renders the granted/total count with a thin
 * proportional track so admins can compare roles at a glance.
 */
function GaugeRow({
  label,
  count,
  total,
  all,
}: {
  label: string;
  count: number;
  total: number;
  all: boolean;
}) {
  const ratio = all ? 1 : total > 0 ? Math.min(1, count / total) : 0;
  const text = all ? "全部" : `${count} / ${total}`;
  const full = all || count >= total;

  return (
    <div className="flex items-center gap-2">
      <span className="w-8 shrink-0 text-[11px] text-muted-foreground">
        {label}
      </span>
      <span
        aria-hidden
        className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted"
      >
        <span
          className={cn(
            "block h-full rounded-full",
            full ? "bg-foreground" : "bg-muted-foreground/70"
          )}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </span>
      <span
        className={cn(
          "w-14 shrink-0 font-mono text-[11px]",
          full ? "text-foreground" : "text-muted-foreground"
        )}
      >
        {text}
      </span>
    </div>
  );
}

export function CapabilityGauge({
  toolsCount,
  toolsTotal,
  toolsAll,
  skillsCount,
  skillsTotal,
  skillsAll,
}: {
  toolsCount: number;
  toolsTotal: number;
  toolsAll: boolean;
  skillsCount: number;
  skillsTotal: number;
  skillsAll: boolean;
}) {
  const any = !(toolsCount === 0 && skillsCount === 0);

  return (
    <div className="flex flex-col gap-1">
      <GaugeRow
        all={toolsAll}
        count={toolsCount}
        label="工具"
        total={toolsTotal}
      />
      <GaugeRow
        all={skillsAll}
        count={skillsCount}
        label="技能"
        total={skillsTotal}
      />
      {!any && (
        <span className="text-[11px] text-muted-foreground">无授权</span>
      )}
    </div>
  );
}
