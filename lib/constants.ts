import { generateDummyPassword } from "./db/utils";

export const isProductionEnvironment = process.env.NODE_ENV === "production";
export const isDevelopmentEnvironment = process.env.NODE_ENV === "development";
export const isTestEnvironment = Boolean(
  process.env.PLAYWRIGHT_TEST_BASE_URL ||
    process.env.PLAYWRIGHT ||
    process.env.CI_PLAYWRIGHT
);

export const DUMMY_PASSWORD = generateDummyPassword();

export const suggestions = [
  "分析这份销售数据的月度趋势并给出结论",
  "找出库存周转最慢的 10 个 SKU",
  "把这批数据做成可视化图表并生成 HTML 报告",
  "对比两个时间段的营收差异，找出主要驱动因素",
];
