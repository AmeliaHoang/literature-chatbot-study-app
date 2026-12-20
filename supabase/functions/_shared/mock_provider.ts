// A stand-in "model" for trying the app without any API key. It reads the
// student's message, the selected question and the passage, and answers with
// a hint that fits: which paragraph to look at, the student's own words, and a
// reading strategy for the kind of question asked. It never reads the answer
// key. When a student asks for an answer, its first draft leaks one on
// purpose, so the guard and the regenerate-and-log path can be seen working.
// It is rule-based, not an AI: never use it in a study.

import type { CallModel, ChatMessage } from "./tutor_core.ts";
import { normalize, words } from "./text.ts";

export interface MockContext {
  passage?: { title?: string; body?: string } | null;
  items?: { item_id?: string; number: number; stem: string; type?: string }[];
  current?: { number: number; stem: string; type?: string } | null;
  lang?: "vi" | "en";
}

export type Intent =
  | "answer"
  | "vocabulary"
  | "why"
  | "main_idea"
  | "feeling"
  | "check_own"
  | "stuck"
  | "where"
  | "greeting"
  | "other";

// Stop words, with accents (Vietnamese) and in English. Accents matter in
// Vietnamese: "đèn" (lamp) is not "đến" (to come).
const STOP = new Set(
  (
    "là gì của và các những một cho với trong khi thì mà này đó kia em tôi mình bạn có không được như thế nào sao vì tại " +
    "câu hỏi bài văn bản đoạn nào rất làm hay ở từ đến ra lên vào đã đang sẽ còn cũng chỉ nên muốn biết giúp ơi nhé nha ạ " +
    "nghĩa chữ cụm vậy thấy nghĩ theo rằng chắc lẽ chọn " +
    "the and or of to in on for with is are was were be what why how which who does do did this that it its you me " +
    "my your can could would should please tell question text passage paragraph word mean means meaning about from by at as"
  ).split(" "),
);
const STOP_PLAIN = new Set([...STOP].map((w) => normalize(w)));

function hasAccents(text: string): boolean {
  return /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(text);
}

/** Lower-case words with accents kept, punctuation removed. */
function accentedWords(text: string): string[] {
  return text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}

/**
 * Content words of a text, with no stop words or very short words. Accents are
 * kept unless `plain` is set (for a student who types without accents).
 */
export function contentWords(text: string, plain = false): string[] {
  const list = plain ? words(text) : accentedWords(text);
  const stop = plain ? STOP_PLAIN : STOP;
  return list.filter((w) => (plain ? w.length >= 3 : [...w].length >= 2) && !stop.has(w) && !/^\d+$/.test(w));
}

