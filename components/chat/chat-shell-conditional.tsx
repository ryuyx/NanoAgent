"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { ChatShell } from "@/components/chat/shell";
import { ActiveChatProvider } from "@/hooks/use-active-chat";

export function ChatShellConditional() {
  const pathname = usePathname();

  if (pathname?.startsWith("/cases") || pathname?.startsWith("/quick-start")) {
    return null;
  }

  return (
    <Suspense fallback={<div className="flex h-dvh" />}>
      <ActiveChatProvider>
        <ChatShell />
      </ActiveChatProvider>
    </Suspense>
  );
}
