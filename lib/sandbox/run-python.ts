import { sandboxManager } from "./index";

// ============================================================================
// 配置常量
// ============================================================================

const MAX_CODE_BYTES = 100_000;

export type PythonOutput = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  securityBlocked?: boolean;
  securityViolations?: string[];
  aborted?: boolean;
};

/**
 * Run Python code in the chat workspace via the configured sandbox backend.
 * Returns stdout, stderr, exit code, and a timedOut flag.
 */
export async function runPython(
  code: string,
  chatId?: string,
  options?: {
    skipSecurityCheck?: boolean;
    allowedModules?: string[];
    signal?: AbortSignal;
  }
): Promise<PythonOutput> {
  if (Buffer.byteLength(code, "utf8") > MAX_CODE_BYTES) {
    return {
      stdout: "",
      stderr: "Code too large (> 100 KB)",
      exitCode: 1,
      timedOut: false,
    };
  }

  if (options?.signal?.aborted) {
    return {
      stdout: "",
      stderr: "[Execution aborted by user]",
      exitCode: 1,
      timedOut: false,
      aborted: true,
    };
  }

  try {
    const result = await sandboxManager.runPython(chatId ?? "default", code);
    return {
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      timedOut: false,
      aborted: false,
    };
  } catch (error) {
    return {
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error),
      exitCode: 1,
      timedOut: false,
      aborted: false,
    };
  }
}

/**
 * Run Python code with Excel-specific security configuration
 */
export function runPythonForExcel(
  code: string,
  chatId?: string,
  signal?: AbortSignal
): Promise<PythonOutput> {
  return runPython(code, chatId, {
    allowedModules: [
      "pandas",
      "numpy",
      "matplotlib",
      "matplotlib.pyplot",
      "seaborn",
      "plotly",
      "plotly.express",
      "plotly.graph_objects",
      "plotly.subplots",
      "openpyxl",
      "xlrd",
      "xlwt",
      "json",
      "base64",
      "io",
      "os",
      "sys",
      "math",
      "re",
      "datetime",
    ],
    signal,
  });
}
