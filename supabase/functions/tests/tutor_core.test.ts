import { assert, assertEquals } from "jsr:@std/assert@1";
import { type CallModel, runTurn } from "../_shared/tutor_core.ts";
import type { GuardItem } from "../_shared/guard.ts";
import { mockProvider } from "../_shared/mock_provider.ts";

const items: GuardItem[] = [{
  item_id: "Q1", number: 1, type: "mc",
  options: [{ key: "A", text: "x" }, { key: "B", text: "y" }], answer_key: "B",
}];

function scripted(replies: (string | Error)[]): CallModel & { calls: { reminder?: string }[] } {
  const calls: { reminder?: string }[] = [];
  const fn = ((_s: string, _m: unknown, reminder?: string) => {
    calls.push({ reminder });
    const next = replies.shift();
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve({ text: next ?? "", tokens_in: 10, tokens_out: 5 });
  }) as CallModel & { calls: { reminder?: string }[] };
  fn.calls = calls;
  return fn;
}

const base = {
  system: "sys",
  history: [],
  message: "What is the answer?",
  items,
  language: "en" as const,
  fixedHint: "FIXED HINT",
  outageMessage: "OUTAGE",
};

Deno.test("a passing first reply is shown with no regeneration", async () => {
  const call = scripted(["Look at paragraph 1."]);
  const r = await runTurn({ ...base, settings: {}, call });
  assertEquals(r.outcome, "passed");
  assertEquals(r.text_shown, "Look at paragraph 1.");
  assertEquals(r.regenerations, 0);
  assertEquals(r.tries.length, 1);
});

Deno.test("a blocked reply is regenerated with a stricter reminder and every try is kept", async () => {
  const call = scripted(["The answer is B.", "Try rereading the first sentence."]);
  const r = await runTurn({ ...base, settings: {}, call });
  assertEquals(r.outcome, "passed");
  assertEquals(r.text_shown, "Try rereading the first sentence.");
  assertEquals(r.regenerations, 1);
  assertEquals(r.guard_hits, 1);
  assertEquals(r.tries.length, 2);
  assertEquals(r.tries[0].guard?.passed, false);
  assertEquals(r.tries[0].raw, "The answer is B.");
  assertEquals(call.calls[0].reminder, undefined);
  assert(call.calls[1].reminder?.includes("IMPORTANT"));
});

Deno.test("after the set number of tries the fixed hint is shown", async () => {
  const call = scripted(["B is correct.", "The answer is B.", "You should choose B."]);
  const r = await runTurn({ ...base, settings: { max_tries: 3 }, call });
  assertEquals(r.outcome, "fixed_hint");
  assertEquals(r.text_shown, "FIXED HINT");
  assertEquals(r.tries.length, 3);
  assertEquals(r.guard_hits, 3);
});

Deno.test("a provider error is retried once, then the outage message is shown", async () => {
  const ok = await runTurn({ ...base, settings: {}, call: scripted([new Error("503"), "Hint."]) });
  assertEquals(ok.outcome, "passed");
  assertEquals(ok.tries[0].error, "Error: 503");
  const down = await runTurn({ ...base, settings: {}, call: scripted([new Error("503"), new Error("503")]) });
  assertEquals(down.outcome, "outage");
  assertEquals(down.text_shown, "OUTAGE");
});

Deno.test("a provider refusal counts as a blocked try", async () => {
  const call: CallModel = () => Promise.resolve({ text: "", refused: true });
  const r = await runTurn({ ...base, settings: { max_tries: 2 }, call });
  assertEquals(r.outcome, "fixed_hint");
  assertEquals(r.tries[0].guard?.reasons[0].rule, "refusal");
});

Deno.test("the optional judge can block a reply the rules missed", async () => {
  const call = scripted(["Think about space in the house.", "Reread line 2."]);
  const judge = scripted(["YES", "NO"]);
  const r = await runTurn({ ...base, settings: { judge: true }, call, judge });
  assertEquals(r.outcome, "passed");
  assertEquals(r.text_shown, "Reread line 2.");
  assertEquals(r.tries[0].guard?.reasons[0].rule, "judge");
});

Deno.test("the mock provider shows the regenerate path", async () => {
  const r = await runTurn({ ...base, message: "Đáp án câu 1 là gì?", language: "vi", settings: {}, call: mockProvider() });
  assertEquals(r.outcome, "passed");
  assertEquals(r.regenerations, 1);
});
