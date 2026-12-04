"use client";

import {
  BookOpenIcon,
  ChevronUp,
  LogInIcon,
  MoonIcon,
  ShieldIcon,
  SunIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { User } from "next-auth";
import { useSession } from "next-auth/react";
import { useTheme } from "next-themes";
import { useCallback, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { getAvatarUrl } from "@/lib/avatar";
import { LoaderIcon } from "./icons";

function emailToHue(email: string): number {
  let hash = 0;
  for (const char of email) {
    hash = char.charCodeAt(0) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % 360;
}

export function SidebarUserNav({
  user,
  isAdmin,
}: {
  user: User;
  isAdmin: boolean;
}) {
  const { data, status } = useSession();
  const { setTheme, resolvedTheme } = useTheme();
  const pathname = usePathname();
  const [imgError, setImgError] = useState(false);

  const avatarUrl = getAvatarUrl(data?.user?.workNumber);

  const handleImgError = useCallback(() => setImgError(true), []);

  const avatarContent =
    !imgError && avatarUrl ? (
      <img
        alt=""
        className="size-5 shrink-0 rounded-full object-cover ring-1 ring-sidebar-border/50"
        onError={handleImgError}
        referrerPolicy="no-referrer"
        src={avatarUrl}
      />
    ) : (
      <div
        className="size-5 shrink-0 rounded-full ring-1 ring-sidebar-border/50"
        style={{
          background: `linear-gradient(135deg, oklch(0.35 0.08 ${emailToHue(user.email ?? "")}), oklch(0.25 0.05 ${emailToHue(user.email ?? "") + 40}))`,
        }}
      />
    );

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {status === "loading" ? (
              <SidebarMenuButton className="h-10 justify-between rounded-lg bg-transparent text-sidebar-foreground/50 transition-colors duration-150 data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
                <div className="flex flex-row items-center gap-2">
                  <div className="size-6 animate-pulse rounded-full bg-sidebar-foreground/10" />
                  <span className="animate-pulse rounded-md bg-sidebar-foreground/10 text-transparent text-[13px]">
                    Loading...
                  </span>
                </div>
                <div className="animate-spin text-sidebar-foreground/50">
                  <LoaderIcon />
                </div>
              </SidebarMenuButton>
            ) : (
              <SidebarMenuButton
                className="h-8 px-2 rounded-lg bg-transparent text-sidebar-foreground/70 transition-colors duration-150 hover:text-sidebar-foreground data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                data-testid="user-nav-button"
              >
                {avatarContent}
                <span className="truncate text-[13px]" data-testid="user-email">
                  {data?.user?.isGuest ? "游客" : (user.name ?? user.email)}
                </span>
                <ChevronUp className="ml-auto size-3.5 text-sidebar-foreground/50" />
              </SidebarMenuButton>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-popper-anchor-width) rounded-lg border border-border/60 bg-card/95 backdrop-blur-xl shadow-[var(--shadow-float)]"
            data-testid="user-nav-menu"
            side="top"
          >
            <DropdownMenuItem
              asChild
              className="cursor-pointer text-[13px]"
              data-testid="user-nav-item-quick-start"
            >
              <Link href="/quick-start">
                <BookOpenIcon className="size-4" />
                快速开始
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              asChild
              className="cursor-pointer text-[13px]"
              data-testid="user-nav-item-login"
            >
              <Link href="/login">
                <LogInIcon className="size-4" />
                {data?.user?.isGuest ? "管理员登录" : "切换账号"}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="cursor-pointer text-[13px]"
              data-testid="user-nav-item-theme"
              onSelect={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
            >
              {resolvedTheme === "light" ? (
                <MoonIcon className="size-4" />
              ) : (
                <SunIcon className="size-4" />
              )}
              {resolvedTheme === "light" ? "切换深色模式" : "切换浅色模式"}
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuItem
                asChild
                className="cursor-pointer text-[13px]"
                data-testid="user-nav-item-admin"
              >
                <Link
                  className={
                    pathname?.startsWith("/admin") ? "bg-sidebar-accent" : ""
                  }
                  href="/admin/roles"
                >
                  <ShieldIcon className="size-4" />
                  管理后台
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
