// 进行中生成任务的进程内注册表：chatId → AbortController。
//
// 背景：chat 路由把"客户端断开"与"生成终止"解耦（断开后 LLM 后台继续跑完
// 并整体落库），因此 stop 按钮不能再依赖"断开连接"来中止生成，必须显式
// 走 POST /api/chat/stop，由本注册表找到对应的 AbortController 触发 abort。
//
// 已知边界：
// - 仅作用于单个 Next.js 服务进程（自部署单实例场景）。多实例部署时 stop
//   需要通过 Redis pub/sub 广播到持有该生成的实例。
// - 条目在生成收尾（execute 的 finally）时移除；进程重启后注册表自然清空，
//   残留的后台生成随进程消失（resumable-stream 缓冲同理，断线续传失效但
//   不影响最终落库）。

const registry = new Map<string, AbortController>();

export function registerGeneration(
  chatId: string,
  controller: AbortController
): void {
  registry.set(chatId, controller);
}

export function unregisterGeneration(chatId: string): void {
  registry.delete(chatId);
}

/**
 * 中止指定会话的进行中生成。返回是否找到了进行中的任务
 * （false = 生成已结束或不在本进程内，调用方按幂等处理）。
 */
export function abortGeneration(chatId: string): boolean {
  const controller = registry.get(chatId);
  if (!controller) {
    return false;
  }
  controller.abort();
  registry.delete(chatId);
  return true;
}
