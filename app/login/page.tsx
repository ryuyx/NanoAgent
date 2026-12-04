import { isLocalAdminEnabled } from "@/lib/auth/local-admin";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  if (!isLocalAdminEnabled()) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-3 px-6">
        <h1 className="font-medium text-lg">管理员登录</h1>
        <p className="text-muted-foreground text-sm">
          本部署未开放管理登录。请配置 ADMIN_EMAIL 与
          ADMIN_PASSWORD（或 ADMIN_PASSWORD_HASH）后重启。
        </p>
      </main>
    );
  }
  return <LoginForm />;
}
