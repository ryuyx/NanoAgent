const AVATAR_BASE_URL = process.env.NEXT_PUBLIC_BPM_AVATAR_BASE_URL ?? "";

/**
 * 根据工号拼接头像 URL。
 * 未配置头像服务（AVATAR_BASE_URL 为空）或工号为空时返回 null，不显示真实头像。
 */
export function getAvatarUrl(workNumber?: string | null): string | null {
  if (!AVATAR_BASE_URL || !workNumber || workNumber.trim().length === 0) {
    return null;
  }

  const trimmed = workNumber.trim();
  return `${AVATAR_BASE_URL.replace(/\/+$/, "")}/${encodeURIComponent(trimmed)}.jpg`;
}
