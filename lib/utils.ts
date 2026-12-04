import type {
  UIMessage,
  UIMessagePart,
} from 'ai';
import { type ClassValue, clsx } from 'clsx';
import { formatISO } from 'date-fns';
import { twMerge } from 'tailwind-merge';
import type { DBMessage, Document } from '@/lib/db/schema';
import { ChatbotError, type ErrorCode } from './errors';
import type { ChatMessage, ChatTools, CustomUIDataTypes } from './types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const fetcher = async (url: string) => {
  const response = await fetch(url);

  if (!response.ok) {
    const { code, cause } = await response.json();
    throw new ChatbotError(code as ErrorCode, cause);
  }

  return response.json();
};

export async function fetchWithErrorHandlers(
  input: RequestInfo | URL,
  init?: RequestInit,
) {
  try {
    const response = await fetch(input, init);

    if (!response.ok) {
      const { code, cause } = await response.json();
      throw new ChatbotError(code as ErrorCode, cause);
    }

    return response;
  } catch (error: unknown) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new ChatbotError('offline:chat');
    }

    throw error;
  }
}

export function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getDocumentTimestampByIndex(
  documents: Document[],
  index: number,
) {
  if (!documents) { return new Date(); }
  if (index > documents.length) { return new Date(); }

  return documents[index].createdAt;
}

export function sanitizeText(text: string) {
  return text
    .replace('<has_function_call>', '')
    .replace(
      /\[\^(\d+)\^?\]/g,
      '<sup class="citation-badge">$1</sup>'
    );
}

/**
 * Field names that are expected to always hold an array in persisted tool parts.
 * A model/gateway occasionally persisted one of these as a JSON-array *string*
 * instead of an array (e.g. a `tool-question` part whose `input.questions` was
 * stored as a stringified JSON array), which crashed React render with
 * `(... ?? []).map is not a function`. Normalizing only these names keeps real
 * text fields (e.g. sandbox stdout `output.output`) untouched.
 */
const ARRAY_FIELD_NAMES = new Set([
  'questions',
  'options',
  'records',
  'filteredOutRecords',
  'mergedRecords',
  'webResults',
  'results',
  'todos',
  'imageUrls',
]);

/**
 * Recursively coerce any field whose name is a known-array name back into an
 * array when it was persisted as a stringified JSON array. Safe to run against
 * an entire part: keys that aren't array fields, and values that are already
 * arrays, pass through untouched. Runs in place and returns the (possibly
 * mutated) value.
 */
function normalizeArrayFields(value: unknown): unknown {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = normalizeArrayFields(value[i]);
    }
    return value;
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (ARRAY_FIELD_NAMES.has(key) && typeof obj[key] === 'string') {
        try {
          const parsed = JSON.parse(obj[key] as string);
          if (Array.isArray(parsed)) {
            obj[key] = normalizeArrayFields(parsed);
            continue;
          }
        } catch {
          // not a JSON array string — leave as-is
        }
      }
      obj[key] = normalizeArrayFields(obj[key]);
    }
    return obj;
  }
  return value;
}

export function convertToUIMessages(messages: DBMessage[]): ChatMessage[] {
  return messages.map((message) => {
    const rawParts = message.parts as unknown[];
    // 集中兜底：把历史消息里被误存成 JSON 字符串的数组字段（如 tool-question
    // 的 input.questions）统一还原为数组，避免渲染层 `.map` 崩溃。这是一处
    // 修复、所有组件自动受益，组件内不再需要各自的 asArray 兜底。
    const parts = rawParts.map((part) => {
      if (part !== null && typeof part === 'object') {
        return normalizeArrayFields(part);
      }
      return part;
    });
    return {
      id: message.id,
      role: message.role as 'user' | 'assistant' | 'system',
      parts: parts as UIMessagePart<CustomUIDataTypes, ChatTools>[],
      metadata: {
        createdAt: formatISO(message.createdAt),
      },
    };
  });
}

export function getTextFromMessage(message: ChatMessage | UIMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => (part as { type: 'text'; text: string}).text)
    .join('');
}
