import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AdminSectionNav } from "@/components/admin/admin-section-nav";
import { requirePlatformAdmin } from "@/lib/auth/admin";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh w-full flex-col bg-background">
      <Suspense
        fallback={
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
            <div className="h-5 w-24 animate-pulse rounded bg-muted" />
            <div className="h-24 w-full max-w-sm animate-pulse rounded bg-muted" />
            <div className="flex-1 animate-pulse rounded-xl border border-border bg-card" />
          </div>
        }
      >
        <AdminContent>{children}</AdminContent>
      </Suspense>
    </div>
  );
}

async function AdminContent({ children }: { children: React.ReactNode }) {
  // Server-side guard: throws 403 if the visitor is not a platform admin.
  await requirePlatformAdmin();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
      <Link
        className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        href="/"
      >
        <ArrowLeftIcon className="size-4" />
        返回对话
      </Link>

      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <span className="font-mono text-xs tracking-[0.25em] text-muted-foreground uppercase">
            管理后台
          </span>
          <h1 className="mt-1.5 font-bold text-2xl tracking-tight">管理后台</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            管理角色权限、用户绑定关系，以及案例库动态案例
          </p>
        </div>
        <AdminSectionNav />
      </div>

      {children}
    </div>
  );
}
