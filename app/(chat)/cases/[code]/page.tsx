import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaseDetailShell } from "@/components/case/case-detail-shell";
import { CaseMessageList } from "@/components/case/case-message-list";
import { Badge } from "@/components/ui/badge";
import { getCase } from "@/lib/cases/library";

interface CaseDetailPageProps {
  params: Promise<{ code: string }>;
}

export default async function CaseDetailPage({ params }: CaseDetailPageProps) {
  const { code } = await params;
  const caseItem = await getCase(code);

  if (!caseItem) {
    notFound();
  }

  return (
    <CaseDetailShell workspaceId={caseItem.workspaceId}>
      <div className="mx-auto flex max-w-4xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <Link
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          href="/cases"
        >
          <ArrowLeftIcon className="size-4" />
          返回案例库
        </Link>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{caseItem.category}</Badge>
            {caseItem.tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </div>
          <h1 className="mt-3 font-bold text-2xl tracking-tight">
            {caseItem.title}
          </h1>
          <p className="mt-2 text-muted-foreground leading-relaxed">
            {caseItem.description}
          </p>
        </div>

        <CaseMessageList
          caseCode={caseItem.code}
          chatId={caseItem.chatId}
          messages={caseItem.messages}
          ragInfo={caseItem.ragInfo}
          workspaceId={caseItem.workspaceId}
        />
      </div>
    </CaseDetailShell>
  );
}
