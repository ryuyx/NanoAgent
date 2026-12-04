import type { ReactNode } from "react";

const steps = [
  { n: "1", title: "说", desc: "“分析这份销售数据的月度趋势”" },
  { n: "2", title: "等", desc: "AI 自动读取表头、识别列类型与数据结构" },
  { n: "3", title: "看", desc: "直接返回数据概览、关键指标和图表" },
];

const ragSteps = [
  { n: "1", title: "提问", desc: "“这个指标怎么计算？”" },
  { n: "2", title: "检索", desc: "AI 同时查找相关文档与内部资料" },
  { n: "3", title: "引用", desc: "回答带编号脚注，点击可追溯原文" },
];

const analyzeSteps = [
  { n: "1", title: "上传文件", desc: "拖入或选择 Excel / CSV" },
  { n: "2", title: "AI 自动分析", desc: "读表头、识列类型、做统计" },
  { n: "3", title: "看结论", desc: "数据概览 + 关键指标 + 图表" },
];

const reportSteps = [
  { n: "1", title: "分析完成", desc: "AI 已有数据和图表" },
  { n: "2", title: "说“生成报告”", desc: "AI 自动写 HTML" },
  { n: "3", title: "分享链接", desc: "点击即看，可下载" },
];

function Section({
  id,
  index,
  title,
  lead,
  children,
}: {
  id: string;
  index: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <section className="scroll-mt-20" id={id}>
      <h2 className="text-lg font-semibold tracking-tight">
        {index} · {title}
      </h2>
      <p className="mt-1 mb-6 max-w-prose text-sm leading-relaxed text-muted-foreground">
        {lead}
      </p>
      {children}
    </section>
  );
}

function Steps({
  items,
}: {
  items: { n: string; title: string; desc: string }[];
}) {
  return (
    <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-3">
      {items.map((s) => (
        <div
          className="rounded-lg border border-border bg-card p-3.5 text-center"
          key={s.n}
        >
          <div className="font-mono text-xs font-medium text-primary">
            {s.n}
          </div>
          <h5 className="mt-0.5 text-sm font-semibold">{s.title}</h5>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {s.desc}
          </p>
        </div>
      ))}
    </div>
  );
}

function CapCard({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h4 className="text-sm font-semibold">{title}</h4>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
        {desc}
      </p>
    </div>
  );
}

function Tip({ children }: { children: ReactNode }) {
  return (
    <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-border bg-card p-3.5">
      <span className="pt-0.5 text-sm">💡</span>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {children}
      </p>
    </div>
  );
}

