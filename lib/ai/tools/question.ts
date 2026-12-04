import { tool } from "ai";
import { z } from "zod";
import { defineTool } from "./tool-definitions";

const questionOptionSchema = z.object({
  label: z.string().describe("A short label for this option"),
  description: z
    .string()
    .describe("A brief description explaining what this option means"),
});

const questionPromptSchema = z.object({
  question: z.string().describe("The question to ask the user"),
  options: z
    .array(questionOptionSchema)
    .min(2)
    .describe("Available options the user can choose from"),
  multiple: z
    .boolean()
    .optional()
    .describe("Whether the user can select multiple options (default false)"),
});

export const questionParameters = z.object({
  header: z
    .string()
    .describe(
      "A short title summarizing the decision point (e.g. 'Choose approach', 'Select data source')"
    ),
  questions: z
    .array(questionPromptSchema)
    .min(1)
    .max(3)
    .describe(
      "One or more questions to ask. For single-question decisions, use one entry. The user will answer all questions in one panel."
    ),
});

export type QuestionParameters = z.infer<typeof questionParameters>;
export type QuestionPrompt = z.infer<typeof questionPromptSchema>;
export type QuestionOption = z.infer<typeof questionOptionSchema>;

export const question = defineTool(
  "question",
  `**Using question:**
- Use this tool when you need the user to make a decision between multiple viable paths before proceeding. This is a Human-In-The-Loop branching point.
- ONLY use when you genuinely have multiple valid approaches and cannot reasonably decide without user input, or when a key piece of information is missing and you cannot proceed usefully without it.
- Do NOT use for trivial confirmations.
- Prefer the question tool (or a plain clarifying question) when missing information blocks the task.

**When to use question:**
1. **Ambiguous approach choice**: e.g. "Should I use Python or Shell for this task?", "Should I generate a PPT or a written report?"
2. **Trade-off decisions**: e.g. "Which factor matters more: speed or accuracy?"
3. **Multiple valid interpretations**: e.g. the user's request could mean A, B, or C and you need to pick one path

**When NOT to use:**
- Asking for information you could easily infer or decide yourself (e.g. "What color should the chart be?")
- Simple yes/no confirmations (just proceed)
- Asking again about something the user already provided

**Input format:**
- header: a short title for the decision point (3-8 words)
- questions: an array of 1-3 questions with options
  - Each question has a prompt, 2-5 options (each with label + description), and optional multiple flag

**After receiving the answer:**
- The user's selected answers will be provided. Continue with the chosen approach without re-asking.`,
  () =>
    tool({
      description:
        "Ask the user to make a decision when multiple viable paths exist. Use this for ambiguous approach choices, trade-off decisions, or when the user's request has multiple valid interpretations. Do NOT use for trivial confirmations or missing info you can infer.",
      inputSchema: questionParameters,
      needsApproval: true,
      execute: ({ header, questions }) => {
        const formatted = questions
          .map((q) => `"${q.question}" → Unanswered`)
          .join("\n");

        return {
          header,
          output: `Decision point: "${header}"\n\n${formatted}\n\nThe user's answers to these questions are available in the conversation context above. Use them to determine the path forward.`,
          questions,
        };
      },
    })
);
