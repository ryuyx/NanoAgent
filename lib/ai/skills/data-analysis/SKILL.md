---
name: data-analysis
label: 数据分析
description: "当用户想要分析、清洗、汇总或可视化 CSV / Excel / 表格类数据时使用本技能：计算统计量、找趋势与异常、做环比同比、排名 Top-N，或给出有数据支撑的结论。只要用户点名或上传了一个数据文件（如 data.csv、销售.xlsx）并希望从中得到答案，即使没有明说「分析」二字，也应触发。交付物是分析结论、图表或清洗后的数据。"
version: 1.0.0
---

# 数据分析

面向 `/workspace/` 中的 CSV / Excel / 表格数据的通用分析流程。核心原则：**先看表头和列类型，再做统计；结论先行，数字说话。**

| 任务 | 做法 |
|---|---|
| CSV / TSV | `pd.read_csv("/workspace/file.csv")`（编码或分隔符异常时试 `encoding="gbk"`、`sep=";"`） |
| Excel | `pd.read_excel("/workspace/file.xlsx", engine="openpyxl")`，多个 sheet 用 `sheet_name=None` |
| 大型 / 多表 | 先只读需要的列（`usecols=`）、分块（`chunksize=`），避免整表进内存 |
| 出图 | `matplotlib` + `seaborn` 或 `plotly`，保存到 `/workspace/` 并告知用户文件名 |
| 导出结果 | `df.to_csv("/workspace/result.csv", index=False)` / `to_excel(...)` |

> `pandas`、`numpy`、`matplotlib`、`seaborn`、`plotly`、`openpyxl` 在首次 `import` 时会自动安装，直接写代码即可，不要手动 `pip install`（除非 import 报错）。中文字体 **WenQuanYi Micro Hei** 已随环境预装，但需在代码里显式指定（见下方可视化片段），否则中文会显示成方块。

## 何时使用

- 读取一个数据文件并回答「有多少行 / 哪些列 / 缺失多少」。
- 做分组汇总、对比、排名、占比、环比/同比、趋势判断。
- 找异常值、缺失、重复、脏数据，并清洗。
- 用图表说明结论，或把分析结果导出成新文件。
- 任何「帮我看看这份数据说明了什么」类问题。

## 读取数据

**永远先做一次体检，再动统计**——列名、类型、缺失、量级都会影响后面的每一步。

```python
import pandas as pd

df = pd.read_csv("/workspace/data.csv")      # Excel 用 pd.read_excel(..., engine="openpyxl")

print(df.shape)          # 行数、列数
print(df.head())         # 看真实值，确认分隔/表头是否正确
print(df.dtypes)         # 列类型：数值/文本/日期是否被误判
print(df.describe(include="all"))  # 数值分布 + 文本高频值
print(df.isna().sum())   # 每列缺失量
```

- **日期**：读入后 `pd.to_datetime(df["date"], errors="coerce")`，再用 `errors="coerce"` 后的 `isna()` 检查是否有解析失败的行。
- **编码**：中文 CSV 常见 `gbk` / `utf-8-sig`，报 `UnicodeDecodeError` 时换一个。
- **数值列被当成文本**（如带千分位、货币符号）：先用 `.str.replace(r"[,\\$]", "", regex=True)` 清理再 `.astype(float)`。
- **表头不对**（首行是数据、或在第 N 行）：`header=None` 或 `skiprows=N`。

## 分析套路

```python
# 分组汇总：每个维度下的计数 / 求和 / 均值
summary = df.groupby("category").agg(
    rows=("id", "count"),
    total=("amount", "sum"),
    avg=("amount", "mean"),
).sort_values("total", ascending=False)

# 排名 Top-N
top10 = df.nlargest(10, "amount")[["name", "amount"]]

# 占比
share = df["category"].value_counts(normalize=True).mul(100).round(1)

# 趋势：按时间重采样后看变化
df["date"] = pd.to_datetime(df["date"])
monthly = df.set_index("date")["amount"].resample("ME").sum()
mom = monthly.pct_change().mul(100).round(1)   # 环比 %

# 异常值：用 IQR 判断（比直接看 max 更稳）
q1, q3 = df["amount"].quantile([0.25, 0.75])
iqr = q3 - q1
outliers = df[(df["amount"] < q1 - 1.5 * iqr) | (df["amount"] > q3 + 1.5 * iqr)]

# 缺失与重复
missing = df.isna().sum().sort_values(ascending=False)
dupes = df.duplicated().sum()
```

常见判断顺序：**规模（多少行/多少总额）→ 结构（分组占比）→ 变化（趋势/环比）→ 异常（极端值与缺失）**。不要一上来就套复杂模型，先把这四步说清楚通常就够了。

## 可视化

用图表佐证关键结论，而不是每列都画。把图**保存到 `/workspace/`**，在回答里说明文件路径，让用户自己打开——不要依赖预置的静态示例图。

```python
import matplotlib
matplotlib.use("Agg")            # 无显示环境必须有
import matplotlib.pyplot as plt
import seaborn as sns

sns.set_theme(style="whitegrid")
plt.rcParams["font.sans-serif"] = ["WenQuanYi Micro Hei"]  # 环境预装的中文字体
plt.rcParams["axes.unicode_minus"] = False                  # 正常显示负号

fig, ax = plt.subplots(figsize=(8, 4.5))
sns.barplot(data=summary.reset_index(), x="category", y="total", ax=ax)
ax.set_title("各分类总额")
ax.set_xlabel("")
plt.tight_layout()
plt.savefig("/workspace/summary_by_category.png", dpi=150)
```

- 条形图看对比、折线看趋势、散点看相关、箱线看分布与异常。
- 交互式图可用 `plotly.express`，`fig.write_html("/workspace/chart.html")`。
- 文件名用英文/拼音，避免中文路径问题；生成后确认文件确实存在再回复。

## 产出结论

- **结论先行**：第一句话直接回答用户的问题（「3 月销售额最高，环比 +18%」），再展开依据。
- **数字说话**：给出关键数值、单位、口径（是总额还是均值？含不含某类？），而不是只描述图表长什么样。
- **交代假设与局限**：数据时间范围、缺失/异常如何处理、是否存在样本偏差，都要说一句。
- **可复现**：贴出关键代码，并告知产出的文件路径（`/workspace/result.csv`、`/workspace/chart.png`）。
