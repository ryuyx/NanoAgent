import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export type LogLevel = "debug" | "info" | "warn" | "error";

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  module: string;
  message: string;
  data?: unknown;
}

/**
 * 格式化日期为本地时间字符串 (中国时区)
 * 格式: YYYY-MM-DD HH:mm:ss.SSS
 */
function formatLocalTime(date: Date = new Date()): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  const milliseconds = date.getMilliseconds().toString().padStart(3, "0");

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${milliseconds}`;
}

/**
 * 获取日志文件名 (基于本地日期)
 */
function getLogFilename(): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());

  return `app-${year}-${month}-${day}.log`;
}

class Logger {
  private logDir: string;
  private currentLogFile: string;

  constructor() {
    this.logDir = path.join(process.cwd(), "logs");
    this.currentLogFile = path.join(this.logDir, getLogFilename());
  }

  private async ensureLogDir() {
    await mkdir(this.logDir, { recursive: true });
  }

  private formatLogEntry(entry: LogEntry): string {
    const dataStr = entry.data ? ` | Data: ${JSON.stringify(entry.data)}` : "";
    return `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.module}] ${entry.message}${dataStr}\n`;
  }

  async log(level: LogLevel, module: string, message: string, data?: unknown) {
    const entry: LogEntry = {
      timestamp: formatLocalTime(),
      level,
      module,
      message,
      data,
    };

    const logLine = this.formatLogEntry(entry);

    // 控制台输出
    console.log(logLine.trim());

    // 写入文件
    try {
      await this.ensureLogDir();
      await appendFile(this.currentLogFile, logLine, "utf-8");
    } catch (error) {
      console.error("Failed to write log file:", error);
    }
  }

  debug(module: string, message: string, data?: unknown) {
    return this.log("debug", module, message, data);
  }

  info(module: string, message: string, data?: unknown) {
    return this.log("info", module, message, data);
  }

  warn(module: string, message: string, data?: unknown) {
    return this.log("warn", module, message, data);
  }

  error(module: string, message: string, data?: unknown) {
    return this.log("error", module, message, data);
  }
}

export const logger = new Logger();
