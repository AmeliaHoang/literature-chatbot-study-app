// Provider adapters for the tutor service (Deno, Supabase Edge Functions).
// Every adapter has the same shape: system prompt + conversation in, text and
// token counts out. API keys are read from function secrets and never reach
// the browser. Switching provider is a change of tutor settings, not of code.

import Anthropic from "npm:@anthropic-ai/sdk@^1";
import type { CallModel, ChatMessage, ModelReply } from "./tutor_core.ts";
import { type MockContext, mockProvider } from "./mock_provider.ts";

export interface ProviderConfig {
  provider: string;
  model: string;
  params: Record<string, unknown>;
}

const DEFAULT_KEYS: Record<string, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  azure_openai: "AZURE_OPENAI_API_KEY",
  copilot_studio: "COPILOT_DIRECTLINE_SECRET",
  google: "GOOGLE_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  openai_compatible: "COMPAT_API_KEY",
};

function secret(cfg: ProviderConfig): string {
  // A tutor version may name another secret, but only one starting with LLM_,
  // so settings can never point at the database keys.
  const custom = typeof cfg.params.api_key_secret === "string" ? cfg.params.api_key_secret : null;
  const name = custom && /^LLM_[A-Z0-9_]+$/.test(custom) ? custom : DEFAULT_KEYS[cfg.provider];
  const value = name ? Deno.env.get(name) : undefined;
  if (!value) throw new Error(`Missing secret ${name} for provider ${cfg.provider}`);
  return value;
}

const num = (v: unknown, d: number) => (typeof v === "number" ? v : d);
/** How long to wait for one answer: params.timeout_ms, else 45 seconds. */
const timeoutOf = (cfg: ProviderConfig) => num(cfg.params.timeout_ms, 45000);
const withReminder = (system: string, reminder?: string) => (reminder ? `${system}\n\n${reminder}` : system);

/** Statuses that mean "busy or briefly down": worth waiting and trying again. */
const BUSY = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * POST JSON and parse the answer. When the provider says it is busy (429 or
 * 5xx), wait and try again, up to `waits.length` more times. A provider can
 * also be named in the error, so the log shows what it said.
 */
async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 45000, waits = [1500, 4000]) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    if (res.ok) return JSON.parse(text);
    if (BUSY.has(res.status) && attempt < waits.length) {
      await sleep(waits[attempt]);
      continue;
    }
    throw new Error(`${res.status} ${text.slice(0, 300)}`);
  }
}

// --- Anthropic (Claude), official SDK ----------------------------------------
function anthropic(cfg: ProviderConfig): CallModel {
  const client = new Anthropic({ apiKey: secret(cfg), maxRetries: 1, timeout: 45_000 });
  return async (system, messages, reminder) => {
    const systemBlocks: Anthropic.TextBlockParam[] = [];
    // The passage and questions are the same for every student on a form,
    // so the base prompt is cached.
    if (system) systemBlocks.push({ type: "text", text: system, cache_control: { type: "ephemeral" } });
    if (reminder) systemBlocks.push({ type: "text", text: reminder });
    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model: cfg.model,
      max_tokens: num(cfg.params.max_tokens, 1024),
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    };
    if (systemBlocks.length) params.system = systemBlocks;
    if (typeof cfg.params.effort === "string") {
      params.output_config = { effort: cfg.params.effort as "low" | "medium" | "high" | "xhigh" | "max" };
    }
    const response = await client.messages.create(params);
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    return {
      text,
      refused: response.stop_reason === "refusal",
      tokens_in: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) +
        (response.usage.cache_creation_input_tokens ?? 0),
      tokens_out: response.usage.output_tokens,
    };
  };
}

// --- OpenAI-style chat completions (OpenAI, OpenRouter, compatible, Azure) ----
function chatCompletions(url: string, headers: Record<string, string>, cfg: ProviderConfig, includeModel = true): CallModel {
  return async (system, messages, reminder) => {
    const body: Record<string, unknown> = {
      messages: system || reminder
        ? [{ role: "system", content: withReminder(system, reminder) }, ...messages]
        : messages,
    };
    if (includeModel) body.model = cfg.model;
    const tokenParam = typeof cfg.params.token_param === "string" ? cfg.params.token_param : "max_completion_tokens";
    body[tokenParam] = num(cfg.params.max_tokens, 1024);
    if (typeof cfg.params.temperature === "number") body.temperature = cfg.params.temperature;
    if (typeof cfg.params.reasoning_effort === "string") body.reasoning_effort = cfg.params.reasoning_effort;
    const json = await postJson(url, headers, body, timeoutOf(cfg));
    const choice = json.choices?.[0];
    return {
      text: choice?.message?.content ?? "",
      refused: Boolean(choice?.message?.refusal) || choice?.finish_reason === "content_filter",
      tokens_in: json.usage?.prompt_tokens,
      tokens_out: json.usage?.completion_tokens,
    };
  };
}

