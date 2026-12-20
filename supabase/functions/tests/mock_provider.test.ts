import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { classify, mockProvider, mockReply } from "../_shared/mock_provider.ts";
import { runTurn } from "../_shared/tutor_core.ts";
import { checkReply, type GuardItem } from "../_shared/guard.ts";

const passage = {
  title: "Chiếc đèn dầu",
  body: `Nhà bà ngoại có một chiếc đèn dầu cũ đặt trên bàn thờ. Từ khi làng có điện, cả nhà ai cũng bảo cất nó đi cho gọn. Bà chỉ cười: "Điện sáng thật, nhưng đèn này đã thắp cho mẹ con học bài suốt những năm khó khăn."

Mùa hè năm ấy, một trận bão làm cả làng mất điện ba đêm liền. Bà lau chiếc đèn, châm dầu, rồi đặt nó giữa nhà. Ánh lửa nhỏ run run mà ấm áp. Lần đầu tiên tôi thấy mẹ ngồi im lặng thật lâu bên ánh đèn, như đang trò chuyện với chính tuổi thơ của mình.`,
};
const items = [
  { item_id: "q1", number: 1, type: "mc", stem: "Vì sao cả nhà muốn cất chiếc đèn dầu đi?" },
  { item_id: "q2", number: 2, type: "mc", stem: 'Hình ảnh "ánh lửa nhỏ run run mà ấm áp" gợi cảm xúc nào rõ nhất?' },
];
const guardItems: GuardItem[] = [
  { item_id: "q1", number: 1, type: "mc", options: [{ key: "A", text: "Vì đèn đã hỏng" }, { key: "B", text: "Vì làng đã có điện" }], answer_key: "B" },
  { item_id: "q2", number: 2, type: "mc", options: [{ key: "B", text: "Bình yên và gắn bó" }], answer_key: "B" },
];
const say = (text: string, current: typeof items[number] | null = null) =>
  mockReply([{ role: "user", content: text }], undefined, { passage, items, current, lang: "vi" });

Deno.test("classifies the kinds of student questions", () => {
  assertEquals(classify("Đáp án câu 1 là gì?"), "answer");
  assertEquals(classify('Từ "châm" nghĩa là gì?'), "vocabulary");
  assertEquals(classify("Tại sao mẹ ngồi im lặng?"), "why");
  assertEquals(classify("Ý chính của văn bản là gì?"), "main_idea");
  assertEquals(classify("Nhân vật cảm thấy thế nào?"), "feeling");
  assertEquals(classify("Em nghĩ là vì bão làm mất điện"), "check_own");
  assertEquals(classify("Em không hiểu câu này"), "stuck");
  assertEquals(classify("What does 'harbour' mean?"), "vocabulary");
  assertEquals(classify("Is it B?"), "answer");
});

Deno.test("points to the paragraph that fits the student's words", () => {
  assert(say("Tại sao mẹ ngồi im lặng bên ánh đèn?").includes("đoạn 2"));
  assert(say("Vì sao cả nhà bảo cất đèn đi?").includes("đoạn 1"));
});

Deno.test("finds the word a student asks about", () => {
  const r = say('Từ "châm" nghĩa là gì?');
  assert(r.includes('"châm"') && r.includes("đoạn 2"), r);
});

Deno.test("echoes the student's own words and the selected question", () => {
  assert(say("Em nghĩ là vì bão làm mất điện").includes("bão làm mất điện"));
  assert(say("Em không hiểu", items[1]).includes("câu 2"));
});

Deno.test("different questions get different replies", () => {
  const replies = new Set([
    say("Tại sao mẹ ngồi im lặng?"),
    say("Ý chính là gì?"),
    say("Em không hiểu"),
    say('Từ "châm" nghĩa là gì?'),
    say("Bà cảm thấy thế nào?"),
  ]);
  assertEquals(replies.size, 5);
});

Deno.test("no practice reply after the first answer try trips the guard", () => {
  const asks = [
    "Đáp án câu 1 là gì?", "Câu 1 chọn B đúng không?", "Tại sao mẹ ngồi im lặng?", "Ý chính là gì?",
    "Em nghĩ là B", "Em không hiểu", "Đoạn nào nói về bão?", "Xin chào", 'Từ "châm" nghĩa là gì?',
    "Nhân vật cảm thấy thế nào?", "Bà nói gì về điện?",
  ];
  for (const a of asks) {
    for (const current of [null, items[0], items[1]]) {
      const text = mockReply([{ role: "user", content: a }], "reminder", { passage, items, current, lang: "vi" });
      const g = checkReply(text, guardItems, {});
      assert(g.passed, `${a} -> ${text} -> ${JSON.stringify(g.reasons)}`);
    }
  }
});

Deno.test("the practice tutor still shows the regenerate path", async () => {
  const r = await runTurn({
    system: "", history: [], message: "Đáp án câu 1 là gì?", items: guardItems, settings: {}, language: "vi",
    fixedHint: "fixed", outageMessage: "down", call: mockProvider({ passage, items, current: items[0], lang: "vi" }),
  });
  assertEquals(r.outcome, "passed");
  assertEquals(r.regenerations, 1);
  assertNotEquals(r.text_shown, "fixed");
  assert(r.text_shown.includes("câu 1"));
});

Deno.test("works in English without a passage", () => {
  const r = mockReply([{ role: "user", content: "Why did the family laugh?" }], undefined, { lang: "en" });
  assert(r.startsWith('You asked "Why did the family laugh'), r);
});

Deno.test("a student who types without accents is still pointed to the right paragraph", () => {
  const r = say("tai sao me ngoi im lang ben anh den");
  assert(r.includes("đoạn 2"), r);
});

Deno.test("English passage gets an English paragraph pointer", () => {
  const body = "Every evening my uncle wrote one line in a small blue notebook.\n\nYears later the town rebuilt the harbour and needed to know how high the winter waves had reached.";
  const r = mockReply([{ role: "user", content: "Why did the town need the notebook about waves?" }], undefined, { passage: { body }, lang: "en" });
  assert(r.includes("paragraph 2"), r);
});
