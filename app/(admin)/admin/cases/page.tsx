"use client";

import { ExternalLinkIcon, PencilIcon, TrashIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CaseEditorDialog } from "@/components/admin/case-editor-dialog";
import { TableEmpty, TableLoading } from "@/components/admin/table-states";
import { Button } from "@/components/ui/button";
import { type AdminCase, adminApi } from "@/lib/admin/client";

export default function AdminCasesPage() {
  const [cases, setCases] = useState<AdminCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [editing, setEditing] = useState<AdminCase | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { cases } = await adminApi.listCases();
      setCases(cases);
    } catch (e) {
      toast.error(`加载案例失败: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (item: AdminCase) => {
    // biome-ignore lint/suspicious/noAlert: admin confirm dialog
    if (!confirm(`确认删除案例「${item.title}」？`)) {
      return;
    }
    setDeletingId(item.id);
    try {
      await adminApi.deleteCase(item.id);
      toast.success("已删除");
      await load();
    } catch (e) {
      toast.error(`删除失败: ${(e as Error).message}`);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {loading ? "正在读取案例…" : `共 ${cases.length} 个动态案例`}
        </p>
      </div>

      {loading ? (
        <TableLoading />
      ) : cases.length === 0 ? (
        <TableEmpty
          hint="管理员在侧边栏对话操作中选择「存入案例库」后可在此管理。"
          title="暂无动态案例"
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">标题</th>
                  <th className="px-4 py-3 font-medium">分类</th>
                  <th className="px-4 py-3 font-medium">标签</th>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((item) => (
                  <tr
                    className="border-b border-border/60 transition-colors last:border-b-0 hover:bg-muted/30"
                    key={item.id}
                  >
                    <td className="max-w-[240px] px-4 py-3 align-middle">
                      <span className="line-clamp-1 font-medium">
                        {item.title}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                        {item.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <span className="line-clamp-1 text-xs text-muted-foreground">
                        {item.tags.join(" / ") || "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <span className="font-mono text-xs text-muted-foreground">
                        #{item.id}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <div className="flex justify-end gap-1">
                        <Button
                          aria-label={`编辑 ${item.title}`}
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() => setEditing(item)}
                          size="icon-sm"
                          title="编辑"
                          variant="ghost"
                        >
                          <PencilIcon />
                        </Button>
                        <Button
                          asChild
                          size="icon-sm"
                          title="查看案例"
                          variant="ghost"
                        >
                          <Link
                            href={`/cases/${item.id}`}
                            rel="noopener noreferrer"
                            target="_blank"
                          >
                            <ExternalLinkIcon />
                          </Link>
                        </Button>
                        <Button
                          aria-label={`删除 ${item.title}`}
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          disabled={deletingId === item.id}
                          onClick={() => handleDelete(item)}
                          size="icon-sm"
                          title="删除"
                          variant="ghost"
                        >
                          <TrashIcon />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {editing && (
        <CaseEditorDialog
          caseItem={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
