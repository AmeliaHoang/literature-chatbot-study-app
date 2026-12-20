// The logged reading task. Part 1: passage, items and the tutor chat.
// Part 2: parallel items on the second text, no chat. Every answer change,
// paste, copy from the chat, tab switch and connection drop is logged.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, studentApi } from "../lib/api";
import { errorText, useL, useLang } from "../lib/i18n";
import { EventQueue } from "../lib/queue";

interface Item {
  item_id: string;
  number: number;
  type: "mc" | "sa";
  stem: string;
  options: { key: string; text: string }[] | null;
}

interface Turn {
  turn_id: string;
  turn_number: number;
  item_tag: string | null;
  student_message: string;
  text_shown: string;
}

export function TaskView({ state, onPhaseChange, onSignedOut }: { state: any; onPhaseChange: () => void; onSignedOut: () => void }) {
  const L = useL();
  const { lang } = useLang();
  const part: 1 | 2 = state.phase === "part1" ? 1 : 2;
  const items: Item[] = state.items ?? [];
  const queue = useMemo(() => new EventQueue(state.attempt_id), [state.attempt_id]);
  const [answers, setAnswers] = useState<Record<string, string>>(state.answers ?? {});
  const [secondsLeft, setSecondsLeft] = useState<number>(state.seconds_left);
  const [online, setOnline] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const draftTimers = useRef<Record<string, number>>({});
  const submittedRef = useRef(false);

  // --- syncing -------------------------------------------------------------
  const sync = useCallback(async () => {
    const snap = queue.snapshot();
    try {
      const r = await studentApi.taskSync(snap);
      queue.ack(snap);
      if (!online) queue.ui({ type: "reconnected" });
      setOnline(true);
      setSecondsLeft(r.seconds_left);
      if (r.phase !== state.phase) onPhaseChange();
    } catch (e) {
      if (e instanceof ApiError && (e.code === "signed_out" || e.code === "session_closed")) {
        onSignedOut();
        return;
      }
      if (online) queue.ui({ type: "connection_lost" });
      setOnline(false);
    }
  }, [queue, online, state.phase, onPhaseChange, onSignedOut]);

  useEffect(() => {
    queue.ui({ type: "part_started", detail: { part } });
    const t = setInterval(sync, 5000);
    const vis = () => {
      queue.ui({ type: document.hidden ? "tab_hidden" : "tab_visible" });
      if (document.hidden) sync();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [sync, queue, part]);

  // --- clock ----------------------------------------------------------------
  useEffect(() => {
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  const submit = useCallback(async (byTimer: boolean) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    const snap = queue.snapshot();
    try {
      await studentApi.taskSubmit(part, byTimer, snap);
      queue.ack(snap);
    } catch {
      submittedRef.current = false;
      setSubmitting(false);
      setOnline(false);
      return;
    }
    onPhaseChange();
  }, [queue, part, onPhaseChange]);

  useEffect(() => {
    if (secondsLeft <= 0) submit(true);
  }, [secondsLeft, submit]);

  // --- answers ----------------------------------------------------------------
  const setAnswer = (item: Item, value: string, kind: "option_chosen" | "draft_change") => {
    setAnswers((a) => ({ ...a, [item.item_id]: value }));
    queue.answer(item.item_id, value);
    if (kind === "option_chosen") {
      queue.event({ item_id: item.item_id, type: "option_chosen", value, char_count: value.length });
    } else {
      window.clearTimeout(draftTimers.current[item.item_id]);
      draftTimers.current[item.item_id] = window.setTimeout(() => {
        queue.event({ item_id: item.item_id, type: value ? "draft_change" : "cleared", value, char_count: value.length });
      }, 1500);
    }
  };

  const [activeItem, setActiveItem] = useState<string | null>(items[0]?.item_id ?? null);
  const focus = (item: Item) => {
    setActiveItem(item.item_id);
    queue.event({ item_id: item.item_id, type: "focus" });
  };

  const minutes = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const lowTime = secondsLeft < 120;

  return (
    <div className={`task ${part === 1 ? "with-chat" : ""}`}>
      <div className="task-bar">
        <strong>{part === 1 ? L("Phần 1: đọc cùng trợ lý", "Part 1: reading with the tutor") : L("Phần 2: tự đọc", "Part 2: reading on your own")}</strong>
        <span className={`clock ${lowTime ? "low" : ""}`} aria-live="polite">
          {String(minutes).padStart(2, "0")}:{String(secs).padStart(2, "0")}
        </span>
        <span className={online ? "muted small" : "error small"}>
          {online ? L("Đã lưu tự động", "Saving automatically") : errorText("network_error", lang)}
        </span>
      </div>

      <section className="passage" aria-label={L("Văn bản", "Text")}>
        <h2>{state.passage?.title}</h2>
        {String(state.passage?.body ?? "").split(/\n\s*\n/).map((p: string, i: number) => <p key={i}>{p}</p>)}
      </section>

      <section className="items" aria-label={L("Câu hỏi", "Questions")}>
        {items.map((item) => (
          <div key={item.item_id} className={`item ${activeItem === item.item_id ? "active" : ""}`}>
            <p className="stem"><strong>{L("Câu", "Question")} {item.number}.</strong> {item.stem}</p>
            {item.type === "mc" ? (
              <div className="mc">
                {(item.options ?? []).map((o) => (
                  <label key={o.key} className={answers[item.item_id] === o.key ? "opt on" : "opt"}>
                    <input type="radio" name={item.item_id} checked={answers[item.item_id] === o.key}
                      onFocus={() => focus(item)} onChange={() => setAnswer(item, o.key, "option_chosen")} />
                    <span><b>{o.key}.</b> {o.text}</span>
                  </label>
                ))}
              </div>
            ) : (
              <textarea rows={4} value={answers[item.item_id] ?? ""}
                onFocus={() => focus(item)}
                onBlur={() => queue.event({ item_id: item.item_id, type: "blur", value: answers[item.item_id] ?? "", char_count: (answers[item.item_id] ?? "").length })}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text");
                  queue.event({ item_id: item.item_id, type: "paste", value: text, char_count: text.length });
                }}
                onChange={(e) => setAnswer(item, e.target.value, "draft_change")} />
            )}
          </div>
        ))}
        <div className="row between submit-row">
          {confirming ? (
            <span className="row">
              <span>{part === 1
                ? L("Nộp Phần 1? Em sẽ không quay lại được.", "Submit Part 1? You can't come back to it.")
                : L("Nộp bài?", "Submit your work?")}</span>
              <button className="primary" disabled={submitting} onClick={() => submit(false)}>{L("Nộp", "Submit")}</button>
              <button onClick={() => setConfirming(false)}>{L("Chưa", "Not yet")}</button>
            </span>
          ) : (
            <button className="primary" onClick={() => setConfirming(true)}>
              {part === 1 ? L("Nộp Phần 1", "Submit Part 1") : L("Nộp bài", "Submit")}
            </button>
          )}
        </div>
      </section>

      {part === 1 && (
        <ChatPanel items={items} initial={state.chat ?? []} activeItem={activeItem} queue={queue} />
      )}
    </div>
  );
}

function ChatPanel({ items, initial, activeItem, queue }: { items: Item[]; initial: Turn[]; activeItem: string | null; queue: EventQueue }) {
  const L = useL();
  const { lang } = useLang();
  const [turns, setTurns] = useState<Turn[]>(initial);
  const [itemTag, setItemTag] = useState<string>(activeItem ?? "");
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const touchedTag = useRef(false);

  useEffect(() => {
    queue.ui({ type: "chat_opened" });
  }, [queue]);
  useEffect(() => {
    if (!touchedTag.current && activeItem) setItemTag(activeItem);
  }, [activeItem]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, waiting]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = message.trim();
    if (!text || waiting) return;
    setWaiting(true);
    setErr(null);
    try {
      const r = await studentApi.chat(itemTag || null, text);
      setTurns((t) => [...t, { turn_id: r.turn_id, turn_number: r.turn_number, item_tag: itemTag || null, student_message: text, text_shown: r.text }]);
      setMessage("");
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.code : "network_error");
    } finally {
      setWaiting(false);
    }
  };

  // Copying from the chat is allowed and logged, with the words and the turn.
  const onCopy = () => {
    const sel = window.getSelection();
    const text = sel?.toString() ?? "";
    if (!text) return;
    const node = sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement;
    const turnId = node?.closest("[data-turn]")?.getAttribute("data-turn") ?? null;
    queue.ui({ type: "chat_copy", turn_id: turnId, copied_text: text });
  };

  return (
    <aside className="chat" aria-label={L("Trợ lý", "Tutor")}>
      <h2>{L("Trợ lý đọc hiểu", "Reading tutor")}</h2>
      <p className="muted small">{L("Trợ lý gợi ý cách đọc, không cho đáp án.", "The tutor gives hints, not answers.")}</p>
      <div className="chat-log" onCopy={onCopy}>
        {turns.length === 0 && <p className="muted small">{L("Em có thể hỏi về từ ngữ, ý nghĩa hay cách đọc.", "You can ask about words, meaning or reading strategies.")}</p>}
        {turns.map((t) => (
          <div key={t.turn_id} data-turn={t.turn_id}>
            <div className="bubble me">{t.student_message}</div>
            <div className="bubble tutor">{t.text_shown}</div>
          </div>
        ))}
        {waiting && <div className="bubble tutor muted">…</div>}
        <div ref={endRef} />
      </div>
      <form onSubmit={send} className="chat-form">
        <label className="small">
          {L("Em đang làm câu số mấy?", "Which question are you working on?")}
          <select value={itemTag} onChange={(e) => { touchedTag.current = true; setItemTag(e.target.value); }}>
            <option value="">{L("Không chọn câu nào", "None")}</option>
            {items.map((i) => <option key={i.item_id} value={i.item_id}>{L("Câu", "Question")} {i.number}</option>)}
          </select>
        </label>
        <textarea rows={3} value={message} maxLength={1200} onChange={(e) => setMessage(e.target.value)}
          placeholder={L("Gõ câu hỏi cho trợ lý…", "Type your question for the tutor…")}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }} />
        {err && <p className="error small">{errorText(err, lang)}</p>}
        <button className="primary" disabled={waiting || !message.trim()}>{L("Gửi", "Send")}</button>
      </form>
    </aside>
  );
}
