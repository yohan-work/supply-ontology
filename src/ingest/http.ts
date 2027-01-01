import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let gate: Promise<unknown> = Promise.resolve();

/** At most two request starts per second, three retries with exponential backoff. */
export async function download(url: string, file: string): Promise<{ bytes: Buffer; hash: string }> {
  for (let attempt = 0; ; attempt++) {
    const turn = gate; gate = turn.then(() => sleep(500)); await turn;
    try {
      const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; data-ingest)", accept: "*/*" }, signal: AbortSignal.timeout(90_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes);
      return { bytes, hash: sha256(bytes) };
    } catch (err) {
      if (attempt >= 3) throw err;
      await sleep(1000 * 2 ** attempt);
    }
  }
}
export function htmlToText(html: string): string {
  return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