function openai(cfg: ProviderConfig): CallModel {
  const base = (cfg.params.base_url as string) ?? "https://api.openai.com/v1";
  return chatCompletions(`${base}/chat/completions`, { authorization: `Bearer ${secret(cfg)}` }, cfg);
}

function openrouter(cfg: ProviderConfig): CallModel {
  return chatCompletions("https://openrouter.ai/api/v1/chat/completions", { authorization: `Bearer ${secret(cfg)}` }, cfg);
}

function openaiCompatible(cfg: ProviderConfig): CallModel {
  const base = cfg.params.base_url as string;
  if (!base) throw new Error("openai_compatible needs params.base_url");
  return chatCompletions(`${base.replace(/\/$/, "")}/chat/completions`, { authorization: `Bearer ${secret(cfg)}` }, cfg);
}

// --- Microsoft: Azure OpenAI in Azure AI Foundry -------------------------------
// params.endpoint: https://<resource>.openai.azure.com ; model = deployment name.
function azureOpenai(cfg: ProviderConfig): CallModel {
  const endpoint = (cfg.params.endpoint as string)?.replace(/\/$/, "");
  if (!endpoint) throw new Error("azure_openai needs params.endpoint");
  const apiVersion = (cfg.params.api_version as string) ?? "2024-10-21";
  const url = `${endpoint}/openai/deployments/${encodeURIComponent(cfg.model)}/chat/completions?api-version=${apiVersion}`;
  return chatCompletions(url, { "api-key": secret(cfg) }, { ...cfg, params: { token_param: "max_tokens", ...cfg.params } }, false);
}

