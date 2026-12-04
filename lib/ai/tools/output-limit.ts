const DEFAULT_MAX_TOOL_OUTPUT_CHARS = 20_000;

type LimitedText = {
  text: string;
  truncated: boolean;
  originalLength: number;
};

export function limitToolOutput(
  text: string,
  maxChars = DEFAULT_MAX_TOOL_OUTPUT_CHARS
): LimitedText {
  if (text.length <= maxChars) {
    return { text, truncated: false, originalLength: text.length };
  }

  const omittedChars = text.length - maxChars;
  return {
    text:
      text.slice(0, maxChars) +
      `\n\n[输出已截断：原始长度 ${text.length} 字符，省略 ${omittedChars} 字符。请改用字段裁剪、过滤、分页或把完整结果写入文件后按需读取。]`,
    truncated: true,
    originalLength: text.length,
  };
}