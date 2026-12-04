import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { Case } from "@/lib/cases/types";
import { cn } from "@/lib/utils";

export function CaseCard({ caseItem }: { caseItem: Case }) {
  return (
    <Link
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-card p-5",
        "transition-all duration-200",
        "hover:border-ring/50 hover:shadow-md"
      )}
      href={`/cases/${caseItem.code}`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold text-base leading-snug">
          {caseItem.title}
        </h3>
        <Badge className="shrink-0" variant="secondary">
          {caseItem.category}
        </Badge>
      </div>
      <p className="line-clamp-2 text-muted-foreground text-sm leading-relaxed">
        {caseItem.description}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {caseItem.tags.map((tag) => (
          <Badge key={tag} variant="outline">
            {tag}
          </Badge>
        ))}
      </div>
    </Link>
  );
}