// --- Microsoft: Copilot Studio agent through Direct Line ---------------------
// The agent's own instructions stay in Copilot Studio. Each call opens a short
// conversation and sends the task materials, the earlier turns and the
// student's message as one activity, then waits for the agent's reply.
function copilotStudio(cfg: ProviderConfig): CallModel {
  const base = ((cfg.params.directline_base as string) ?? "https://directline.botframework.com").replace(/\/$/, "");
  const waitMs = num(cfg.params.reply_timeout_ms, 25000);
  return async (system, messages, reminder) => {
    const auth = { authorization: `Bearer ${secret(cfg)}` };
    const conv = await postJson(`${base}/v3/directline/conversations`, auth, {});
    const transcript = messages
      .slice(0, -1)
      .map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.content}`)
      .join("\n");
    const last = messages[messages.length - 1]?.content ?? "";
    const text = [
      withReminder(system, reminder),
      transcript ? `Earlier in this conversation:\n${transcript}` : "",
      `Student: ${last}`,
    ].filter(Boolean).join("\n\n");
    const sent = await postJson(
      `${base}/v3/directline/conversations/${conv.conversationId}/activities`,
      { authorization: `Bearer ${conv.token ?? secret(cfg)}` },
      { type: "message", from: { id: "study-student" }, text },
    );
    const deadline = Date.now() + waitMs;
    let watermark = "";
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const res = await fetch(
        `${base}/v3/directline/conversations/${conv.conversationId}/activities${watermark ? `?watermark=${watermark}` : ""}`,
        { headers: { authorization: `Bearer ${conv.token ?? secret(cfg)}` } },
      );
      if (!res.ok) throw new Error(`Direct Line ${res.status}`);
      const json = await res.json();
      watermark = json.watermark ?? watermark;
      const reply = (json.activities ?? []).find(
        (a: { type: string; from?: { id: string }; replyToId?: string; text?: string }) =>
          a.type === "message" && a.from?.id !== "study-student" && (!a.replyToId || a.replyToId === sent.id) && a.text,
      );
      if (reply) return { text: reply.text } as ModelReply;
    }
    throw new Error("Copilot Studio agent did not reply in time");
  };
}

// --- Google Gemini ---------------------------------------------------------------
function google(cfg: ProviderConfig): CallModel {
  // params.fallback_model: another Gemini model to try when the main one is
  // busy (Google returns 503 "high demand", most often on the free tier).
  const fallback = typeof cfg.params.fallback_model === "string" ? cfg.params.fallback_model.trim() : "";
  const models = [cfg.model.trim(), ...(fallback && fallback !== cfg.model.trim() ? [fallback] : [])];
  return async (system, messages, reminder) => {
    const key = secret(cfg);
    const body = {
      ...(system || reminder ? { systemInstruction: { parts: [{ text: withReminder(system, reminder) }] } } : {}),
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: {
        maxOutputTokens: num(cfg.params.max_tokens, 1024),
        ...(typeof cfg.params.temperature === "number" ? { temperature: cfg.params.temperature } : {}),
      },
    };
    let lastError: unknown;
    for (const model of models) {
      try {
        const json = await postJson(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          { "x-goog-api-key": key },
          body,
          timeoutOf(cfg),
        );
        const cand = json.candidates?.[0];
        return {
          text: (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join(""),
          refused: cand?.finishReason === "SAFETY" || cand?.finishReason === "PROHIBITED_CONTENT",
          tokens_in: json.usageMetadata?.promptTokenCount,
          tokens_out: json.usageMetadata?.candidatesTokenCount,
          model,
        };
      } catch (err) {
        lastError = models.length > 1 ? new Error(`${model}: ${String(err)}`) : err;
        if (!/^Error: (429|5\d\d) /.test(String(err))) throw lastError; // only a busy model moves on to the backup
      }
    }
    throw lastError;
  };
}

function single(cfg: ProviderConfig, ctx?: MockContext): CallModel {
  switch (cfg.provider) {
    case "anthropic": return anthropic(cfg);
    case "openai": return openai(cfg);
    case "openrouter": return openrouter(cfg);
    case "openai_compatible": return openaiCompatible(cfg);
    case "azure_openai": return azureOpenai(cfg);
    case "copilot_studio": return copilotStudio(cfg);
    case "google": return google(cfg);
    case "mock": return mockProvider(ctx);
    default: throw new Error(`Unknown provider ${cfg.provider}`);
  }
}

/** The backup provider named in params.fallback, if any. It has no backup of its own. */
export function fallbackConfig(cfg: ProviderConfig): ProviderConfig | null {
  const f = cfg.params?.fallback;
  if (!f || typeof f !== "object" || Array.isArray(f)) return null;
  const { provider, model, ...params } = f as Record<string, unknown>;
  if (typeof provider !== "string" || !provider || typeof model !== "string" || !model) return null;
  delete params.fallback;
  return { provider, model, params };
}

/**
 * The model call for a tutor version. With params.fallback set, for example
 * {"provider": "openai_compatible", "model": "...", "base_url": "..."}, a call
 * that fails on the main provider (busy, down, or a missing key) goes to the
 * backup provider instead. Each reply names the provider and model that wrote
 * it, so the log shows which one answered. A reply the main provider does
 * write is never sent to the backup, so the guard sees every reply as usual.
 *
 * `ctx` (passage, questions, current question) is used only by the practice tutor.
 */
export function makeProvider(cfg: ProviderConfig, ctx?: MockContext): CallModel {
  const backupCfg = fallbackConfig(cfg);
  const build = (c: ProviderConfig): CallModel => {
    try {
      return single(c, ctx);
    } catch (err) {
      return () => Promise.reject(err); // e.g. a missing key: fail at call time so the backup can step in
    }
  };
  // With a backup ready, wait less for the main provider before switching
  // (20 seconds unless params.timeout_ms says otherwise).
  const mainCfg = backupCfg && typeof cfg.params.timeout_ms !== "number"
    ? { ...cfg, params: { ...cfg.params, timeout_ms: 20000 } }
    : cfg;
  const main = backupCfg ? build(mainCfg) : single(cfg, ctx);
  const tag = (c: ProviderConfig) => (r: ModelReply): ModelReply => ({ ...r, provider: r.provider ?? c.provider, model: r.model ?? c.model });
  if (!backupCfg) return (system, messages, reminder) => main(system, messages, reminder).then(tag(cfg));
  const backup = build(backupCfg);
  return async (system, messages, reminder) => {
    try {
      return tag(cfg)(await main(system, messages, reminder));
    } catch (mainErr) {
      try {
        return tag(backupCfg)(await backup(system, messages, reminder));
      } catch (backupErr) {
        throw new Error(`${cfg.provider} ${cfg.model}: ${String(mainErr)} | backup ${backupCfg.provider} ${backupCfg.model}: ${String(backupErr)}`);
      }
    }
  };
}

export type { ChatMessage };
