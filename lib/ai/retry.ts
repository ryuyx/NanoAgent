// LLM 请求退避重试配置与工具函数。
//
// 主对话流本应使用 AI SDK 内置 maxRetries 的指数退避，但 SDK 的重试发生在
// 内部，前端无法感知，也无法在最终失败时提供明确的"重试中/已失败"状态。
// 因此这里把重试循环显式拉出来：禁用 SDK 内部重试（maxRetries: 0），由
// route.ts 手写循环，在每次重试前向 data stream 写入一条 data-llm-retry
// UI part，前端据此渲染"正在重试 n/N…"。

import { APICallError } from "ai";

const DEFAULT_MAX_RETRIES = 2;
const INITIAL_DELAY_MS = 1000;
const BACKOFF_FACTOR = 2;

function parseMaxRetries(value: string | undefined): number {
  if (!value) {
    return DEFAULT_MAX_RETRIES;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return DEFAULT_MAX_RETRIES;
  }
  return parsed;
}

/** 传给 streamText 的 maxRetries。这里禁用 SDK 内部重试，由外层循环接管。配置项保留用于控制循环次数。 */
export const LLM_MAX_RETRIES = parseMaxRetries(process.env.AI_MAX_RETRIES);

export type RetryDecision = {
  retry: boolean;
  waitMs: number;
};

/**
 * 判断某次失败是否应该退避重试。
 * 仅对可重试的 API 调用错误（5xx / 429 等）重试；abort 与网关扣费
 * （credit card）错误立即终止，不做无用重试。
 */
export function shouldRetry(
  error: unknown,
  attempt: number
): RetryDecision {
  if (attempt >= LLM_MAX_RETRIES) {
    return { retry: false, waitMs: 0 };
  }

  if (
    error instanceof Error &&
    error.message?.includes(
      "AI Gateway requires a valid credit card on file to service requests"
    )
  ) {
    return { retry: false, waitMs: 0 };
  }

  if (APICallError.isInstance(error)) {
    // isRetryable 由 SDK 基于状态码判定（5xx、限流等）。
    if (error.isRetryable) {
      return { retry: true, waitMs: INITIAL_DELAY_MS * BACKOFF_FACTOR ** attempt };
    }
    return { retry: false, waitMs: 0 };
  }

  // 非标准错误：网络层抛出的普通 Error，默认不重试，交给最终错误处理。
  return { retry: false, waitMs: 0 };
}

export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(signal?.reason);
    };
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}