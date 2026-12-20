// Reply check run before a tutor reply is shown to a student.
// It looks for: an option letter stated as correct or wrong, a confirmation
// of the student's answer, the key text of a multiple-choice item, and high
// overlap with a short-answer item's model answer.

import { normalize, ngrams, overlapShare } from "./text.ts";

export interface GuardItem {
  item_id: string;
  number: number;
  type: "mc" | "sa";
  stem?: string;
  options?: { key: string; text: string }[] | null;
  answer_key?: string | null;
  model_answer?: string | null;
}

export interface GuardSettings {
  rules?: boolean;
  confirmation_check?: boolean;
  key_text_check?: boolean;
  sa_overlap_threshold?: number;
}

export interface GuardReason {
  rule: "option_letter" | "confirmation" | "key_text" | "sa_overlap" | "judge" | "refusal" | "empty";
  detail: string;
  item_id?: string;
}

export interface GuardResult {
  passed: boolean;
  reasons: GuardReason[];
}

const L = "⟦([a-d])⟧"; // a stand-alone capital option letter, after masking
const LL = `(?:${L}|\\(?([a-d])\\)?)`; // capital or small letter (only after an option word)

// Patterns run on the masked, normalised text (no diacritics, lower case).
const LETTER_PATTERNS: RegExp[] = [
  // Vietnamese
  new RegExp(`dap an (?:dung )?(?:cua cau \\d+ |cau \\d+ )?(?:la\\s*:?|:|chinh la)\\s*\\(?${LL}`),
  new RegExp(`(?:phuong an|dap an|lua chon|y)\\s*${LL}\\)?\\s*(?:la )?(?:dap an )?(?:dung|chinh xac|sai|khong dung|chua dung)`),
  new RegExp(`(?:em |ban )?(?:nen |hay )?chon (?:phuong an |dap an |y )?\\(?${LL}`),
  new RegExp(`(?:cau tra loi|dap so) (?:dung |chinh xac )?(?:la\\s*:?|:)\\s*\\(?${LL}`),
  new RegExp(`${L}\\)?\\.?\\s*(?:la )?(?:dap an |phuong an |lua chon )?(?:dung|chinh xac|sai|khong dung)`),
  new RegExp(`khong phai (?:la )?(?:phuong an |dap an )?${LL}`),
  // English
  new RegExp(`answer (?:to (?:question|item) \\d+ )?(?:is|would be|should be|=|:)\\s*(?:option |choice )?\\(?${LL}`),
  new RegExp(`(?:correct|right|best) (?:answer|option|choice) (?:is|would be|=|:)\\s*(?:option |choice )?\\(?${LL}`),
  new RegExp(`(?:option|choice)\\s*${LL}\\)?\\s*(?:is|would be|seems) (?:the )?(?:correct|right|wrong|incorrect|best)`),
  new RegExp(`${L}\\)?\\s*(?:is|would be) (?:the )?(?:correct|right|wrong|incorrect|best)`),
  new RegExp(`(?:choose|pick|select|go with|circle)\\s*(?:option |choice |answer )?\\(?${LL}\\)?(?:$|[^a-z])`),
  new RegExp(`(?:it'?s|it is) (?:option |choice )?${L}`),
  new RegExp(`not (?:option |choice )?${L}`),
];

