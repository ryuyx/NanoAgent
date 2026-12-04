import type { Case } from "./types";

export const cases: Case[] = [
  {
    code: "sales-monthly-trend",
    title: "销售数据月度趋势分析",
    description:
      "上传销售明细，用 Python 汇总月度营收、环比与品类贡献，输出结论。",
    category: "数据分析",
    tags: ["数据分析", "销售趋势", "Python", "图表"],
    createdAt: "2026-12-02",
    messages: [
      {
        role: "user",
        content:
          "[File: sales.csv] 分析这份销售数据的月度趋势，找出增长最快的品类。",
      },
      {
        role: "assistant",
        content: "",
        parts: [
          { type: "text", text: "我先读取数据并做月度聚合。" },
          {
            type: "tool-executePython",
            input: {
              code: "import pandas as pd\n\ndf = pd.read_csv('/workspace/sales.csv')\ndf['order_date'] = pd.to_datetime(df['order_date'])\ndf['month'] = df['order_date'].dt.to_period('M').astype(str)\n\nmonthly = df.groupby('month')['revenue'].sum().reset_index()\nmonthly['mom_pct'] = monthly['revenue'].pct_change().mul(100).round(1)\n\nby_cat = df.groupby(['month', 'category'])['revenue'].sum().reset_index()\ncat_growth = (\n    by_cat.pivot(index='month', columns='category', values='revenue')\n    .agg(lambda s: (s.iloc[-1] / s.iloc[0] - 1) * 100)\n    .round(1)\n    .sort_values(ascending=False)\n)\n\nprint(monthly.to_string(index=False))\nprint('\\n品类增速(%):')\nprint(cat_growth.to_string())",
            },
            output: {
              success: true,
              code: "0",
              output:
                "month  revenue  mom_pct\n2026-01  120000      NaN\n2026-02  138000     15.0\n2026-03  131000     -5.1\n2026-04  156000     19.1\n2026-05  172000     10.3\n2026-06  189000      9.9\n\n品类增速(%):\ncategory\nA品类    38.2\nC品类    24.7\nB品类    12.1",
            },
          },
          {
            type: "text",
            text: "从结果看，上半年营收整体呈上升趋势，6 月达到 189000，较 1 月增长约 57.5%。2 月环比增长 15%，增速最快的品类是 A 品类（+38.2%），其次是 C 品类（+24.7%）。3 月出现一次环比回落（-5.1%），建议结合当月促销与退货数据进一步排查。",
          },
        ],
      },
    ],
  },
  {
    code: "inventory-slow-mover",
    title: "库存周转与滞销识别",
    description: "上传库存快照，计算周转天数并识别滞销 SKU。",
    category: "数据分析",
    tags: ["数据分析", "库存", "周转", "滞销"],
    createdAt: "2026-12-02",
    messages: [
      {
        role: "user",
        content: "[File: inventory.xlsx] 找出周转最慢的 10 个 SKU。",
      },
      {
        role: "assistant",
        content: "",
        parts: [
          { type: "text", text: "我读取库存与出库数据，计算周转天数。" },
          {
            type: "tool-executePython",
            input: {
              code: "import pandas as pd\n\ndf = pd.read_excel('/workspace/inventory.xlsx')\n# 列: sku, on_hand, avg_daily_out\n\ndf['turnover_days'] = (df['on_hand'] / df['avg_daily_out'].replace(0, pd.NA)).round(0)\n\nslow = (\n    df.sort_values('turnover_days', ascending=False)\n    .head(10)[['sku', 'on_hand', 'avg_daily_out', 'turnover_days']]\n)\n\nprint(slow.to_string(index=False))",
            },
            output: {
              success: true,
              code: "0",
              output:
                "sku      on_hand  avg_daily_out  turnover_days\nSKU-013     1820           10.0            182\nSKU-047     1540            9.0            171\nSKU-021     1320            8.5            155\nSKU-068     1180            8.0            148\nSKU-005      960            7.0            137\nSKU-034      880            7.0            126\nSKU-059      770            6.5            118\nSKU-072      660            6.0            110\nSKU-018      590            6.0             98\nSKU-044      540            5.5             98",
            },
          },
          {
            type: "text",
            text: "以下 10 个 SKU 周转天数最长（均超过 90 天，最高为 SKU-013 的 182 天），建议优先清库存：可通过组合促销、调拨或减少补货来控制呆滞风险。",
          },
        ],
      },
    ],
  },
];
