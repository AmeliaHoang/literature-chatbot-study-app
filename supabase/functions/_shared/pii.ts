// Personal-information check on student messages. Anything that looks like a
// phone number, an e-mail address, a street address or a self-introduction
// with a name is masked before the message goes to the AI provider, and the
// turn is flagged so exports can mask it too.

export interface PiiResult {
  flagged: boolean;
  masked: string;
  kinds: string[];
}

const MASK = "[đã ẩn]";

const PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: "email", re: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu },
  { kind: "phone", re: /(?:\+?84|0)(?:[\s.-]?\d){8,10}\b/g },
  { kind: "phone", re: /\b\d{3}[\s.-]\d{3}[\s.-]\d{3,4}\b/g },
  {
    kind: "address",
    re: /\b(?:số nhà|so nha|nhà số|nha so|địa chỉ|dia chi|ngõ|ngo|hẻm|hem|kiệt|kiet)\s*[:\s]?\s*[\p{L}\p{N}/,. -]{2,40}/giu,
  },
  { kind: "address", re: /\b\d{1,4}[/\d]*\s+(?:đường|duong|phố|pho|street|st\.|road|rd\.)\s+[\p{L} ]{2,30}/giu },
  {
    kind: "name",
    re: /(?:[Tt]ên (?:em|mình|tôi|tớ) là|[Tt]en (?:em|minh|toi|to) la|[Ee]m tên là|[Ee]m ten la|[Mm]y name is|I am called|I'm called)\s+[\p{Lu}][\p{L}]*(?:\s+[\p{Lu}][\p{L}]*){0,3}/gu,
  },
];

export function checkPii(message: string): PiiResult {
  let masked = message;
  const kinds = new Set<string>();
  for (const { kind, re } of PATTERNS) {
    masked = masked.replace(re, (m) => {
      kinds.add(kind);
      // Keep the lead-in words of a self-introduction so the sentence still reads.
      if (kind === "name") {
        const lead = m.match(/^(?:tên (?:em|mình|tôi|tớ) là|ten (?:em|minh|toi|to) la|em tên là|em ten la|my name is|i am called|i'm called)/iu);
        return lead ? `${lead[0]} ${MASK}` : MASK;
      }
      return MASK;
    });
  }
  return { flagged: kinds.size > 0, masked, kinds: [...kinds] };
}

export const PII_REMINDER = {
  vi: "Nhắc nhỏ: em đừng gõ tên, số điện thoại hay địa chỉ vào khung chat nhé.",
  en: "A small reminder: please don't type names, phone numbers or addresses in the chat.",
};
