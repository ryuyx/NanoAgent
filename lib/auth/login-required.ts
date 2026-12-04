export type LoginRedirect =
  | { kind: "external"; url: string }
  | { kind: "internal"; url: string };

/**
 * Where an unauthenticated visitor should be sent. The IAM backend is optional:
 * only when `SSO_IAM_BASE_URL` is configured does an external login page exist.
 * Otherwise we point at the in-app admin login page, and guests keep working
 * without logging in at all.
 */
export function resolveLoginRedirect(): LoginRedirect {
  if (process.env.SSO_IAM_BASE_URL) {
    return {
      kind: "external",
      url: process.env.EXTERNAL_LOGIN_URL ?? "/login",
    };
  }
  return { kind: "internal", url: "/login" };
}

// 跳转外部登录页前先展示一个中转提示页，告知用户未登录并支持手动跳转。
// 视觉风格与项目设计系统保持一致（参考 quick-start.html / alert-dialog.tsx）。
export function renderLoginRequired(): Response {
  const redirect = resolveLoginRedirect();
  const isExternal = redirect.kind === "external";
  const target = redirect.url;
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${isExternal ? `<meta http-equiv="refresh" content="10; url=${target}">` : ""}
<title>未登录 · AI 数据助手</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
  *,*::before,*::after{margin:0;padding:0;box-sizing:border-box}

  :root{
    --bg:#F8FAFC;
    --surface:#FFFFFF;
    --surface-alt:#F1F5F9;
    --border:#E2E8F0;
    --border-strong:#CBD5E1;
    --ink:#0F172A;
    --text:#1E293B;
    --text-soft:#475569;
    --text-dim:#94A3B8;
    --blue:#2563EB;
    --blue-dark:#1D4ED8;
    --amber:#D97706;
    --font-display:'Plus Jakarta Sans',system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,"PingFang SC","Microsoft YaHei",sans-serif;
    --font-mono:'DM Mono','SF Mono',ui-monospace,monospace;
  }

  html{scroll-behavior:smooth}
  body{
    background:var(--bg);color:var(--text);
    font-family:var(--font-display);line-height:1.7;
    overflow-x:hidden;min-height:100dvh;
    display:flex;align-items:center;justify-content:center;padding:1.5rem;
  }
  ::selection{background:rgba(37,99,235,.12);color:var(--ink)}

  .card{
    background:var(--surface);
    border:1px solid var(--border);
    border-radius:16px;
    box-shadow:0 10px 30px -12px rgba(15,23,42,.12);
    max-width:560px;width:100%;
    padding:2rem 2rem 1.75rem;
    text-align:center;
    animation:fade-up .35s cubic-bezier(.16,1,.3,1) both;
  }

  .media{
    width:64px;height:64px;margin:0 auto 1rem;
    border-radius:50%;
    background:var(--surface-alt);
    display:flex;align-items:center;justify-content:center;
    color:var(--amber);
  }
  .media svg{width:32px;height:32px}

  h1{
    font-size:1.125rem;font-weight:500;letter-spacing:-.01em;
    color:var(--ink);line-height:1.2;
  }
  .desc{
    margin-top:.5rem;
    font-size:.875rem;color:var(--text-soft);
    line-height:1.6;text-wrap:balance;
  }

  .guide{
    margin-top:1.25rem;
    border:1px solid var(--border);
    border-radius:12px;
    overflow:hidden;
    background:var(--surface-alt);
  }
  .guide-caption{
    padding:.5rem .75rem;
    font-size:.7rem;color:var(--text-dim);
    text-align:center;
    background:var(--surface);
    border-top:1px solid var(--border);
  }

  .actions{
    margin-top:1.5rem;
    display:flex;justify-content:center;
  }
  .btn{
    display:inline-flex;align-items:center;gap:.4rem;
    padding:.625rem 1.25rem;
    background:var(--blue);color:#FFFFFF;
    border-radius:10px;text-decoration:none;
    font-size:.875rem;font-weight:600;
    transition:background .15s;
  }
  .btn:hover{background:var(--blue-dark)}
  .btn svg{width:14px;height:14px}

  .countdown{
    margin-top:1rem;
    font-size:.75rem;color:var(--text-dim);
    display:flex;align-items:center;justify-content:center;gap:.25rem;
  }
  .countdown strong{
    color:var(--text-soft);font-variant-numeric:tabular-nums;
    font-family:var(--font-mono);font-weight:500;
    min-width:1ch;display:inline-block;
  }

  @keyframes fade-up{
    from{opacity:0;transform:translateY(8px)}
    to{opacity:1;transform:translateY(0)}
  }

  @media (prefers-color-scheme: dark){
    :root{
      --bg:#0B1220;
      --surface:#1A2233;
      --surface-alt:#111827;
      --border:#2A3447;
      --border-strong:#3B4660;
      --ink:#F1F5F9;
      --text:#E2E8F0;
      --text-soft:#94A3B8;
      --text-dim:#64748B;
      --blue:#3B82F6;
      --blue-dark:#2563EB;
      --amber:#F59E0B;
    }
    .card{box-shadow:0 10px 30px -12px rgba(0,0,0,.5)}
    ::selection{background:rgba(59,130,246,.2);color:var(--ink)}
  }
</style>
</head>
<body>
  <main class="card" role="alertdialog" aria-labelledby="title" aria-describedby="desc">
    <div class="media" aria-hidden="true">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="11" width="18" height="11" rx="2"/>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
      </svg>
    </div>
    <h1 id="title">未登录</h1>
    <p id="desc" class="desc">${
      isExternal
        ? "访问该页面需要先登录，即将为您跳转到登录页面。"
        : "游客体验额度申请过于频繁，或本部署未开放外部登录。"
    }</p>
    <div class="actions">
      <a class="btn" href="${target}">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
          <polyline points="10 17 15 12 10 7"/>
          <line x1="15" y1="12" x2="3" y2="12"/>
        </svg>
        ${isExternal ? "立即登录" : "前往登录页"}
      </a>
    </div>
    ${
      isExternal
        ? '<p class="countdown"><strong id="sec">10</strong>&nbsp;秒后自动跳转…</p>'
        : ""
    }
  </main>
  ${
    isExternal
      ? `<script>
    (function(){
      var s=10,el=document.getElementById("sec");
      var t=setInterval(function(){
        s--; if(el) el.textContent=s;
        if(s<=0){clearInterval(t);window.location.href="${target}";}
      },1000);
    })();
  </script>`
      : ""
  }
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