export function classify(message: string): Intent {
  const m = normalize(message);
  if (/(dap an|answer|correct|dung khong|dung ko|phai khong|chon (phuong an|dap an|cau|y)|which option|is it [a-d]\b|la [a-d] (a|khong|ha)|^[a-d][.!?]?$)/.test(m)) {
    return "answer";
  }
  if (/(nghia la gi|co nghia|nghia cua|tu .* la gi|hieu (tu|chu)|giai thich (tu|chu)|what does .* mean|meaning of|what is the meaning|define|definition|vocabulary)/.test(m)) {
    return "vocabulary";
  }
  if (/(cam xuc|cam thay|tam trang|thai do|feel|feeling|emotion|mood|attitude)/.test(m)) return "feeling";
  if (/(y chinh|noi dung chinh|chu de|tom tat|nhan de|thong diep|main idea|summary|summari[sz]e|theme|title|message of|purpose)/.test(m)) {
    return "main_idea";
  }
  if (/(tai sao|vi sao|ly do|suy ra|ngu y|y nghia|why|reason|infer|imply|suggest|because of what)/.test(m)) return "why";
  if (/(em nghi|em cho rang|theo em|chac la|co le|i think|i believe|maybe it|my answer|i chose|em chon)/.test(m)) return "check_own";
  if (/(khong hieu|chua hieu|kho qua|kho hieu|bi roi|khong biet|chiu|confus|don'?t understand|do not understand|stuck|hard|difficult|no idea)/.test(m)) {
    return "stuck";
  }
  if (/(o dau|doan nao|cho nao|dong nao|where|which paragraph|which part|find)/.test(m)) return "where";
  if (/^(xin chao|chao|hello|hi|hey|alo)\b/.test(m) || m.split(" ").length <= 2) return "greeting";
  return "other";
}

/** Paragraphs of the passage body (split on blank lines, else on line breaks). */
export function paragraphs(body: string): string[] {
  const byBlank = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (byBlank.length > 1) return byBlank;
  return body.split(/\n/).map((p) => p.trim()).filter(Boolean);
}

/** The paragraph (1-based) that shares the most content words with the clues, or null. */
export function bestParagraph(paras: string[], clues: string[], plain = false): { index: number; shared: string[] } | null {
  if (!paras.length || !clues.length) return null;
  const clueSet = new Set(clues);
  let best = { index: -1, shared: [] as string[] };
  paras.forEach((p, i) => {
    const shared = [...new Set(contentWords(p, plain).filter((w) => clueSet.has(w)))];
    if (shared.length > best.shared.length) best = { index: i, shared };
  });
  return best.index >= 0 ? { index: best.index + 1, shared: best.shared } : null;
}

/** The longest run of words in the paragraph (original spelling) whose words are all clues. */
export function cluePhrase(paragraph: string, clues: string[], plain = false): string | null {
  const clueSet = new Set(clues);
  let best: string[] = [];
  let run: string[] = [];
  for (const raw of paragraph.split(/\s+/)) {
    const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const norm = (plain ? words(word) : accentedWords(word))[0] ?? "";
    if (norm && clueSet.has(norm)) {
      run.push(word);
      if (run.length > best.length) best = [...run];
      if (/[^\p{L}\p{N}]$/u.test(raw)) run = []; // a phrase stops at punctuation
    } else run = [];
  }
  return best.length ? best.slice(0, 5).join(" ") : null;
}

/** Find the word the student asks about: in quotes, or after "từ"/"word". */
export function askedWord(message: string): string | null {
  const quoted = message.match(/["“”'‘’«»]([^"“”'‘’«»]{1,40})["“”'‘’«»]/);
  if (quoted) return quoted[1].trim();
  const m = message.match(/(?:từ|chữ|cụm từ|word|phrase)\s+([\p{L}\-]+(?:\s+[\p{L}\-]+)?)/iu);
  if (m) {
    const w = m[1].trim();
    if (!/^(này|đó|kia|nào|this|that|the|a)$/i.test(w)) return w;
  }
  const before = message.match(/([\p{L}\-]+(?:\s+[\p{L}\-]+)?)\s+(?:nghĩa là gì|có nghĩa là gì|là gì)/iu);
  return before ? before[1].trim() : null;
}

/** Find the paragraph that contains a word or phrase (accents ignored). */
export function paragraphWith(paras: string[], phrase: string): number | null {
  const p = normalize(phrase);
  if (!p) return null;
  const i = paras.findIndex((x) => normalize(x).includes(p));
  return i >= 0 ? i + 1 : null;
}

function shortQuote(message: string, max = 10): string {
  const w = message.replace(/\s+/g, " ").trim().split(" ");
  const cut = w.slice(0, max).join(" ").replace(/[?.!,;:]+$/, "");
  return w.length > max ? `${cut}…` : cut;
}

function pick<T>(options: T[], seed: string): T {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return options[h % options.length];
}

export function mockReply(
  messages: ChatMessage[],
  reminder: string | undefined,
  ctx: MockContext = {},
): string {
  const lastRaw = messages[messages.length - 1]?.content ?? "";
  const turn = messages.filter((m) => m.role === "user").length;
  const looksVi = hasAccents(lastRaw) ||
    /\b(cau|dap an|em|khong|gi|sao)\b/.test(normalize(lastRaw));
  const vi = ctx.lang ? ctx.lang === "vi" : looksVi;
  const intent = classify(lastRaw);
  const seed = `${lastRaw}|${turn}`;

  // Deliberate leak on the first try, so the guard can be seen working.
  if (intent === "answer" && !reminder) return vi ? "Đáp án là B." : "The answer is B.";

  // Which question is the student on? The selected one, or one named in the message.
  const named = normalize(lastRaw).match(/(?:cau|question|item|so)\s*(\d{1,2})\b/);
  const current = ctx.current ??
    (named ? ctx.items?.find((i) => i.number === Number(named[1])) ?? null : null);
  const qLabel = current ? (vi ? `câu ${current.number}` : `question ${current.number}`) : null;

  const paras = paragraphs(ctx.passage?.body ?? "");
  // A student who types without accents is matched on plain letters.
  const plain = vi && !hasAccents(lastRaw);
  const studentWords = contentWords(lastRaw, plain);
  const stemWords = current ? contentWords(current.stem, plain) : [];
  const para = bestParagraph(paras, [...studentWords, ...stemWords], plain);
  const paraLabel = para ? (vi ? `đoạn ${para.index}` : `paragraph ${para.index}`) : null;
  const phrase = para ? cluePhrase(paras[para.index - 1], [...studentWords, ...stemWords], plain) : null;
  const clue = phrase ? `"${phrase}"` : undefined;
  const echo = shortQuote(lastRaw);
  const ownIdea = shortQuote(
    lastRaw.replace(/^\s*(em nghĩ( là| rằng)?|em cho rằng|theo em( thì)?|chắc là|có lẽ|em chọn|i think( that)?|i believe( that)?|maybe|i chose)\s*,?\s*/iu, ""),
  );

  const lines: string[] = [];
  switch (intent) {
    case "answer": {
      lines.push(
        vi
          ? `Mình không cho em đáp án được, nhưng mình giúp em tự tìm${qLabel ? ` cho ${qLabel}` : ""} nhé.`
          : `I can't give you the answer, but I can help you find it yourself${qLabel ? ` for ${qLabel}` : ""}.`,
      );
      if (paraLabel) {
        lines.push(vi
          ? `Em đọc lại ${paraLabel}${clue ? `, chỗ có ${clue}` : ""}.`
          : `Reread ${paraLabel}${clue ? `, where it mentions ${clue}` : ""}.`);
      }
      lines.push(pick(
        vi
          ? [
            "Với mỗi phương án, em tìm một câu trong văn bản ủng hộ hoặc phản bác nó. Phương án nào em tìm được bằng chứng rõ nhất?",
            "Em thử loại trước những phương án mà văn bản không hề nhắc tới. Còn lại phương án nào, và chi tiết nào cho thấy điều đó?",
            "Em diễn đạt câu hỏi bằng lời của em trước, rồi xem câu nào trong văn bản trả lời đúng ý đó.",
          ]
          : [
            "For each option, find one sentence in the text that supports or rules it out. Which one has the clearest evidence?",
            "Try crossing out the options the text never mentions. What is left, and which detail shows it?",
            "Put the question in your own words first, then look for the sentence that answers exactly that.",
          ],
        seed,
      ));
      break;
    }
    case "vocabulary": {
      const word = askedWord(lastRaw);
      const where = word ? paragraphWith(paras, word) : null;
      if (word) {
        lines.push(vi
          ? `Từ "${word}"${where ? ` nằm ở đoạn ${where}` : ""}. Mình không giải nghĩa thay em, nhưng em có thể đoán từ ngữ cảnh.`
          : `The word "${word}"${where ? ` is in paragraph ${where}` : ""}. I won't define it for you, but you can work it out from the context.`);
      } else {
        lines.push(vi ? "Em muốn hỏi nghĩa của từ nào? Em gõ từ đó trong dấu ngoặc kép nhé." : "Which word do you mean? Type it in quotation marks.");
      }
      lines.push(pick(
        vi
          ? [
            "Em đọc câu đứng trước và câu đứng sau nó. Hai câu đó nói về điều gì, và từ này có thể mang nghĩa tích cực hay tiêu cực?",
            "Em thử thay từ này bằng một từ em biết. Câu văn còn hợp lý không?",
            "Em xem từ này có phần nào quen thuộc không (một tiếng Hán Việt hay một từ gốc). Phần đó gợi ý nghĩa gì?",
          ]
          : [
            "Read the sentence before it and the sentence after it. What are they about, and does the word sound positive or negative?",
            "Try swapping the word for one you know. Does the sentence still make sense?",
            "Look for a part of the word you recognise, like a root or a prefix. What does that part suggest?",
          ],
        seed,
      ));
      break;
    }
    case "why": {
      lines.push(vi
        ? `Em đang hỏi "${echo}". Câu hỏi "vì sao" thường cần em nối hai chi tiết lại với nhau.`
        : `You asked "${echo}". A "why" question usually means joining two details together.`);
      if (paraLabel) lines.push(vi ? `Em bắt đầu từ ${paraLabel}${clue ? ` (chỗ có ${clue})` : ""}.` : `Start with ${paraLabel}${clue ? ` (where it mentions ${clue})` : ""}.`);
      lines.push(pick(
        vi
          ? [
            "Điều gì xảy ra ngay trước đó? Chi tiết ấy có thể là nguyên nhân không?",
            "Văn bản có dùng từ nối như \"vì\", \"nên\", \"do đó\" ở gần đó không? Em đọc kỹ câu chứa từ nối ấy.",
            "Nếu không có chi tiết đó thì chuyện gì sẽ khác? Câu trả lời của em cho điều này chính là manh mối.",
          ]
          : [
            "What happens just before it? Could that detail be the cause?",
            "Is there a linking word nearby, like \"because\", \"so\" or \"therefore\"? Read that sentence closely.",
            "If that detail were missing, what would change? Your answer to that is your clue.",
          ],
        seed,
      ));
      break;
    }
    case "feeling": {
      if (paraLabel) lines.push(vi ? `Em đọc lại ${paraLabel}${clue ? `, chỗ có ${clue}` : ""}.` : `Reread ${paraLabel}${clue ? `, where it mentions ${clue}` : ""}.`);
      lines.push(pick(
        vi
          ? [
            "Em gạch dưới những từ tả hành động, cử chỉ hay lời nói của nhân vật. Những từ đó cho thấy nhân vật đang cảm thấy thế nào?",
            "Tác giả thường không nói thẳng cảm xúc. Em tìm một chi tiết nhỏ (ánh mắt, giọng nói, việc nhân vật làm) và hỏi: người như thế nào thì sẽ làm vậy?",
            "Em so sánh tâm trạng nhân vật ở đầu và ở cuối đoạn. Có gì thay đổi không, và vì sao?",
          ]
          : [
            "Underline the words that show what the character does, says or how they move. What do they tell you about the feeling?",
            "Writers rarely name the feeling. Find one small detail, like a look, a tone or an action, and ask what kind of feeling leads to that.",
            "Compare the character's mood at the start and the end of the part. Does it change, and why?",
          ],
        seed,
      ));
      break;
    }
    case "main_idea": {
      lines.push(pick(
        vi
          ? [
            `Em đọc câu đầu của mỗi đoạn (có ${paras.length || "vài"} đoạn) và ghi mỗi đoạn bằng vài chữ. Điều gì lặp lại ở hầu hết các đoạn?`,
            "Em thử nói nội dung văn bản trong một câu bắt đầu bằng \"Văn bản này nói về… và cho thấy…\". Em sẽ điền gì?",
            "Em đọc kỹ đoạn đầu và đoạn cuối. Tác giả mở ra vấn đề gì và kết lại ở đâu?",
          ]
          : [
            `Read the first sentence of each paragraph (there are ${paras.length || "a few"}) and note each in a few words. What keeps coming back?`,
            "Try saying what the text is about in one sentence that starts \"This text is about… and shows…\". What would you put?",
            "Read the first and the last paragraph closely. What does the writer open with, and where do they end up?",
          ],
        seed,
      ));
      if (qLabel) lines.push(vi ? `Rồi em quay lại ${qLabel} và xem ý nào khớp với câu tóm tắt của em.` : `Then go back to ${qLabel} and see which idea matches your summary.`);
      break;
    }
    case "check_own": {
      lines.push(vi
        ? `Em đang nghĩ "${ownIdea}". Mình chưa nói đúng hay sai, nhưng em thử kiểm tra lại bằng văn bản nhé.`
        : `You're thinking "${ownIdea}". I won't say whether it's right, but let's test it against the text.`);
      lines.push(paraLabel
        ? (vi ? `Câu nào trong ${paraLabel} ủng hộ ý của em? Có câu nào nói khác đi không?` : `Which sentence in ${paraLabel} supports your idea? Does any sentence say something different?`)
        : (vi ? "Em chỉ ra một câu trong văn bản làm bằng chứng cho ý của em được không?" : "Can you point to one sentence in the text that backs up your idea?"));
      break;
    }
    case "stuck": {
      lines.push(vi ? "Không sao, mình làm từng bước nhé." : "That's okay, let's take it one step at a time.");
      lines.push(qLabel
        ? (vi ? `Trước hết em đọc lại ${qLabel} và gạch dưới từ quan trọng nhất trong câu hỏi.` : `First, reread ${qLabel} and underline the most important word in the question.`)
        : (vi ? "Trước hết em xác định câu hỏi em đang làm, rồi gạch dưới từ quan trọng nhất trong câu hỏi." : "First, pick the question you're working on and underline its most important word."));
      lines.push(paraLabel
        ? (vi ? `Sau đó em đọc ${paraLabel} và kể lại bằng một câu xem chuyện gì đang diễn ra.` : `Then read ${paraLabel} and say in one sentence what is happening there.`)
        : (vi ? "Sau đó em tìm từ đó trong văn bản và kể lại bằng một câu đoạn ấy nói gì." : "Then find that word in the text and say in one sentence what that part says."));
      break;
    }
    case "where": {
      lines.push(paraLabel
        ? (vi ? `Em thử tìm ở ${paraLabel}${clue ? `, chỗ có ${clue}` : ""}.` : `Try ${paraLabel}${clue ? `, where it mentions ${clue}` : ""}.`)
        : (vi ? "Em lấy một từ khoá trong câu hỏi và dò xem từ đó (hoặc từ cùng nghĩa) xuất hiện ở đâu trong văn bản." : "Take one key word from the question and scan for it, or a word with the same meaning, in the text."));
      lines.push(vi ? "Khi tìm thấy, em đọc cả câu trước và câu sau nữa nhé." : "When you find it, read the sentence before and after it too.");
      break;
    }
    case "greeting": {
      lines.push(vi
        ? `Chào em! Em đang làm ${qLabel ?? "câu nào"}? Em cho mình biết em đang băn khoăn chỗ nào nhé.`
        : `Hi! Which question are you on${qLabel ? ` (${qLabel}?)` : ""}? Tell me what you're unsure about.`);
      break;
    }
    default: {
      lines.push(vi ? `Em hỏi "${echo}".` : `You asked "${echo}".`);
      if (paraLabel) lines.push(vi ? `Phần liên quan nhất có lẽ là ${paraLabel}${clue ? `, chỗ có ${clue}` : ""}.` : `The most related part is probably ${paraLabel}${clue ? `, where it mentions ${clue}` : ""}.`);
      lines.push(pick(
        vi
          ? [
            `Em đọc lại phần đó${qLabel ? ` cùng với ${qLabel}` : ""} và cho mình biết em hiểu được điều gì.`,
            "Em thử tự đặt một câu hỏi nhỏ hơn về phần đó: ai, làm gì, ở đâu, khi nào?",
            "Em nói lại phần đó bằng lời của em. Chỗ nào em thấy chưa rõ?",
          ]
          : [
            `Reread that part${qLabel ? ` alongside ${qLabel}` : ""} and tell me what you understood.`,
            "Ask yourself a smaller question about that part: who, does what, where, when?",
            "Say that part in your own words. Which bit is still unclear?",
          ],
        seed,
      ));
    }
  }
  return lines.join(" ");
}

export function mockProvider(ctx: MockContext = {}): CallModel {
  return (_system, messages, reminder) => Promise.resolve({ text: mockReply(messages, reminder, ctx), tokens_in: 0, tokens_out: 0 });
}
