"use client";

import type { UIMessage } from "ai";
import type { ComponentProps, HTMLAttributes, ReactElement, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  ButtonGroup,
  ButtonGroupText,
} from "@/components/ui/button-group";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { safeCode } from "@/lib/streamdown-code";
import { cn } from "@/lib/utils";
import type { ExtraProps, UrlTransform } from "streamdown";
import { cjk } from "@streamdown/cjk";
import { math } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Streamdown } from "streamdown";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: UIMessage["role"];
};

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn(
      "group flex w-full max-w-[95%] flex-col gap-2",
      from === "user" ? "is-user ml-auto justify-end" : "is-assistant",
      className
    )}
    {...props}
  />
);

export type MessageContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageContent = ({
  children,
  className,
  ...props
}: MessageContentProps) => (
  <div
    className={cn(
      "flex min-w-0 max-w-full flex-col gap-2 overflow-hidden text-sm text-foreground",
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export type MessageActionsProps = ComponentProps<"div">;

export const MessageActions = ({
  className,
  children,
  ...props
}: MessageActionsProps) => (
  <div className={cn("flex items-center gap-1", className)} {...props}>
    {children}
  </div>
);

export type MessageActionProps = ComponentProps<typeof Button> & {
  tooltip?: string;
  label?: string;
};

export const MessageAction = ({
  tooltip,
  children,
  label,
  variant = "ghost",
  size = "icon-sm",
  ...props
}: MessageActionProps) => {
  const button = (
    <Button size={size} type="button" variant={variant} {...props}>
      {children}
      <span className="sr-only">{label || tooltip}</span>
    </Button>
  );

  if (tooltip) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent>
            <p>{tooltip}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
};

interface MessageBranchContextType {
  currentBranch: number;
  totalBranches: number;
  goToPrevious: () => void;
  goToNext: () => void;
  branches: ReactElement[];
  setBranches: (branches: ReactElement[]) => void;
}

const MessageBranchContext = createContext<MessageBranchContextType | null>(
  null
);

const useMessageBranch = () => {
  const context = useContext(MessageBranchContext);

  if (!context) {
    throw new Error(
      "MessageBranch components must be used within MessageBranch"
    );
  }

  return context;
};

export type MessageBranchProps = HTMLAttributes<HTMLDivElement> & {
  defaultBranch?: number;
  onBranchChange?: (branchIndex: number) => void;
};

export const MessageBranch = ({
  defaultBranch = 0,
  onBranchChange,
  className,
  ...props
}: MessageBranchProps) => {
  const [currentBranch, setCurrentBranch] = useState(defaultBranch);
  const [branches, setBranches] = useState<ReactElement[]>([]);

  const handleBranchChange = useCallback(
    (newBranch: number) => {
      setCurrentBranch(newBranch);
      onBranchChange?.(newBranch);
    },
    [onBranchChange]
  );

  const goToPrevious = useCallback(() => {
    const newBranch =
      currentBranch > 0 ? currentBranch - 1 : branches.length - 1;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const goToNext = useCallback(() => {
    const newBranch =
      currentBranch < branches.length - 1 ? currentBranch + 1 : 0;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const contextValue = useMemo<MessageBranchContextType>(
    () => ({
      branches,
      currentBranch,
      goToNext,
      goToPrevious,
      setBranches,
      totalBranches: branches.length,
    }),
    [branches, currentBranch, goToNext, goToPrevious]
  );

  return (
    <MessageBranchContext.Provider value={contextValue}>
      <div
        className={cn("grid w-full gap-2 [&>div]:pb-0", className)}
        {...props}
      />
    </MessageBranchContext.Provider>
  );
};

export type MessageBranchContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageBranchContent = ({
  children,
  ...props
}: MessageBranchContentProps) => {
  const { currentBranch, setBranches, branches } = useMessageBranch();
  const childrenArray = useMemo(
    () => (Array.isArray(children) ? children : [children]),
    [children]
  );

  // Use useEffect to update branches when they change
  useEffect(() => {
    if (branches.length !== childrenArray.length) {
      setBranches(childrenArray);
    }
  }, [childrenArray, branches, setBranches]);

  return childrenArray.map((branch, index) => (
    <div
      className={cn(
        "grid gap-2 overflow-hidden [&>div]:pb-0",
        index === currentBranch ? "block" : "hidden"
      )}
      key={branch.key}
      {...props}
    >
      {branch}
    </div>
  ));
};

export type MessageBranchSelectorProps = ComponentProps<typeof ButtonGroup>;

export const MessageBranchSelector = ({
  className,
  ...props
}: MessageBranchSelectorProps) => {
  const { totalBranches } = useMessageBranch();

  // Don't render if there's only one branch
  if (totalBranches <= 1) {
    return null;
  }

  return (
    <ButtonGroup
      className={cn(
        "[&>*:not(:first-child)]:rounded-l-md [&>*:not(:last-child)]:rounded-r-md",
        className
      )}
      orientation="horizontal"
      {...props}
    />
  );
};

export type MessageBranchPreviousProps = ComponentProps<typeof Button>;

export const MessageBranchPrevious = ({
  children,
  ...props
}: MessageBranchPreviousProps) => {
  const { goToPrevious, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Previous branch"
      disabled={totalBranches <= 1}
      onClick={goToPrevious}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronLeftIcon size={14} />}
    </Button>
  );
};

export type MessageBranchNextProps = ComponentProps<typeof Button>;

export const MessageBranchNext = ({
  children,
  ...props
}: MessageBranchNextProps) => {
  const { goToNext, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Next branch"
      disabled={totalBranches <= 1}
      onClick={goToNext}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronRightIcon size={14} />}
    </Button>
  );
};

export type MessageBranchPageProps = HTMLAttributes<HTMLSpanElement>;

export const MessageBranchPage = ({
  className,
  ...props
}: MessageBranchPageProps) => {
  const { currentBranch, totalBranches } = useMessageBranch();

  return (
    <ButtonGroupText
      className={cn(
        "border-none bg-transparent text-muted-foreground shadow-none",
        className
      )}
      {...props}
    >
      {currentBranch + 1} of {totalBranches}
    </ButtonGroupText>
  );
};

/**
 * Remark plugin that reverts single-tilde "strikethrough" back to plain text.
 *
 * GFM (and Streamdown's CJK strikethrough enhancement) treats `~text~` as a
 * <del>, which wrongly strikes through things like `1~2,3~4`. We only want the
 * double-tilde form `~~text~~` to be a strikethrough. This runs after the CJK
 * strikethrough plugin and, using the original source offsets, unwraps any
 * `delete` node whose raw markdown is delimited by a single `~` (not `~~`).
 */
type MdastNode = {
  type: string;
  value?: string;
  children?: MdastNode[];
  position?: { start?: { offset?: number }; end?: { offset?: number } };
};

function unwrapSingleTildeDelete() {
  return (tree: MdastNode, file: { value?: unknown }) => {
    const source = typeof file.value === "string" ? file.value : String(file.value ?? "");

    const visit = (node: MdastNode) => {
      const children = node.children;
      if (!Array.isArray(children)) return;

      for (let index = 0; index < children.length; index += 1) {
        const child = children[index];
        if (child.type === "delete") {
          const start = child.position?.start?.offset;
          const end = child.position?.end?.offset;
          const raw =
            typeof start === "number" && typeof end === "number"
              ? source.slice(start, end)
              : "";
          const isSingleTilde =
            raw.startsWith("~") &&
            raw.endsWith("~") &&
            !raw.startsWith("~~") &&
            !raw.endsWith("~~");
          if (isSingleTilde) {
            children[index] = { type: "text", value: raw };
            continue;
          }
        }
        visit(child);
      }
    };

    visit(tree);
  };
}

const cjkPlugin = {
  ...cjk,
  remarkPluginsAfter: [...cjk.remarkPluginsAfter, unwrapSingleTildeDelete],
};

const streamdownPlugins = { cjk: cjkPlugin, code: safeCode, math, mermaid };
const streamdownAllowedTags = { sup: ["className"] };

type CitationRecord = {
  title?: string;
  content: string;
  score: number;
  url?: string;
  metadata?: Record<string, unknown>;
};

type CitationContextType = {
  records: CitationRecord[];
  onCitationClick?: (record: CitationRecord) => void;
};

const CitationContext = createContext<CitationContextType>({ records: [] });

export const CitationProvider = ({
  records,
  onCitationClick,
  children,
}: {
  records: CitationRecord[];
  onCitationClick?: (record: CitationRecord) => void;
  children: ReactNode;
}) => (
  <CitationContext.Provider value={{ records, onCitationClick }}>
    {children}
  </CitationContext.Provider>
);

const citationSup = ({
  className,
  node: _node,
  children,
  ...rest
}: JSX.IntrinsicElements["sup"] & ExtraProps) => {
  const { records, onCitationClick } = useContext(CitationContext);

  if (typeof className === "string" && className.includes("citation-badge")) {
    const citationNum =
      typeof children === "string" ? Number.parseInt(children, 10) : Number.NaN;
    const record = !Number.isNaN(citationNum) ? records[citationNum - 1] : undefined;
    const fileId =
      (record?.metadata?.file_id as string | undefined) ||
      (record?.metadata?.fileId as string | undefined);
    const url = record?.url;
    const handleClick =
      record && (fileId || url) && onCitationClick
        ? () => onCitationClick(record)
        : undefined;
    const handleUrlClick =
      record && url
        ? () => window.open(url, "_blank", "noopener,noreferrer")
        : undefined;

    if (record) {
      return (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className={cn(
                  "inline-flex items-center justify-center size-[1.35em] text-[0.72em] leading-none rounded-full bg-gray-200 text-gray-600 mx-[0.12em]",
                  handleClick || handleUrlClick ? "cursor-pointer" : "cursor-default"
                )}
                onClick={handleUrlClick ?? handleClick}
                type="button"
              >
                {children}
              </button>
            </TooltipTrigger>
            {(handleClick || handleUrlClick) && (
              <TooltipContent side="top" className="bg-popover text-popover-foreground shadow-lg [&_svg]:fill-popover [&_svg]:bg-popover">
                {record.title && <p className="font-medium">{record.title}</p>}
              </TooltipContent>
            )}
          </Tooltip>
        </TooltipProvider>
      );
    }

    return (
      <sup
        className="inline-flex items-center justify-center size-[1.35em] text-[0.72em] leading-none rounded-full bg-gray-200 text-gray-600 mx-[0.12em]"
        {...rest}
      >
        {children}
      </sup>
    );
  }

  return (
    <sup className={cn("text-sm", className)} data-streamdown="superscript" {...rest}>
      {children}
    </sup>
  );
};

/**
 * Render Markdown paragraphs as <div> instead of <p>.
 * This avoids the invalid HTML error when streamdown wraps images in a <div>
 * (for the hover overlay) while they are children of a <p> element.
 */
const markdownParagraph = ({
  node: _node,
  ...props
}: JSX.IntrinsicElements["p"] & ExtraProps) => (
  // biome-ignore lint/a11y/useFocusableInteractive: intentional div-as-paragraph
  <div data-streamdown="paragraph" {...props} />
);

/**
 * Build a Markdown anchor renderer.
 *
 * Links pointing at the runtime workspace file server (`/workspace/...`,
 * already namespaced by the urlTransform) are normally treated as downloadable
 * assets: the `download` attribute forces a file download instead of navigating
 * the browser away from the chat. When `onOpenFile` is provided, workspace
 * links are instead intercepted and handed to the callback — typically to open
 * the file in the workspace side panel.
 */
function makeMarkdownAnchor(onOpenFile?: (href: string) => void) {
  return ({
    node: _node,
    href,
    children,
    ...props
  }: JSX.IntrinsicElements["a"] & ExtraProps) => {
    const isWorkspaceFile =
      typeof href === "string" && href.startsWith("/workspace/");
    const openInWorkspace = isWorkspaceFile && Boolean(onOpenFile);
    return (
      <a
        href={href}
        rel="noreferrer"
        target="_blank"
        {...(isWorkspaceFile && !openInWorkspace ? { download: true } : {})}
        {...props}
        onClick={
          openInWorkspace
            ? (event) => {
                event.preventDefault();
                onOpenFile?.(href as string);
              }
            : props.onClick
        }
      >
        {children}
      </a>
    );
  };
}

function getWorkspaceInlineCode(target: EventTarget) {
  if (!(target instanceof Element)) return null;

  const inlineCode = target.closest<HTMLElement>(
    'code[data-streamdown="inline-code"]'
  );
  return inlineCode?.textContent?.startsWith("/workspace/")
    ? inlineCode
    : null;
}

/**
 * Build a urlTransform for Streamdown that expands sandbox short-paths for both
 * inline images (`src`) and download links (`href`).
 *
 * The model outputs file references like `![alt](/chart.png)` or
 * `[结果.csv](/result.csv)` — sometimes with a bare `/workspace/result.csv`
 * prefix that lacks the chat namespace. At render time we rewrite these to the
 * canonical `/workspace/{chatId}/...` URL so the browser fetches (and can
 * download) the correct file. External URLs and already-namespaced paths are
 * left unchanged.
 */
function makeSandboxUrlTransform(chatId: string | undefined): UrlTransform | undefined {
  if (!chatId) return undefined;
  return (url, key) => {
    // Only rewrite local image (src) and download link (href) targets.
    if (
      (key !== "src" && key !== "href") ||
      !url.startsWith("/") ||
      url.startsWith("//")
    ) {
      return url;
    }
    // Already namespaced under this chat's workspace — leave as-is.
    if (url.startsWith(`/workspace/${chatId}/`)) {
      return url;
    }
    // `/workspace/foo.csv` (missing chatId) → `/workspace/{chatId}/foo.csv`.
    if (url.startsWith("/workspace/")) {
      return `/workspace/${chatId}/${url.slice("/workspace/".length)}`;
    }
    // Bare sandbox short-path like `/chart.png` or `/result.csv`.
    return `/workspace/${chatId}${url}`;
  };
}

export type MessageResponseProps = ComponentProps<typeof Streamdown> & {
  /** Chat session id used to resolve sandbox image paths like /filename.png */
  chatId?: string;
  /**
   * When provided, clicking a `/workspace/...` Markdown link calls this
   * callback with the (urlTransform-rewritten) href instead of downloading
   * the file. Typically opens the file in the workspace side panel.
   */
  onOpenFile?: (href: string) => void;
};

export const MessageResponse = memo(
  ({ className, chatId, onOpenFile, ...props }: MessageResponseProps) => {
    const components = useMemo(
      () => ({
        sup: citationSup,
        p: markdownParagraph,
        a: makeMarkdownAnchor(onOpenFile),
      }),
      [onOpenFile]
    );
    const content = (
      <Streamdown
        className={cn(
          "size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
          className
        )}
        plugins={streamdownPlugins}
        allowedTags={streamdownAllowedTags}
        components={components}
        urlTransform={makeSandboxUrlTransform(chatId)}
        {...props}
      />
    );

    if (!onOpenFile) {
      return content;
    }

    return (
      <div
        className="size-full"
        onClick={(event) => {
          const inlineCode = getWorkspaceInlineCode(event.target);
          if (inlineCode?.textContent) onOpenFile(inlineCode.textContent);
        }}
        onMouseOver={(event) => {
          getWorkspaceInlineCode(event.target)?.classList.add("cursor-pointer");
        }}
      >
        {content}
      </div>
    );
  });

export type MessageToolbarProps = ComponentProps<"div">;

export const MessageToolbar = ({
  className,
  children,
  ...props
}: MessageToolbarProps) => (
  <div
    className={cn(
      "mt-4 flex w-full items-center justify-between gap-4",
      className
    )}
    {...props}
  >
    {children}
  </div>
);