export default function QuickStartPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-4 py-10 md:px-6">
      <header className="text-center">
        <div className="inline-flex items-center rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-primary">
          通用数据分析
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight md:text-3xl">
          您的{" "}
          <span className="bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
            AI 数据分析
          </span>{" "}
          助手
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          文件分析、知识问答、图表生成、报告输出 —
          把数据处理中最耗时的事情，交给 AI。
        </p>

        <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-x-8 gap-y-3 rounded-xl border border-border bg-card px-6 py-4">
          <div className="text-center">
            <div className="font-mono text-lg font-medium">Excel/CSV</div>
            <div className="text-[11px] font-medium text-muted-foreground">
              数据导入
            </div>
          </div>
          <div className="text-center">
            <div className="font-mono text-lg font-medium">Python</div>
            <div className="text-[11px] font-medium text-muted-foreground">
              分析引擎
            </div>
          </div>
          <div className="text-center">
            <div className="font-mono text-lg font-medium">图表</div>
            <div className="text-[11px] font-medium text-muted-foreground">
              可视化
            </div>
          </div>
          <div className="text-center">
            <div className="font-mono text-lg font-medium">HTML</div>
            <div className="text-[11px] font-medium text-muted-foreground">
              报告
            </div>
          </div>
        </div>
      </header>

      <Section
        id="query"
        index="01"
        lead="上传表格，用大白话提问。AI 读表、清洗、统计、画图，一条龙完成。"
        title="文件数据分析"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <CapCard
            desc="支持 Excel / CSV，自动识别表头、列类型与多级结构"
            title="📄 表格读取"
          />
          <CapCard
            desc="分组、求和、均值、占比，按需聚合到任意维度"
            title="📊 统计汇总"
          />
          <CapCard
            desc="柱状图、折线图、饼图，让数据趋势一目了然"
            title="📈 可视化"
          />
          <CapCard
            desc="识别异常、对比差异、总结关键结论"
            title="🔍 趋势洞察"
          />
        </div>

        <Steps items={steps} />

        <Tip>
          <strong>不知道怎么问？</strong>{" "}
          试试这些话：“分析这份销售数据的月度趋势”“找出库存周转最慢的 5
          个品类”“把各地区营收做成柱状图”——不用学，直接聊。
        </Tip>
      </Section>

      <hr className="border-border" />

      <Section
        id="rag"
        index="02"
        lead="接入内部知识库后，AI 可以检索你上传的文档与资料，每条回答都标注出处。未配置时自动跳过，不影响其他功能。"
        title="知识库问答（可选）"
      >
        <Steps items={ragSteps} />

        <Tip>
          <strong>怎么使用知识库？</strong>{" "}
          在对话前表明要进行“知识库检索”，如：“搜索知识库文档，这个指标的计算口径是什么？”。知识库为可选项，未配置时平台会正常降级、照常分析文件。
        </Tip>
      </Section>

      <hr className="border-border" />

      <Section
        id="analyze"
        index="03"
        lead="Excel、CSV 文件直接上传，AI 自动读表、分析数据、生成图表。不用学 Python 也不用打开统计软件。"
        title="文件数据解析与分析"
      >
        <Steps items={analyzeSteps} />

        <div className="mt-6 rounded-xl border border-border bg-card p-5 font-mono">
          <div className="mb-3 flex items-center gap-1.5 text-xs">
            <span className="size-2 rounded-full bg-green-500" />
            <span className="font-medium">场景示例 · 分析报告</span>
          </div>
          <div className="mb-2 rounded-lg bg-muted px-3 py-2 text-xs">
            <span className="font-semibold">你</span> ·{" "}
            <span className="text-muted-foreground">
              [File: 销售数据.xlsx] 分析这份数据
            </span>
          </div>
          <div className="rounded-lg border border-border px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">AI</span>
            <p className="mt-1">
              文件已读取：2 个 Sheet，48 行 × 10 列，含多级表头。
            </p>
            <p className="mt-2 font-semibold text-foreground">分析结论</p>
            <ul className="mt-1 list-inside list-disc space-y-0.5">
              <li>
                月均销售额{" "}
                <span className="font-medium text-primary">¥1,258 万</span>
                ，最高 6 月（¥1,860 万）
              </li>
              <li>
                销量与销售额正相关（
                <span className="font-medium text-primary">r = 0.92</span>
                ），平均客单价约 ¥420
              </li>
              <li>
                品类 A 环比增长{" "}
                <span className="font-medium text-primary">23%</span>
                ，为增速最快品类
              </li>
            </ul>
          </div>
        </div>

        <Tip>
          <strong>支持什么文件？</strong> .xlsx / .xls / .csv
          均可。上万行数据会自动优化采样，不用担心文件太大。分析后可以接着让 AI
          做进一步处理，比如“按品类汇总平均值”。
        </Tip>
      </Section>

      <hr className="border-border" />

      <Section
        id="report"
        index="04"
        lead="分析结果直接生成可视化网页报告，嵌入图表和表格，一个链接就能分享给团队。不用排版，不用做 PPT。"
        title="HTML 在线报告生成"
      >
        <Steps items={reportSteps} />

        <div className="mt-6 rounded-xl border border-border bg-card p-5 font-mono">
          <div className="mb-3 flex items-center gap-1.5 text-xs">
            <span className="size-2 rounded-full bg-green-500" />
            <span className="font-medium">场景示例 · 报告生成</span>
          </div>
          <div className="mb-2 rounded-lg bg-muted px-3 py-2 text-xs">
            <span className="font-semibold">你</span> ·{" "}
            <span className="text-muted-foreground">
              把刚才的分析结果生成一份 HTML 报告
            </span>
          </div>
          <div className="rounded-lg border border-border px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">AI</span>
            <p className="mt-1">
              报告已生成 →{" "}
              <span className="font-medium text-green-600">
                /workspace/report.html
              </span>
            </p>
            <p>包含 3 张图表 + 销售对比表 + 分析结论，点击链接即可查看。</p>
            <div className="mt-3 rounded-lg bg-muted p-3">
              <div className="mb-2 text-xs font-semibold text-foreground">
                销售数据分析报告
              </div>
              <div className="mb-3 text-[11px] text-muted-foreground">
                2026 上半年 · 全品类 · 2026-07
              </div>
              <div className="space-y-0.5 text-[11px]">
                <div>
                  品类 A —{" "}
                  <span className="mb-1 inline-block h-1 w-[78%] max-w-52 rounded-full bg-primary/70 align-middle" />{" "}
                  ¥1,860 万
                </div>
                <div>
                  品类 B —{" "}
                  <span className="inline-block h-1 w-[62%] max-w-52 rounded-full bg-muted-foreground/30 align-middle" />{" "}
                  ¥1,480 万
                </div>
                <div>
                  品类 C —{" "}
                  <span className="inline-block h-1 w-[52%] max-w-52 rounded-full bg-muted-foreground/30 align-middle" />{" "}
                  ¥1,240 万
                </div>
              </div>
            </div>
          </div>
        </div>

        <Tip>
          <strong>其他人看得到吗？</strong>{" "}
          可以，在工作空间可对生成页面进行预览，直接复制链接即可分享。
        </Tip>
      </Section>
    </div>
  );
}
