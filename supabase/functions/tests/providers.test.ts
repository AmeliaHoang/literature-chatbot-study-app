import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { makeProvider } from "../_shared/providers.ts";

function stubFetch(answers: { status: number; body: unknown }[]) {
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = ((url: string) => {
    calls.push(String(url));
    const a = answers.shift() ?? { status: 500, body: {} };
    return Promise.resolve(new Response(JSON.stringify(a.body), { status: a.status }));
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = original) };
}
const ok = (text: string) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] } });
const busy = { status: 503, body: { error: { code: 503, message: "This model is currently experiencing high demand.", status: "UNAVAILABLE" } } };

Deno.env.set("GOOGLE_API_KEY", "test-key");

Deno.test("Gemini: a busy answer is retried after a short wait", async () => {
  const f = stubFetch([busy, ok("Hint")]);
  try {
    const call = makeProvider({ provider: "google", model: "main-model", params: {} });
    const r = await call("sys", [{ role: "user", content: "hi" }]);
    assertEquals(r.text, "Hint");
    assertEquals(f.calls.length, 2);
  } finally { f.restore(); }
});

Deno.test("Gemini: when the main model stays busy, the backup model is used", async () => {
  const f = stubFetch([busy, busy, busy, ok("From backup")]);
  try {
    const call = makeProvider({ provider: "google", model: "main-model", params: { fallback_model: "backup-model" } });
    const r = await call("sys", [{ role: "user", content: "hi" }]);
    assertEquals(r.text, "From backup");
    assert(f.calls[3].includes("/models/backup-model:generateContent"));
  } finally { f.restore(); }
});

Deno.test("Gemini: a wrong key is not retried and names the problem", async () => {
  const f = stubFetch([{ status: 400, body: { error: { message: "API key not valid" } } }]);
  try {
    const call = makeProvider({ provider: "google", model: "main-model", params: { fallback_model: "backup-model" } });
    await assertRejects(() => call("sys", [{ role: "user", content: "hi" }]), Error, "API key not valid");
    assertEquals(f.calls.length, 1);
  } finally { f.restore(); }
});
