"use client";

import { HelpCircleIcon } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CUSTOM_INDEX = -1;

export type QuestionPromptData = {
  question: string;
  options: { label: string; description: string }[];
  multiple?: boolean;
};

export type QuestionToolApprovalProps = {
  header: string;
  questions: QuestionPromptData[];
  onApprove: (answers: string[][]) => void;
  onDeny: () => void;
  disabled?: boolean;
};

export function QuestionToolApproval({
  header,
  questions,
  onApprove,
  onDeny,
  disabled,
}: QuestionToolApprovalProps) {
  const [selectedByQuestion, setSelectedByQuestion] = useState<Set<number>[]>(
    () => questions.map(() => new Set<number>())
  );

  const [customAnswers, setCustomAnswers] = useState<string[]>(() =>
    questions.map(() => "")
  );

  const [submitted, setSubmitted] = useState(false);

  const customInputRefs = useRef<(HTMLInputElement | null)[]>(
    questions.map(() => null)
  );

  const isCustomSelected = (qi: number) =>
    selectedByQuestion[qi].has(CUSTOM_INDEX);

  const toggleOption = useCallback(
    (questionIndex: number, optionIndex: number, multiple?: boolean) => {
      setSelectedByQuestion((prev) => {
        const next = prev.map((s) => new Set(s));
        const selected = next[questionIndex];
        if (optionIndex === CUSTOM_INDEX) {
          if (multiple) {
            if (selected.has(CUSTOM_INDEX)) {
              selected.delete(CUSTOM_INDEX);
            } else {
              selected.add(CUSTOM_INDEX);
            }
          } else {
            selected.clear();
            selected.add(CUSTOM_INDEX);
          }
          // Focus the input when custom is selected
          setTimeout(() => {
            customInputRefs.current[questionIndex]?.focus();
          }, 0);
          return next;
        }
        // Selecting a preset option: remove custom selection
        selected.delete(CUSTOM_INDEX);
        if (multiple) {
          if (selected.has(optionIndex)) {
            selected.delete(optionIndex);
          } else {
            selected.add(optionIndex);
          }
        } else {
          selected.clear();
          selected.add(optionIndex);
        }
        return next;
      });
      setCustomAnswers((prev) => {
        const next = [...prev];
        next[questionIndex] = "";
        return next;
      });
    },
    []
  );

  const allAnswered = useMemo(() => {
    for (let qi = 0; qi < questions.length; qi++) {
      if (selectedByQuestion[qi].size > 0) {
        // Custom selected must have non-empty text
        if (
          selectedByQuestion[qi].has(CUSTOM_INDEX) &&
          customAnswers[qi].trim().length === 0
        ) {
          return false;
        }
        continue;
      }
      return false;
    }
    return true;
  }, [selectedByQuestion, customAnswers, questions]);

  const handleApprove = useCallback(() => {
    if (!allAnswered || submitted) {
      return;
    }
    setSubmitted(true);
    const answers = questions.map((q, qi) => {
      const selected = selectedByQuestion[qi];
      if (selected.has(CUSTOM_INDEX)) {
        return [customAnswers[qi].trim()];
      }
      const indices = [...selected].filter((i) => i !== CUSTOM_INDEX).sort();
      return indices.map((i) => q.options[i].label);
    });
    onApprove(answers);
  }, [
    allAnswered,
    questions,
    selectedByQuestion,
    customAnswers,
    onApprove,
    submitted,
  ]);

  return (
    <div className="rounded-xl border border-border/60 bg-card/50 p-4">
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-foreground/80">
          <HelpCircleIcon className="size-4 opacity-70" />
          <span className="font-semibold text-sm">{header}</span>
        </div>

        {questions.map((q, qi) => (
          <div className="space-y-2.5" key={`q-${q.question}-${qi}`}>
            {questions.length > 1 && (
              <p className="font-medium text-sm text-foreground/80">
                {q.question}
              </p>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {q.options.map((opt, oi) => {
                const isSelected = selectedByQuestion[qi].has(oi);
                return (
                  <button
                    className={cn(
                      "flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors",
                      isSelected
                        ? "border-primary/60 bg-primary/10 text-foreground"
                        : "border-border/40 bg-background hover:bg-muted/50"
                    )}
                    disabled={disabled || submitted}
                    key={`opt-${opt.label}`}
                    onClick={() => toggleOption(qi, oi, q.multiple)}
                    type="button"
                  >
                    <div
                      className={cn(
                        "mt-0.5 flex size-4 shrink-0 items-center justify-center border-2",
                        q.multiple ? "rounded" : "rounded-full",
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-muted-foreground/30"
                      )}
                    >
                      {isSelected && (
                        <svg
                          className="size-2.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2.5}
                          viewBox="0 0 24 24"
                        >
                          <path
                            d="M5 13l4 4L19 7"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-xs leading-tight">
                        {opt.label}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground/70">
                        {opt.description}
                      </div>
                    </div>
                  </button>
                );
              })}

              {/* Custom answer as a radio option */}
              <button
                className={cn(
                  "flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors",
                  isCustomSelected(qi)
                    ? "border-primary/60 bg-primary/10 text-foreground"
                    : "border-border/40 bg-background hover:bg-muted/50"
                )}
                disabled={disabled || submitted}
                onClick={() => toggleOption(qi, CUSTOM_INDEX, q.multiple)}
                type="button"
              >
                <div
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center border-2",
                    q.multiple ? "rounded" : "rounded-full",
                    isCustomSelected(qi)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground/30"
                  )}
                >
                  {isCustomSelected(qi) && (
                    <svg
                      className="size-2.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      viewBox="0 0 24 24"
                    >
                      <path
                        d="M5 13l4 4L19 7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  {isCustomSelected(qi) ? (
                    <input
                      className="w-full bg-transparent py-0.5 font-medium text-xs leading-tight text-foreground placeholder:text-muted-foreground/50 focus:outline-none"
                      disabled={disabled || submitted}
                      onChange={(e) => {
                        const value = e.target.value;
                        setCustomAnswers((prev) => {
                          const next = [...prev];
                          next[qi] = value;
                          return next;
                        });
                      }}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="Type your own answer..."
                      ref={(el) => {
                        customInputRefs.current[qi] = el;
                      }}
                      type="text"
                      value={customAnswers[qi]}
                    />
                  ) : (
                    <>
                      <div className="font-medium text-xs leading-tight text-muted-foreground/60">
                        Custom answer
                      </div>
                      <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground/40">
                        Type your own answer
                      </div>
                    </>
                  )}
                </div>
              </button>
            </div>
          </div>
        ))}

        <div className="flex items-center justify-end gap-2">
          <Button
            disabled={disabled || submitted}
            onClick={onDeny}
            size="sm"
            variant="outline"
          >
            Skip
          </Button>
          <Button
            disabled={disabled || submitted || !allAnswered}
            onClick={handleApprove}
            size="sm"
          >
            Confirm
          </Button>
        </div>
      </div>
    </div>
  );
}
