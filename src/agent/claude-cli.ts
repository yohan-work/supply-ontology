/** Runs Sonnet through the logged-in Claude Code CLI, so no API key is used. Local, single-user use only. */
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { z } from "zod";

export interface LlmResult<T> { value: T; tokens: number; latencyMs: number }
export async function askClaude<T>(opts: { system: string; prompt: string; schema: z.ZodType<T>; model?: string; timeoutMs?: number }): Promise<LlmResult<T>> {
  const model = opts.model ?? process.env.AGENT_MODEL ?? "claude-sonnet-5-6";
  const json = z.toJSONSchema(opts.schema) as Record<string, unknown>; delete json.$schema;
  const args = ["-p", "--model", model, "--output-format", "json", "--tools", "", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config",
    "--system-prompt", opts.system, "--json-schema", JSON.stringify(json)];
  // Drop API credentials so the CLI can only bill the subscription login.
  const env = { ...process.env }; delete env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_AUTH_TOKEN;
  const started = Date.now();
  for (let attempt = 0; ; attempt++) {
    try {
      const out = await new Promise<string>((resolve, reject) => {
        const p = spawn("claude", args, { cwd: tmpdir(), env, stdio: ["pipe", "pipe", "pipe"] });
        let so = "", se = "";
        const timer = setTimeout(() => { p.kill(); reject(new Error("Claude CLI timed out")); }, opts.timeoutMs ?? 90_000);
        p.stdout.on("data", (d) => (so += d)); p.stderr.on("data", (d) => (se += d));
        p.on("error", (e) => { clearTimeout(timer); reject(e); });
        p.on("close", (c) => { clearTimeout(timer); if (c === 0) resolve(so); else reject(new Error(`Claude CLI exit ${c}: ${(se || so).slice(0, 300)}`)); });
        p.stdin.end(opts.prompt);
      });
      const r = JSON.parse(out) as { is_error?: boolean; result?: string; structured_output?: unknown; usage?: Record<string, number> };
      if (r.is_error) throw new Error(r.result ?? "Claude CLI error");
      const value = opts.schema.parse(r.structured_output ?? JSON.parse(r.result ?? "null"));
      const u = r.usage ?? {};
      return { value, latencyMs: Date.now() - started, tokens: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) };
    } catch (err) { if (attempt >= 1) throw err; }
  }
}
export async function pooled<T, R>(items: T[], size: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]!, i); } }));
  return out;
}
