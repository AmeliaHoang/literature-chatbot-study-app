import { useEffect, useRef, useState } from "react";
import { studentApi } from "../lib/api";
import { useL } from "../lib/i18n";

interface QItem {
  item_code: string;
  text_vi: string | null;
  text_en: string | null;
  response_kind: "likert" | "choice";
  scale_min: number;
  scale_max: number;
  labels_vi: string[] | null;
  labels_en: string[] | null;
  choices: { value: number; label_vi: string; label_en: string }[] | null;
}

export function Questionnaire({ state, onSubmitted }: { state: any; onSubmitted: () => void }) {
  const L = useL();
  // Item wording stays in the language the attempt started in (set by the PI),
  // so every student in a round answers the same wording. The toggle only
  // changes buttons and instructions.
  const lang: "vi" | "en" = state.language === "en" ? "en" : "vi";
  const parts: any[] = state.parts;
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState<Record<string, number | null>>(state.responses ?? {});
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "offline">("idle");
  const pending = useRef<Record<string, number | null>>({});
  const partTimes = useRef<Record<string, { entered: string; left?: string }>>({});
  const [confirming, setConfirming] = useState(false);

  const part = parts[index];

  useEffect(() => {
    if (part) partTimes.current[part.part] = { ...(partTimes.current[part.part] ?? {}), entered: new Date().toISOString() };
    window.scrollTo(0, 0);
  }, [index, part]);

  const flush = async () => {
    const batch = Object.entries(pending.current).map(([item_code, value]) => ({ item_code, value }));
    if (!batch.length) return true;
    setSaving("saving");
    try {
      await studentApi.qSave(batch, partTimes.current);
      for (const b of batch) if (pending.current[b.item_code] === b.value) delete pending.current[b.item_code];
      setSaving("saved");
      return true;
    } catch {
      setSaving("offline");
      return false;
    }
  };

  useEffect(() => {
    const t = setInterval(flush, 4000);
    return () => clearInterval(t);
  }, []);

  const choose = (code: string, v: number) => {
    setValues((s) => ({ ...s, [code]: v }));
    pending.current[code] = v;
  };

  const go = async (next: number) => {
    if (part) partTimes.current[part.part].left = new Date().toISOString();
    await flush();
    setIndex(next);
  };

  const submit = async () => {
    if (part) partTimes.current[part.part].left = new Date().toISOString();
    const all = Object.entries(values).map(([item_code, value]) => ({ item_code, value }));
    await studentApi.qSubmit(all);
    onSubmitted();
  };

  if (!part) return null;
  const textOf = (it: QItem) => (lang === "vi" ? it.text_vi || it.text_en : it.text_en || it.text_vi) ?? it.item_code;
  const unanswered = parts.flatMap((p) => p.items).filter((it: QItem) => values[it.item_code] == null).length;

  return (
    <div className="card wide questionnaire">
      <div className="progress"><div style={{ width: `${((index + 1) / parts.length) * 100}%` }} /></div>
      <p className="muted small">{L(`Phần ${index + 1} / ${parts.length}`, `Part ${index + 1} of ${parts.length}`)} · {saveLabel(saving, L)}</p>
      <h2>{lang === "vi" ? part.title_vi || part.title_en : part.title_en || part.title_vi}</h2>
      {(lang === "vi" ? part.stem_vi || part.stem_en : part.stem_en || part.stem_vi) && (
        <p className="stem">{lang === "vi" ? part.stem_vi || part.stem_en : part.stem_en || part.stem_vi}</p>
      )}
      {part.items.map((it: QItem) => (
        <fieldset key={it.item_code} className="q-item">
          <legend>{textOf(it)}</legend>
          <div className={it.response_kind === "choice" ? "choices" : "likert"}>
            {(it.response_kind === "choice"
              ? (it.choices ?? []).map((c) => ({ v: c.value, label: lang === "vi" ? c.label_vi : c.label_en }))
              : range(it.scale_min, it.scale_max).map((v, i) => ({
                  v,
                  label: `${v}${(lang === "vi" ? it.labels_vi : it.labels_en)?.[i] ? ` · ${(lang === "vi" ? it.labels_vi : it.labels_en)![i]}` : ""}`,
                }))
            ).map((o) => (
              <label key={o.v} className={values[it.item_code] === o.v ? "opt on" : "opt"}>
                <input type="radio" name={it.item_code} checked={values[it.item_code] === o.v} onChange={() => choose(it.item_code, o.v)} />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="row between">
        <button disabled={index === 0} onClick={() => go(index - 1)}>{L("← Quay lại", "← Back")}</button>
        {index < parts.length - 1 ? (
          <button className="primary" onClick={() => go(index + 1)}>{L("Tiếp →", "Next →")}</button>
        ) : confirming ? (
          <span className="row">
            <span>{unanswered > 0 ? L(`Còn ${unanswered} câu chưa trả lời.`, `${unanswered} questions are unanswered.`) : ""} {L("Nộp bài?", "Submit?")}</span>
            <button className="primary" onClick={submit}>{L("Nộp", "Submit")}</button>
            <button onClick={() => setConfirming(false)}>{L("Chưa", "Not yet")}</button>
          </span>
        ) : (
          <button className="primary" onClick={() => setConfirming(true)}>{L("Nộp bài", "Submit")}</button>
        )}
      </div>
    </div>
  );
}

function range(a: number, b: number) {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

function saveLabel(s: string, L: (vi: string, en: string) => string) {
  if (s === "saving") return L("Đang lưu…", "Saving…");
  if (s === "saved") return L("Đã lưu", "Saved");
  if (s === "offline") return L("Mất mạng, sẽ lưu khi có kết nối", "Offline, will save when connected");
  return "";
}
