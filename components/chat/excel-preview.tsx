"use client";

import { ChevronDown, TableIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type CellObject,
  read,
  utils,
  type WorkBook,
  type WorkSheet,
} from "xlsx";
import { cn } from "@/lib/utils";

type ExcelPreviewProps = {
  url: string;
  fileName: string;
};

type SheetData = {
  name: string;
  rows: string[][];
  cols: number;
};

function parseSheet(ws: WorkSheet): { rows: string[][]; cols: number } {
  const ref = ws["!ref"];
  if (!ref) return { rows: [], cols: 0 };

  const range = utils.decode_range(ref);
  const rows: string[][] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = utils.encode_cell({ r, c });
      const cell: CellObject | undefined = ws[addr];
      row.push(cell ? String(cell.v ?? "") : "");
    }
    rows.push(row);
  }
  return { rows, cols: range.e.c - range.s.c + 1 };
}

function SheetPicker({
  sheets,
  active,
  onSelect,
}: {
  sheets: SheetData[];
  active: string;
  onSelect: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const activeSheet = sheets.find((s) => s.name === active);

  return (
    <div className="relative" ref={ref}>
      <button
        className="flex items-center gap-2 rounded-lg border border-border/40 bg-muted px-3 py-1.5 text-xs font-medium hover:bg-accent"
        onClick={() => setOpen(!open)}
        type="button"
      >
        <TableIcon className="size-3.5 text-muted-foreground" />
        {activeSheet?.name ?? active}
        <ChevronDown
          className={cn("size-3 text-muted-foreground transition-transform", {
            "rotate-180": open,
          })}
        />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-50 mt-1 min-w-[160px] overflow-hidden rounded-lg border border-border/40 bg-popover p-1 shadow-lg">
          {sheets.map((s) => (
            <button
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors",
                s.name === active
                  ? "bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              )}
              key={s.name}
              onClick={() => {
                onSelect(s.name);
                setOpen(false);
              }}
              type="button"
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ExcelPreview({ url, fileName }: ExcelPreviewProps) {
  const [workbook, setWorkbook] = useState<WorkBook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSheet, setActiveSheet] = useState<string>("");
  const [colWidths, setColWidths] = useState<number[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        setError(null);
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const isCsv = /\.csv$/i.test(fileName);
        if (isCsv) {
          // CSV is plain text. Decode the raw bytes as UTF-8 and hand the string
          // to SheetJS: that prevents it from mis-guessing the codepage when the
          // file lacks a UTF-8 BOM (which garbles CJK characters).
          const text = await resp.text();
          if (cancelled) return;
          const wb = read(text, { type: "string", cellDates: true });
          setWorkbook(wb);
          setActiveSheet(wb.SheetNames[0] ?? "");
        } else {
          const buf = await resp.arrayBuffer();
          const wb = read(buf, { type: "array", cellDates: true });
          if (cancelled) return;
          setWorkbook(wb);
          setActiveSheet(wb.SheetNames[0] ?? "");
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "解析失败");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [url, fileName]);

  const sheets: SheetData[] = useMemo(() => {
    if (!workbook) return [];
    return workbook.SheetNames.map((name) => {
      const ws = workbook.Sheets[name];
      const { rows, cols } = parseSheet(ws);
      return { name, rows, cols };
    });
  }, [workbook, fileName]);

  const activeData = useMemo(
    () => sheets.find((s) => s.name === activeSheet),
    [sheets, activeSheet]
  );

  // Compute max column widths for display
  useEffect(() => {
    if (!activeData) return;
    const widths = Array.from({ length: activeData.cols }, (_, ci) => {
      let max = 0;
      for (const row of activeData.rows) {
        const cell = row[ci] ?? "";
        // Rough char-width heuristic: CJK chars count as 2
        let w = 0;
        for (const ch of String(cell)) {
          w += ch.charCodeAt(0) > 0x7f ? 2 : 1;
        }
        if (w > max) max = w;
      }
      // Clamp between 8ch and 60ch
      return Math.max(8, Math.min(60, max + 3));
    });
    setColWidths(widths);
  }, [activeData]);

  // Merge cells detection for simple rowspan/colspan rendering
  const mergeMap = useMemo(() => {
    if (!workbook || !activeSheet) return new Map<string, string>();
    const ws = workbook.Sheets[activeSheet];
    const merges = ws["!merges"];
    if (!merges) return new Map();

    const map = new Map<string, string>();
    for (const merge of merges) {
      const { s, e } = merge;
      const master = utils.encode_cell(s);
      for (let r = s.r; r <= e.r; r++) {
        for (let c = s.c; c <= e.c; c++) {
          const addr = utils.encode_cell({ r, c });
          if (addr !== master) {
            map.set(addr, master);
          }
        }
      }
    }
    return map;
  }, [workbook, activeSheet]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-sm text-muted-foreground">解析 Excel…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-sm text-red-500">解析失败: {error}</div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {sheets.length > 1 && (
        <div className="flex items-center gap-2 border-b border-border/40 px-3 py-2">
          <SheetPicker
            active={activeSheet}
            onSelect={setActiveSheet}
            sheets={sheets}
          />
          <span className="text-xs text-muted-foreground">
            {activeData?.rows.length ?? 0} 行 × {activeData?.cols ?? 0} 列
          </span>
        </div>
      )}
      <div className="flex-1 overflow-auto">
        {activeData && activeData.rows.length > 0 ? (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                {Array.from({ length: activeData.cols }, (_, ci) => (
                  <th
                    className="sticky top-0 whitespace-nowrap border border-border/30 bg-muted px-3 py-2 text-left font-medium text-muted-foreground"
                    key={ci}
                    style={{ minWidth: `${colWidths[ci] ?? 10}ch` }}
                  >
                    {String.fromCharCode(
                      65 + (ci < 26 ? ci : Math.floor(ci / 26) - 1)
                    ) + (ci >= 26 ? String.fromCharCode(65 + (ci % 26)) : "")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {activeData.rows.map((row, ri) => (
                <tr
                  className={cn(
                    "transition-colors",
                    ri % 2 === 1 ? "bg-muted/20" : "bg-background"
                  )}
                  key={ri}
                >
                  {row.map((cell, ci) => {
                    const addr = utils.encode_cell({ r: ri, c: ci });
                    if (mergeMap.has(addr)) return null;

                    return (
                      <td
                        className={cn(
                          "border border-border/30 px-3 py-1.5 whitespace-nowrap text-foreground/85",
                          !cell && "min-h-[26px]"
                        )}
                        key={ci}
                        style={{
                          minWidth: `${colWidths[ci] ?? 10}ch`,
                          maxWidth: `${(colWidths[ci] ?? 10) * 1.2}ch`,
                        }}
                      >
                        <div className="truncate">{cell || "\u00A0"}</div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            空表格
          </div>
        )}
      </div>
    </div>
  );
}
