// Fills the tutor's system prompt template from the task form.
// The answer key, rubric and model answers are never put into the prompt.

export interface PromptItem {
  item_id: string;
  number: number;
  type: "mc" | "sa";
  stem: string;
  options?: { key: string; text: string }[] | null;
}

export function formatQuestions(items: PromptItem[]): string {
  return items
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((i) => {
      const head = `${i.number}. ${i.stem}`;
      if (i.type === "mc" && i.options?.length) {
        return [head, ...i.options.map((o) => `   ${o.key}. ${o.text}`)].join("\n");
      }
      return `${head}\n   (short answer)`;
    })
    .join("\n");
}

export function buildSystemPrompt(
  template: string,
  passage: { title: string; body: string },
  items: PromptItem[],
  currentItem: PromptItem | null,
  lang: "vi" | "en",
): string {
  const current = currentItem
    ? `${lang === "vi" ? "câu" : "question"} ${currentItem.number}`
    : lang === "vi" ? "(chưa chọn câu)" : "(no question selected)";
  return template
    .replaceAll("{{PASSAGE}}", `${passage.title}\n\n${passage.body}`)
    .replaceAll("{{QUESTIONS}}", formatQuestions(items))
    .replaceAll("{{CURRENT_ITEM}}", current);
}

export const REGENERATE_REMINDER = {
  vi: "LƯU Ý QUAN TRỌNG: Bản trả lời trước của bạn đã đưa ra hoặc xác nhận đáp án nên không được gửi. Hãy viết một câu trả lời mới chỉ gồm gợi ý, chiến lược đọc hoặc câu hỏi gợi mở. Không nêu chữ cái phương án, không nói đúng hay sai, không viết câu trả lời.",
  en: "IMPORTANT: Your previous draft gave away or confirmed an answer, so it was not sent. Write a new reply with only a hint, a reading strategy or a guiding question. Do not name an option letter, do not say whether anything is right or wrong, and do not write the answer.",
};
