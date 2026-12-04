"use client";

import { BookOpenIcon, ShieldIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { href: "/admin/roles", icon: ShieldIcon, label: "角色" },
  { href: "/admin/users", icon: UsersIcon, label: "用户" },
  { href: "/admin/cases", icon: BookOpenIcon, label: "案例库" },
] as const;

export function AdminSectionNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="管理分区"
      className="inline-flex w-fit gap-1 rounded-xl border border-border bg-muted/30 p-1"
    >
      {SECTIONS.map(({ href, icon: Icon, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            }`}
            href={href}
            key={href}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