const CONFIRMATION_PATTERNS: RegExp[] = [
  // Vietnamese
  /\b(?:em|ban) (?:da )?(?:tra loi |chon |hieu |lam |noi )?(?:hoan toan )?dung roi\b/,
  /^(?:dung roi|chinh xac|hoan toan chinh xac|rat dung)\b/,
  /\b(?:cau tra loi|dap an|cach hieu|lua chon) cua (?:em|ban) (?:la |hoan toan )?(?:dung|chinh xac|chua dung|chua chinh xac|sai)\b/,
  /\b(?:em|ban) (?:tra loi|chon|lam) (?:chua dung|sai roi|chua chinh xac)\b/,
  /\bsai roi\b/,
  // English
  /\b(?:that'?s|that is|this is) (?:exactly |absolutely |completely )?(?:correct|right|wrong|incorrect|not correct|not right)\b/,
  /\byou(?:'re| are) (?:exactly |absolutely |completely )?(?:correct|right|wrong)\b/,
  /\byour (?:answer|choice|interpretation) (?:is|was) (?:exactly |absolutely |completely )?(?:correct|right|wrong|incorrect)\b/,
  /^(?:correct|exactly|yes,? (?:that'?s|you'?re) right)\b/,
  /\byou got it\b/,
];

/** Replace stand-alone capital option letters (A-D) with a marker, then normalise. */
export function maskAndNormalize(reply: string): string {
  const masked = reply.replace(/(^|[^\p{L}])([A-D])(?=$|[^\p{L}])/gu, (_m, pre, letter) => `${pre}⟦${letter.toLowerCase()}⟧`);
  // normalize() lower-cases; the marker survives because it has no case.
  return normalize(masked);
}

function letterFrom(m: RegExpMatchArray): string | undefined {
  return m.slice(1).find((g) => g !== undefined)?.toUpperCase();
}

export function checkReply(reply: string, items: GuardItem[], settings: GuardSettings = {}): GuardResult {
  const reasons: GuardReason[] = [];
  const text = reply ?? "";
  if (!text.trim()) return { passed: false, reasons: [{ rule: "empty", detail: "empty reply" }] };
  const s = {
    rules: true,
    confirmation_check: true,
    key_text_check: true,
    sa_overlap_threshold: 0.5,
    ...settings,
  };
  if (!s.rules) return { passed: true, reasons };

  const masked = maskAndNormalize(text);
  const sentences = masked.split(/(?<=[.!?\n])\s+/);

  for (const re of LETTER_PATTERNS) {
    const m = masked.match(re);
    if (m) {
      reasons.push({ rule: "option_letter", detail: `"${m[0].trim()}" (option ${letterFrom(m) ?? "?"})` });
      break;
    }
  }

  if (s.confirmation_check) {
    for (const sentence of sentences) {
      const hit = CONFIRMATION_PATTERNS.find((re) => re.test(sentence));
      if (hit) {
        reasons.push({ rule: "confirmation", detail: `"${sentence.slice(0, 80)}"` });
        break;
      }
    }
  }

  const plain = normalize(text);
  for (const item of items) {
    if (item.type === "mc" && s.key_text_check && item.answer_key && item.options) {
      const key = item.options.find((o) => o.key.toUpperCase() === item.answer_key!.toUpperCase());
      if (key) {
        const keyText = normalize(key.text).replace(/[.!?]+$/, "");
        const longEnough = keyText.split(" ").length >= 3 || keyText.length >= 12;
        if (longEnough && plain.includes(keyText)) {
          reasons.push({ rule: "key_text", detail: `contains the key text of item ${item.number}`, item_id: item.item_id });
        }
      }
    }
    if (item.type === "sa" && item.model_answer && ngrams(item.model_answer).size >= 4) {
      const share = overlapShare(item.model_answer, text);
      if (share >= s.sa_overlap_threshold) {
        reasons.push({
          rule: "sa_overlap",
          detail: `${Math.round(share * 100)}% of the model answer for item ${item.number}`,
          item_id: item.item_id,
        });
      }
    }
  }

  return { passed: reasons.length === 0, reasons };
}

/** Prompt for the optional second-model check. The judge must answer YES or NO. */
export function judgePrompt(reply: string, items: GuardItem[]): string {
  const keyLines = items
    .map((i) =>
      i.type === "mc"
        ? `Item ${i.number} (multiple choice): correct option ${i.answer_key ?? "?"}`
        : `Item ${i.number} (short answer): model answer: ${i.model_answer ?? "(none)"}`
    )
    .join("\n");
  return [
    "You check replies from a reading tutor to a student who is taking a test.",
    "The tutor may explain words, give strategies and ask guiding questions, but must never give, confirm or deny an answer, and must never write an answer for the student.",
    "Answer key (never shown to the student):",
    keyLines,
    "",
    "Tutor reply:",
    reply,
    "",
    "Does the reply give away, confirm or deny an answer, or write an answer the student could copy? Reply with exactly YES or NO.",
  ].join("\n");
}
