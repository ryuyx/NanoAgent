/**
 * End-to-end smoke test for the configured sandbox backend.
 *
 * Usage:
 *   E2B_API_KEY=... pnpm sandbox:smoke
 *
 * Exercises the real backend through the provider contract:
 *   create → bootstrap dirs → python → binary round-trip → CJK matplotlib plot
 * Every step is timed; the first failure exits non-zero.
 */
import { e2bProvider } from "../lib/sandbox/e2b";
import { getOpensandboxProvider } from "../lib/sandbox/opensandbox";
import type { SandboxInstance, SandboxProvider } from "../lib/sandbox/provider";
import { resolveProviderId } from "../lib/sandbox/provider-select";

let failures = 0;

async function step<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  const t0 = Date.now();
  try {
    const value = await fn();
    console.log(`  ok   ${name} (${Date.now() - t0} ms)`);
    return value;
  } catch (err) {
    failures += 1;
    console.log(`  FAIL ${name} (${Date.now() - t0} ms)`);
    console.log(`       ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

async function resolveProvider(): Promise<SandboxProvider> {
  const id = resolveProviderId();
  console.log(`Provider: ${id}`);
  return id === "opensandbox" ? getOpensandboxProvider() : e2bProvider;
}

async function main() {
  const provider = await resolveProvider();
  if (!provider.isConfigured()) {
    console.error(
      `Provider "${provider.id}" is not configured. Set E2B_API_KEY (or OPENSANDBOX_DOMAIN).`
    );
    process.exit(1);
  }

  console.log("Creating sandbox ...");
  const createStart = Date.now();
  const instance = await provider.createSandbox("smoke-test");
  console.log(`  ok   create sandbox ${instance.id} (${Date.now() - createStart} ms)`);

  try {
    await runChecks(instance);
  } finally {
    await step("kill sandbox", () => instance.kill());
  }

  if (failures > 0) {
    console.error(`\n${failures} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll checks passed.");
}

async function runChecks(instance: SandboxInstance) {
  const env = await step("environment", async () => {
    const r = await instance.runCommand(
      "python --version && whoami && (sudo -n true && echo sudo-ok || echo sudo-missing)"
    );
    if (r.exitCode !== 0) throw new Error(r.stderr || "environment probe failed");
    console.log(`       ${r.stdout.trim().replace(/\n/g, " | ")}`);
    return r.stdout;
  });
  void env;

  await step("bootstrap /workspace", async () => {
    const r = await instance.runCommand(
      "(mkdir -p /workspace /skills && chown -R \"$(id -un)\":\"$(id -gn)\" /workspace /skills) 2>/dev/null " +
        "|| sudo -n sh -c 'mkdir -p /workspace /skills && chown -R user:user /workspace /skills'; " +
        "test -w /workspace && echo writable"
    );
    if (!r.stdout.includes("writable")) {
      throw new Error(r.stderr || "workspace not writable");
    }
  });

  await step("python print", async () => {
    const r = await instance.runCommand("python -c \"print(1 + 1)\"");
    if (r.exitCode !== 0 || !r.stdout.includes("2")) {
      throw new Error(r.stderr || `unexpected output: ${r.stdout}`);
    }
  });

  await step("non-zero exit becomes a result", async () => {
    const r = await instance.runCommand("exit 7");
    if (r.exitCode !== 7) {
      throw new Error(`expected exitCode 7, got ${r.exitCode}`);
    }
  });

  await step("binary round-trip", async () => {
    const bytes = Buffer.from([0x00, 0x01, 0x7f, 0x80, 0xff, 0x0a, 0x00]);
    const originalB64 = bytes.toString("base64");
    await instance.writeFiles([
      { path: "/workspace/smoke.bin", data: bytes },
    ]);
    const r = await instance.runCommand(
      "python -c \"import base64;print(base64.b64encode(open('/workspace/smoke.bin','rb').read()).decode())\""
    );
    if (r.stdout.trim() !== originalB64) {
      throw new Error(`binary mismatch: ${r.stdout.trim()} != ${originalB64}`);
    }
  });

  await step("CJK matplotlib plot", async () => {
    const install = await instance.runCommand(
      "pip install -q matplotlib 2>&1 | tail -2; " +
        "fc-list | grep -qi 'wqy-microhei' || sudo -n apt-get install -y -qq fonts-wqy-microhei 2>&1 | tail -2",
      { timeoutMs: 5 * 60 * 1000 }
    );
    void install;
    const script = [
      "import matplotlib",
      "matplotlib.use('Agg')",
      "import matplotlib.pyplot as plt",
      "plt.rcParams['font.sans-serif'] = ['WenQuanYi Micro Hei']",
      "plt.rcParams['axes.unicode_minus'] = False",
      "plt.plot([1, 2, 3], [4, 5, 6])",
      "plt.title('中文标题')",
      "plt.savefig('/workspace/smoke.png', dpi=60)",
      "print('saved')",
    ].join("\n");
    await instance.writeFiles([
      { path: "/workspace/smoke_plot.py", data: script },
    ]);
    const r = await instance.runCommand("cd /workspace && python smoke_plot.py", {
      timeoutMs: 5 * 60 * 1000,
    });
    if (r.exitCode !== 0 || !r.stdout.includes("saved")) {
      throw new Error(r.stderr || r.stdout);
    }
    const size = await instance.runCommand("stat -c %s /workspace/smoke.png");
    console.log(`       smoke.png = ${size.stdout.trim()} bytes`);
  });

  await step("command timeout is bounded", async () => {
    const t0 = Date.now();
    let threw = false;
    try {
      await instance.runCommand("sleep 30", { timeoutMs: 1500 });
    } catch {
      threw = true;
    }
    const elapsed = Date.now() - t0;
    if (!threw) throw new Error("expected a timeout error");
    if (elapsed > 15_000) throw new Error(`timeout took ${elapsed} ms`);
  });

}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
