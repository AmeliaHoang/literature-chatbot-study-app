import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useL } from "../../lib/i18n";
import { ErrorNote, fetchAll, fmt, Page, q, Table, useAsync } from "../../components/ui";

export function Results() {
  const L = useL();
  const [round, setRound] = useState("");
  const [cls, setCls] = useState("");
  const { data, error } = useAsync(() => fetchAll("v_task_results", "*", (qb) => {
    let x = qb;
    if (round) x = x.eq("round_id", round);
    if (cls) x = x.eq("class_code", cls);
    return x.order("student_code");
  }), [round, cls]);
  return (
    <Page title={L("Xem kết quả", "Results")}>
      <p className="muted small">{L("Chỉ nhóm nghiên cứu thấy trang này. Thầy cô và nhà trường chỉ nhận báo cáo cấp lớp.", "Only the research team sees this page. Teachers and schools get class-level reports only.")}</p>
      <div className="row">
        <label>{L("Vòng", "Round")}<input value={round} onChange={(e) => setRound(e.target.value)} placeholder="MAIN-TASK" /></label>
        <label>{L("Lớp", "Class")}<input value={cls} onChange={(e) => setCls(e.target.value)} /></label>
      </div>
      <ErrorNote error={error} />
      <Table rows={data ?? []} columns={[
        { key: "student_code", label: L("Mã", "Code") }, { key: "class_code", label: L("Lớp", "Class") }, { key: "form_id", label: L("Đề", "Form") },
        { key: "part1_score", label: L("Phần 1", "Part 1"), render: (r) => `${fmt(r.part1_score)} / ${fmt(r.part1_max)}` },
        { key: "part2_score", label: L("Phần 2", "Part 2"), render: (r) => `${fmt(r.part2_score)} / ${fmt(r.part2_max)}` },
        { key: "part1_seconds", label: L("Thời gian P1 (giây)", "P1 time (s)") }, { key: "part2_seconds", label: L("Thời gian P2 (giây)", "P2 time (s)") },
        { key: "chat_turns", label: L("Lượt hỏi", "Chat turns") }, { key: "regenerations", label: L("Tạo lại", "Regenerated") },
        { key: "guard_hits", label: L("Bị chặn", "Guard hits") }, { key: "chat_copy_events", label: L("Sao chép từ chat", "Copies from chat") },
        { key: "paste_events", label: L("Dán", "Pastes") }, { key: "interruptions", label: L("Gián đoạn", "Interruptions") },
        { key: "tutor_version", label: L("Trợ lý", "Tutor") },
        { key: "_", label: "", render: (r) => <Link to={`/staff/chat/${r.attempt_id}`}>{L("Xem log", "Log")}</Link> },
      ]} />
      <p className="muted small">{L("Điểm câu tự luận ngắn được cập nhật sau khi chấm.", "Short-answer scores update after rating.")}</p>
    </Page>
  );
}

export function ChatLogViewer() {
  const L = useL();
  const { attemptId } = useParams();
  const [showTries, setShowTries] = useState(false);
  const { data, error } = useAsync(async () => {
    const [attempt, turns, events, ui, answers] = await Promise.all([
      q<any>(supabase.from("attempts").select("*").eq("attempt_id", attemptId).single()),
      q<any[]>(supabase.from("chat_turns").select("*").eq("attempt_id", attemptId).order("turn_number")),
      fetchAll("answer_events", "*", (qb) => qb.eq("attempt_id", attemptId).order("server_time")),
      fetchAll("ui_events", "*", (qb) => qb.eq("attempt_id", attemptId).order("server_time")),
      q<any[]>(supabase.from("final_answers").select("*").eq("attempt_id", attemptId)),
    ]);
    return { attempt, turns, events, ui, answers };
  }, [attemptId]);

  useEffect(() => {
    if (data) supabase.rpc("log_access", { p_action: "view_chat_log", p_record_type: "attempts", p_record_id: attemptId });
  }, [data, attemptId]);

  const timeline = useMemo(() => {
    if (!data) return [];
    const rows: { at: string; kind: string; item?: string | null; text: string; extra?: any }[] = [];
    for (const t of data.turns) {
      rows.push({ at: t.sent_at, kind: "student", item: t.item_tag, text: t.student_message + (t.pii_flag ? "  [PII]" : "") });
      rows.push({ at: t.shown_at ?? t.sent_at, kind: `tutor · ${t.outcome}${t.regenerations ? ` · ${t.regenerations}↻` : ""}`, item: t.item_tag, text: t.text_shown, extra: t.tries });
    }
    for (const e of data.events) if (e.type !== "focus" && e.type !== "blur") rows.push({ at: e.client_time ?? e.server_time, kind: `answer · ${e.type}`, item: e.item_id, text: e.value_snapshot ?? "" });
    for (const u of data.ui) rows.push({ at: u.client_time ?? u.server_time, kind: `ui · ${u.type}`, text: u.copied_text ?? (u.detail ? JSON.stringify(u.detail) : "") });
    return rows.sort((a, b) => a.at.localeCompare(b.at));
  }, [data]);

  return (
    <Page title={L("Xem log chat", "Chat log replay")} actions={<Link to="/staff/results">{L("← Kết quả", "← Results")}</Link>}>
      <ErrorNote error={error} />
      {data && (
        <>
          <p>{data.attempt.student_code} · {data.attempt.form_id} · {L("bắt đầu", "started")} {fmt(data.attempt.part1_started_at)}</p>
          <label><input type="checkbox" checked={showTries} onChange={(e) => setShowTries(e.target.checked)} /> {L("Hiện mọi lần thử của trợ lý (kể cả bị chặn)", "Show every tutor try, blocked ones included")}</label>
          <div className="timeline">
            {timeline.map((r, i) => (
              <div key={i} className={`tl tl-${r.kind.split(" ")[0]}`}>
                <span className="tl-time">{new Date(r.at).toLocaleTimeString()}</span>
                <span className="tl-kind">{r.kind}{r.item ? ` · ${r.item}` : ""}</span>
                <span className="tl-text">{r.text}</span>
                {showTries && r.extra?.length > 0 && (
                  <div className="tries">
                    {r.extra.map((t: any) => (
                      <div key={t.try} className={t.guard?.passed ? "try ok" : "try blocked"}>
                        #{t.try} {t.guard?.passed ? "✓" : "✗"} {(t.guard?.reasons ?? []).map((x: any) => x.rule).join(", ")} — {t.raw ?? t.error}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <h3>{L("Câu trả lời cuối", "Final answers")}</h3>
          <Table rows={data.answers} />
        </>
      )}
    </Page>
  );
}
