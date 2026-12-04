"use client";

import { SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { CaseCard } from "@/components/case/case-card";
import type { Case } from "@/lib/cases/types";
import { fetcher } from "@/lib/utils";

type CasesResponse = { cases: Case[] };

export default function CasesPage() {
  const { data } = useSWR<CasesResponse>(
    `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/cases`,
    fetcher,
    { revalidateOnFocus: false }
  );
  const cases = data?.cases ?? [];

  const [activeCategory, setActiveCategory] = useState<string>("全部");
  const [search, setSearch] = useState("");

  const allCategories = Array.from(new Set(cases.map((c) => c.category)));

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (activeCategory !== "全部" && c.category !== activeCategory) {
        return false;
      }
      if (search.trim()) {
        const term = search.toLowerCase();
        return (
          c.title.toLowerCase().includes(term) ||
          c.description.toLowerCase().includes(term) ||
          c.tags.some((t) => t.toLowerCase().includes(term))
        );
      }
      return true;
    });
  }, [activeCategory, search, cases]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
      <div>
        <h1 className="font-bold text-2xl tracking-tight">案例库</h1>
        <p className="mt-1 text-muted-foreground">
          浏览精选的数据分析与问答案例
        </p>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
              activeCategory === "全部"
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
            onClick={() => setActiveCategory("全部")}
            type="button"
          >
            全部
          </button>
          {allCategories.map((cat) => (
            <button
              className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                activeCategory === cat
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
              key={cat}
              onClick={() => setActiveCategory(cat)}
              type="button"
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative">
          <SearchIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground" />
          <input
            className="w-full rounded-lg border border-border bg-background py-2 pr-3 pl-9 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-ring sm:w-64"
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索案例..."
            value={search}
          />
        </div>
      </div>

      {data ? (
        filteredCases.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <SearchIcon className="mb-3 size-10 opacity-30" />
            <p className="text-sm">没有找到匹配的案例</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredCases.map((c) => (
              <CaseCard caseItem={c} key={c.code} />
            ))}
          </div>
        )
      ) : (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <SearchIcon className="mb-3 size-10 animate-pulse opacity-30" />
          <p className="text-sm">加载中...</p>
        </div>
      )}
    </div>
  );
}
