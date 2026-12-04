"use client";

import { useCallback, useRef, useState } from "react";

export function useResizeHandle(minWidth = 10, maxWidth?: number) {
  const [width, setWidth] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      const handle = e.currentTarget as HTMLElement;
      handle.setPointerCapture(e.pointerId);

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const containerLeft = container.getBoundingClientRect().left;

      const onMove = (ev: PointerEvent) => {
        const newWidth = ev.clientX - containerLeft;
        setWidth(
          maxWidth
            ? Math.max(minWidth, Math.min(maxWidth, newWidth))
            : Math.max(minWidth, newWidth)
        );
      };
      const onUp = () => {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
    },
    [minWidth, maxWidth]
  );

  const ResizeHandle = useCallback(
    function ResizeHandle({ showDots = true }: { showDots?: boolean }) {
      return (
        <button
          aria-label="拖动调整宽度"
          className="group relative z-30 w-1 shrink-0 cursor-col-resize border-0 bg-border/0 p-0 transition-colors hover:bg-border/50 active:bg-border"
          onPointerDown={handlePointerDown}
          type="button"
        >
          {showDots && (
            <span className="absolute inset-y-0 left-1/2 flex -translate-x-1/2 flex-col items-center justify-center gap-[3px]">
              <span className="block size-[3px] rounded-full bg-foreground/40" />
              <span className="block size-[3px] rounded-full bg-foreground/40" />
              <span className="block size-[3px] rounded-full bg-foreground/40" />
            </span>
          )}
        </button>
      );
    },
    [handlePointerDown]
  );

  return {
    width,
    setWidth,
    containerRef,
    ResizeHandle,
  };
}
