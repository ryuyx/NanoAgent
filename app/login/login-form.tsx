"use client";

import { signIn } from "next-auth/react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Local administrator sign-in. The credentials are checked server-side against
// ADMIN_EMAIL / ADMIN_PASSWORD(_HASH); this form only carries them there.
export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const result = await signIn("local", {
      email,
      password,
      redirect: false,
    });

    if (result?.error) {
      setError("账号或密码不正确。");
      setPending(false);
      return;
    }

    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    window.location.href = `${base}/admin`;
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6">
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1">
          <h1 className="font-medium text-lg">管理员登录</h1>
          <p className="text-muted-foreground text-sm">
            使用本部署配置的管理员账号登录。
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">邮箱</Label>
          <Input
            autoComplete="username"
            id="email"
            onChange={(e) => setEmail(e.target.value)}
            required
            type="email"
            value={email}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">密码</Label>
          <Input
            autoComplete="current-password"
            id="password"
            onChange={(e) => setPassword(e.target.value)}
            required
            type="password"
            value={password}
          />
        </div>

        {error ? (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        ) : null}

        <Button className="w-full" disabled={pending} type="submit">
          {pending ? "登录中…" : "登录"}
        </Button>
      </form>
    </main>
  );
}
