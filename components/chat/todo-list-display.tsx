"use client";

import {
  CheckCircleIcon,
  CircleIcon,
  ClockIcon,
  ListTodoIcon,
  LoaderCircleIcon,
  XCircleIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type TodoStatus = "pending" | "in_progress" | "completed" | "cancelled";

export type TodoInfo = {
  content: string;
  status: TodoStatus;
};

const statusLabels: Record<TodoStatus, string> = {
  pending: "待办",
  in_progress: "进行中",
  completed: "已完成",
  cancelled: "已取消",
};

function StatusIcon({
  status,
  isStreaming,
}: {
  status: TodoStatus;
  isStreaming?: boolean;
}) {
  if (status === "pending") {
    return <CircleIcon className="size-3.5 text-muted-foreground/50" />;
  }
  if (status === "in_progress") {
    // Spin only while the assistant is still working on this message; a
    // finished turn with a stale in-progress item must not look running.
    return isStreaming ? (
      <LoaderCircleIcon className="size-3.5 animate-spin text-primary" />
    ) : (
      <ClockIcon className="size-3.5 text-primary/70" />
    );
  }
  if (status === "completed") {
    return <CheckCircleIcon className="size-3.5 text-green-600" />;
  }
  return <XCircleIcon className="size-3.5 text-muted-foreground/40" />;
}

export function TodoListDisplay({
  todos,
  isStreaming,
}: {
  todos: TodoInfo[];
  isStreaming?: boolean;
}) {
  const isCleared = todos.length === 0;
  const completedCount = todos.filter(
    (todo) => todo.status === "completed"
  ).length;
  const inProgressCount = todos.filter(
    (todo) => todo.status === "in_progress"
  ).length;
  const allDone = !isCleared && completedCount === todos.length;

  return (
    <div className="w-full max-w-[min(100%,600px)]">
      <div className="w-full overflow-hidden rounded-lg border border-border/60 bg-muted/30">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5">
          <ListTodoIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="shrink-0 text-muted-foreground text-xs">
            待办清单
          </span>
          <span className="mx-0.5 shrink-0 text-border">|</span>
          {isCleared ? (
            <span className="min-w-0 flex-1 truncate text-foreground/80 text-xs">
              已清空
            </span>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate text-foreground/80 text-xs">
                {inProgressCount > 0
                  ? `进行中 ${inProgressCount} 项`
                  : allDone
                    ? "全部完成"
                    : `共 ${todos.length} 项`}
              </span>
              <span
                className={cn(
                  "ml-auto flex shrink-0 items-center gap-1.5 text-xs",
                  allDone ? "text-green-600/90" : "text-muted-foreground"
                )}
              >
                {completedCount}/{todos.length} 已完成
              </span>
            </>
          )}
        </div>

        {!isCleared && (
          <ul className="divide-y divide-border/40 border-t border-border/40">
            {todos.map((todo, index) => (
              <li
                className="flex items-start gap-2.5 px-3.5 py-2 text-sm"
                key={`${index}-${todo.content}`}
              >
                <span className="mt-0.5 shrink-0">
                  <StatusIcon isStreaming={isStreaming} status={todo.status} />
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 leading-snug",
                    todo.status === "completed" &&
                      "text-muted-foreground/70 line-through",
                    todo.status === "cancelled" &&
                      "text-muted-foreground/50 line-through",
                    todo.status === "pending" && "text-foreground/80",
                    todo.status === "in_progress" &&
                      "font-medium text-foreground"
                  )}
                >
                  {todo.content}
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[11px] leading-5",
                    todo.status === "in_progress"
                      ? "text-primary/90"
                      : "text-muted-foreground/50"
                  )}
                >
                  {statusLabels[todo.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
