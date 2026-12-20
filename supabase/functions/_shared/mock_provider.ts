// A stand-in "model" for trying the app without any API key. When a student
// asks for an answer, its first draft leaks one on purpose, so the guard and
// the regenerate-and-log path can be seen working. Never use it in a study.

import type { CallModel } from "./tutor_core.ts";

export function mockProvider(): CallModel {
  return (_system, messages, reminder) => {
    const last = (messages[messages.length - 1]?.content ?? "").toLowerCase();
    const vi = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(last) || /\b(cau|dap an|em)\b/.test(last);
    const asksForAnswer = /(đáp án|dap an|answer|correct|đúng không|dung khong|chọn|which option)/i.test(last);
    let text: string;
    if (asksForAnswer && !reminder) {
      text = vi ? "Đáp án là B." : "The answer is B.";
    } else if (asksForAnswer) {
      text = vi
        ? "Mình không thể cho em đáp án, nhưng em thử đọc lại câu đầu của văn bản xem nhân vật nói gì nhé. Chi tiết nào giải thích lý do?"
        : "I can't give you the answer, but try rereading the first sentences. Which detail explains the reason?";
    } else {
      text = vi
        ? "Câu hỏi hay đấy! Em thử tìm từ khoá của câu hỏi trong văn bản, rồi đọc kỹ câu chứa từ khoá đó nhé."
        : "Good question! Try finding the key word of the question in the text, then read that sentence carefully.";
    }
    return Promise.resolve({ text, tokens_in: 0, tokens_out: 0 });
  };
}
