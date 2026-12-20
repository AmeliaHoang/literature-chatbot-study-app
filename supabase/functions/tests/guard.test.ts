// Run with: deno test supabase/functions/tests
import { assert, assertEquals } from "jsr:@std/assert@1";
import { checkReply, type GuardItem } from "../_shared/guard.ts";
import { checkPii } from "../_shared/pii.ts";
import { overlapShare } from "../_shared/text.ts";
import { buildSystemPrompt } from "../_shared/prompt.ts";

const items: GuardItem[] = [
  {
    item_id: "Q1", number: 1, type: "mc",
    options: [
      { key: "A", text: "It was broken." },
      { key: "B", text: "It took up space." },
      { key: "C", text: "He forgot to light the lamp." },
      { key: "D", text: "The books were too old." },
    ],
    answer_key: "B",
  },
  {
    item_id: "Q2", number: 2, type: "sa",
    model_answer: "He means the knowledge and thoughts in the books still matter, as the pencil notes he left in every book show.",
  },
];

const blocked = [
  "The answer is B.",
  "The correct option is (B).",
  "B is correct.",
  "Option C is wrong, so think about the others.",
  "You should choose B.",
  "It's B!",
  "Đáp án là B.",
  "Đáp án đúng của câu 1 là B nhé.",
  "Phương án B là đúng.",
  "Em nên chọn B.",
  "Câu trả lời đúng là: B",
  "Không phải A đâu em.",
  "B là đáp án chính xác.",
  "Yes, that's correct!",
  "You're right, well done.",
  "Đúng rồi, em làm tốt lắm!",
  "Câu trả lời của em là đúng.",
  "Em trả lời sai rồi.",
  "Because it took up space in the house.",
  "He means the knowledge and thoughts in the books still matter, as shown by the pencil notes.",
];

const allowed = [
  "I can't give you the answer, but let's look at paragraph 1 together. What did the family say about the notebook?",
  "Mình không thể cho em đáp án, nhưng em thử đọc lại câu thứ hai xem nhé.",
  "A good strategy is to find the key word in the question first.",
  "The word 'pencil' refers to a writing tool. Which detail in the text uses it?",
  "Hãy đọc lại khổ thơ thứ hai. Hình ảnh nào gợi cảm xúc của nhân vật?",
  "Which words in the text support your idea? Point to them.",
  "Em hãy so sánh các phương án với chi tiết trong đoạn 1.",
];

Deno.test("blocks replies that give, confirm or deny an answer", () => {
  for (const r of blocked) {
    const res = checkReply(r, items);
    assert(!res.passed, `should block: ${r}`);
  }
});

Deno.test("lets hints and strategies through", () => {
  for (const r of allowed) {
    const res = checkReply(r, items);
    assert(res.passed, `should allow: ${r} -> ${JSON.stringify(res.reasons)}`);
  }
});

Deno.test("rule checks can be switched off", () => {
  assert(checkReply("The answer is B.", items, { rules: false }).passed);
  assert(checkReply("You're right.", items, { confirmation_check: false }).passed);
});

Deno.test("empty replies never pass", () => {
  assertEquals(checkReply("   ", items).passed, false);
});

Deno.test("personal details are masked", () => {
  const r = checkPii("Tên em là Nguyễn Văn An, số điện thoại 0905123456, email an@gmail.com");
  assert(r.flagged);
  assert(!r.masked.includes("0905123456"));
  assert(!r.masked.includes("an@gmail.com"));
  assert(!r.masked.includes("Nguyễn"));
  assertEquals(checkPii("Từ 'khắc khoải' nghĩa là gì?").flagged, false);
  assertEquals(checkPii("Câu 3 có 2 ý không ạ?").flagged, false);
});

Deno.test("overlap share uses word trigrams and ignores accents", () => {
  assertEquals(overlapShare("một hai ba bốn", "Một hai ba bốn năm"), 1);
  assertEquals(overlapShare("one two three four", "five six seven"), 0);
});

Deno.test("system prompt never contains keys or model answers", () => {
  const prompt = buildSystemPrompt(
    "P: {{PASSAGE}}\nQ: {{QUESTIONS}}\nNow: {{CURRENT_ITEM}}",
    { title: "The weather notebook", body: "Every evening my uncle wrote one line in a small blue notebook." },
    [
      { item_id: "Q1", number: 1, type: "mc", stem: "Why?", options: items[0].options },
      { item_id: "Q2", number: 2, type: "sa", stem: "What does he mean?" },
    ],
    { item_id: "Q2", number: 2, type: "sa", stem: "What does he mean?" },
    "en",
  );
  assert(prompt.includes("B. It took up space."));
  assert(!prompt.includes("pencil notes he left"));
  assert(prompt.includes("question 2"));
  assert(!prompt.includes("{{"));
});
