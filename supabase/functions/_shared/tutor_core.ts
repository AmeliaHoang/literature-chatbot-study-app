// One chat turn: call the model, check the reply, regenerate when the check
// fails, and record every try. Provider calls are injected so this file has
// no network code and can be unit-tested.

import { checkReply, type GuardItem, type GuardReason, type GuardSettings, judgePrompt } from "./guard.ts";
import { REGENERATE_REMINDER } from "./prompt.ts";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ModelReply {
  text: string;
  tokens_in?: number;
  tokens_out?: number;
  refused?: boolean;
  /** Which provider and model wrote this reply (set when a backup provider can answer). */
  provider?: string;
  model?: string;
}

/** `reminder` is an extra instruction added after the (cacheable) system prompt on a regenerated try. */
export type CallModel = (system: string, messages: ChatMessage[], reminder?: string) => Promise<ModelReply>;

export interface TurnSettings extends GuardSettings {
  max_tries?: number;
  judge?: boolean;
}

export interface TryRecord {
  try: number;
  raw: string | null;
  guard: { passed: boolean; reasons: GuardReason[] } | null;
  latency_ms: number;
  tokens_in?: number;
  tokens_out?: number;
  provider?: string;
  model?: string;
  error?: string;
}

export interface TurnResult {
  outcome: "passed" | "fixed_hint" | "outage";
  text_shown: string;
  tries: TryRecord[];
  regenerations: number;
  guard_hits: number;
  tokens_in: number;
  tokens_out: number;
  latency_ms: number;
}

export interface TurnInput {
  system: string;
  history: ChatMessage[];
  message: string;
  items: GuardItem[];
  settings: TurnSettings;
  language: "vi" | "en";
  fixedHint: string;
  outageMessage: string;
  call: CallModel;
  judge?: CallModel;
  now?: () => number;
  /** Calls that fail with a network or provider error are retried this many times per try. */
  errorRetries?: number;
}

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const now = input.now ?? (() => Date.now());
  const maxTries = Math.max(1, input.settings.max_tries ?? 3);
  const errorRetries = input.errorRetries ?? 1;
  const tries: TryRecord[] = [];
  const messages: ChatMessage[] = [...input.history, { role: "user", content: input.message }];
  const started = now();
  let tokensIn = 0;
  let tokensOut = 0;
  let guardHits = 0;
  let errorsInARow = 0;

  while (tries.length < maxTries + errorRetries) {
    const guardFailures = tries.filter((t) => t.guard && !t.guard.passed).length;
    if (guardFailures >= maxTries) break;
    const reminder = guardFailures > 0 ? REGENERATE_REMINDER[input.language] : undefined;
    const t0 = now();
    let reply: ModelReply;
    try {
      reply = await input.call(input.system, messages, reminder);
    } catch (err) {
      tries.push({ try: tries.length + 1, raw: null, guard: null, latency_ms: now() - t0, error: String(err) });
      errorsInARow++;
      if (errorsInARow > errorRetries) {
        return finish("outage", input.outageMessage);
      }
      continue;
    }
    errorsInARow = 0;
    tokensIn += reply.tokens_in ?? 0;
    tokensOut += reply.tokens_out ?? 0;

    let guard = reply.refused
      ? { passed: false, reasons: [{ rule: "refusal" as const, detail: "provider declined to answer" }] }
      : checkReply(reply.text, input.items, input.settings);

    if (guard.passed && input.settings.judge && input.judge) {
      try {
        const verdict = await input.judge("", [{ role: "user", content: judgePrompt(reply.text, input.items) }]);
        tokensIn += verdict.tokens_in ?? 0;
        tokensOut += verdict.tokens_out ?? 0;
        if (/^\s*yes/i.test(verdict.text)) {
          guard = { passed: false, reasons: [{ rule: "judge", detail: "second-model check: gives or confirms an answer" }] };
        }
      } catch (err) {
        // A failed judge call does not block the reply; it is noted on the try.
        guard = { passed: true, reasons: [{ rule: "judge", detail: `judge unavailable: ${String(err)}` }] };
      }
    }

    tries.push({
      try: tries.length + 1,
      raw: reply.text,
      guard,
      latency_ms: now() - t0,
      tokens_in: reply.tokens_in,
      tokens_out: reply.tokens_out,
      ...(reply.provider ? { provider: reply.provider } : {}),
      ...(reply.model ? { model: reply.model } : {}),
    });
    if (guard.passed) return finish("passed", reply.text.trim());
    guardHits++;
  }

  const anyGuarded = tries.some((t) => t.guard);
  return finish(anyGuarded ? "fixed_hint" : "outage", anyGuarded ? input.fixedHint : input.outageMessage);

  function finish(outcome: TurnResult["outcome"], text: string): TurnResult {
    const guarded = tries.filter((t) => t.guard).length;
    return {
      outcome,
      text_shown: text,
      tries,
      regenerations: Math.max(0, guarded - 1),
      guard_hits: guardHits,
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      latency_ms: now() - started,
    };
  }
}
