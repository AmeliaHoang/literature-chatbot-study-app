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
Deno.env.set("COMPAT_API_KEY", "test-key-2");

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

const groqOk = (text: string) => ({ status: 200, body: { choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 3 } } });
const withGroq = {
  provider: "google", model: "main-model",
  params: { fallback: { provider: "openai_compatible", model: "openai/gpt-oss-120b", base_url: "https://api.groq.com/openai/v1" } },
};

Deno.test("Gemini answers: the reply is tagged with Gemini and the backup is not called", async () => {
  const f = stubFetch([ok("From Gemini")]);
  try {
    const r = await makeProvider(withGroq)("sys", [{ role: "user", content: "hi" }]);
    assertEquals([r.text, r.provider, r.model], ["From Gemini", "google", "main-model"]);
    assertEquals(f.calls.length, 1);
  } finally { f.restore(); }
});

Deno.test("Gemini stays busy: Groq answers and the reply names Groq's model", async () => {
  const f = stubFetch([busy, busy, busy, groqOk("From Groq")]);
  try {
    const r = await makeProvider(withGroq)("sys", [{ role: "user", content: "hi" }]);
    assertEquals([r.text, r.provider, r.model], ["From Groq", "openai_compatible", "openai/gpt-oss-120b"]);
    assertEquals(f.calls[3], "https://api.groq.com/openai/v1/chat/completions");
  } finally { f.restore(); }
});

Deno.test("a missing main key also moves to the backup", async () => {
  const f = stubFetch([groqOk("From Groq")]);
  try {
    const cfg = { ...withGroq, params: { ...withGroq.params, api_key_secret: "LLM_NOT_SET" } };
    const r = await makeProvider(cfg)("sys", [{ role: "user", content: "hi" }]);
    assertEquals(r.provider, "openai_compatible");
  } finally { f.restore(); }
});

Deno.test("when both fail, the error names both providers", async () => {
  const f = stubFetch([busy, busy, busy, { status: 401, body: { error: { message: "Invalid API Key" } } }]);
  try {
    await assertRejects(() => makeProvider(withGroq)("sys", [{ role: "user", content: "hi" }]), Error, "backup openai_compatible");
  } finally { f.restore(); }
});

Deno.test("Gemini times out: Groq answers", async () => {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = ((url: string) => {
    calls.push(String(url));
    if (String(url).includes("generativelanguage")) return Promise.reject(new DOMException("Signal timed out.", "TimeoutError"));
    return Promise.resolve(new Response(JSON.stringify(groqOk("From Groq").body), { status: 200 }));
  }) as typeof fetch;
  try {
    const r = await makeProvider(withGroq)("sys", [{ role: "user", content: "hi" }]);
    assertEquals([r.text, r.provider], ["From Groq", "openai_compatible"]);
    assertEquals(calls.length, 2);
  } finally { globalThis.fetch = original; }
});
