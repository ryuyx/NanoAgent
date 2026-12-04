import { tool } from "ai";
import { z } from "zod";
import { defineTool } from "./tool-definitions";

export const todoStatusSchema = z.enum([
  "pending",
  "in_progress",
  "completed",
  "cancelled",
]);

export const todoInfoSchema = z.object({
  content: z.string().describe("Brief description of the task"),
  status: todoStatusSchema.describe(
    "Current status of the task: pending, in_progress, completed, cancelled"
  ),
});

export type TodoInfo = z.infer<typeof todoInfoSchema>;
export type TodoStatus = z.infer<typeof todoStatusSchema>;

export const todoParameters = z.object({
  todos: z.array(todoInfoSchema).describe("The updated todo list"),
});

/**
 * Compact one-line summary of a todo list, mirroring opencode's
 * `summarize` output so the model gets cheap confirmation feedback.
 */
export function summarizeTodos(todos: readonly TodoInfo[]): string {
  if (todos.length === 0) {
    return "Todos cleared";
  }

  const count = (status: TodoStatus) =>
    todos.filter((todo) => todo.status === status).length;

  const counts = [
    `${count("completed")}/${todos.length} completed`,
    ...(["in_progress", "pending", "cancelled"] as const).flatMap((status) =>
      count(status) ? [`${count(status)} ${status.replace("_", " ")}`] : []
    ),
  ].join(", ");

  const active = todos
    .filter((todo) => todo.status === "in_progress")
    .map((todo) => JSON.stringify(todo.content));

  return `Todos updated: ${counts}${
    active.length > 0 ? `. In progress: ${active.join(", ")}` : ""
  }`;
}

export const todo = defineTool(
  "todo",
  `**Using todo:**
- Create and update a todo list for the current session. The user sees it as your working plan.
- Use it proactively when a task has 3 or more distinct steps, or when the user gives several tasks or asks for a todo list. Skip it for a single simple task or a purely conversational request. When in doubt, use it.
- Send the full list on every call; it replaces the previous one.
- Mark items \`in_progress\` when you start them and \`completed\` as soon as they're actually done.
- Mark items \`cancelled\` when they are no longer needed (do not just delete them silently).
- Only call it when the list changes.`,
  () =>
    tool({
      description:
        "Create and update a todo list for the current session. The user sees it as your working plan. " +
        "Use it proactively when a task has 3 or more distinct steps, or when the user gives several tasks or asks for a todo list. " +
        "Skip it for a single simple task or a purely conversational request. When in doubt, use it. " +
        "Send the full list on every call; it replaces the previous one.",
      inputSchema: todoParameters,
      execute: ({ todos }) => ({
        todos,
        summary: summarizeTodos(todos),
      }),
    })
);
