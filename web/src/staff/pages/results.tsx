import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useL, useLang } from "../../lib/i18n";
import { download, sha256, toCsv } from "../../lib/csv";
import { buildXlsx, downloadBytes, XLSX_MIME } from "../../lib/xlsx";
import { Busy, ErrorNote, fetchAll, fmt, Page, q, Table, useAsync } from "../../components/ui";

/** The columns of the results table, also used for the exported file. */
const RESULT_COLUMNS: { key: string; vi: string; en: string }[] = [
  { key: "student_code", vi: "Mã", en: "Code" },
  { key: "class_code", vi: "Lớp", en: "Class" },
  { key: "school_code", vi: "Trường", en: "School" },
  { key: "wave_id", vi: "Đợt", en: "Wave" },
  { key: "round_id", vi: "Vòng", en: "Round" },
  { key: "form_id", vi: "Đề", en: "Form" },
  { key: "task_language", vi: "Ngôn ngữ", en: "Language" },
  { key: "part1_score", vi: "Điểm P1", en: "Part 1 score" },
  { key: "part1_max", vi: "Tối đa P1", en: "Part 1 max" },
  { key: "part2_score", vi: "Điểm P2", en: "Part 2 score" },
  { key: "part2_max", vi: "Tối đa P2", en: "Part 2 max" },
  { key: "part1_seconds", vi: "Thời gian P1 (giây)", en: "P1 time (s)" },
  { key: "part2_seconds", vi: "Thời gian P2 (giây)", en: "P2 time (s)" },
  { key: "chat_turns", vi: "Lượt hỏi", en: "Chat turns" },
  { key: "regenerations", vi: "Tạo lại", en: "Regenerated" },
  { key: "guard_hits", vi: "Bị chặn", en: "Guard hits" },
  { key: "chat_copy_events", vi: "Sao chép từ chat", en: "Copies from chat" },
  { key: "paste_events", vi: "Dán", en: "Pastes" },
  { key: "interruptions", vi: "Gián đoạn", en: "Interruptions" },
  { key: "tutor_version", vi: "Trợ lý", en: "Tutor" },
  { key: "attempt_id", vi: "Mã lượt làm", en: "Attempt id" },
];

/** A spreadsheet cell: numbers stay numbers, so Excel can sum them. */
function cellValue(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string" && v.trim() !== "" && /^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export function exportRows(rows: Record<string, any>[], lang: "vi" | "en") {
  const header = RESULT_COLUMNS.map((c) => c.key);
  const labels = RESULT_COLUMNS.map((c) => (lang === "vi" ? c.vi : c.en));
  return { header, labels, values: rows.map((r) => RESULT_COLUMNS.map((c) => cellValue(r[c.key]))) };
}

export function Results() {
  const L = useL();
  const { lang } = useLang();
  const [round, setRound] = useState("");
  const [cls, setCls] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const rounds = useAsync(() => fetchAll<{ round_id: string; label: string; type: string; sort_order: number }>(
    "rounds", "round_id,label,type,sort_order", (qb) => qb.order("sort_order").order("round_id"),
  ), []);
  const classes = useAsync(() => fetchAll<{ class_code: string; school_code: string }>(
    "classes", "class_code,school_code", (qb) => qb.order("class_code"),
  ), []);
  const { data, error } = useAsync(() => fetchAll("v_task_results", "*", (qb) => {
    let x = qb;
    if (round) x = x.eq("round_id", round);
    if (cls) x = x.eq("class_code", cls);
    return x.order("student_code");
  }), [round, cls]);
  const rows = data ?? [];
  // Keep only the ticks that are still on screen after a filter changes.
  useEffect(() => {
    setPicked((p) => new Set([...p].filter((id) => rows.some((r) => r.attempt_id === id))));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const selectedRows = useMemo(() => rows.filter((r) => picked.has(r.attempt_id)), [rows, picked]);
  const allPicked = rows.length > 0 && selectedRows.length === rows.length;
  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const baseName = `results_${round || "all-rounds"}_${cls || "all-classes"}_${new Date().toISOString().slice(0, 10)}`;
  // Every export is recorded in the audit log, as on the Exports page.
  const logExport = async (file: string, hash: string) => {
    await q(supabase.rpc("log_access", {
      p_action: "export", p_record_type: "task_results_selected", p_record_id: file,
      p_detail: { rows: selectedRows.length, round: round || null, class: cls || null }, p_file_hash: hash,
    }));
  };
  const exportCsv = async () => {
    const { header, values } = exportRows(selectedRows, lang);
    const csv = toCsv(values.map((v) => Object.fromEntries(header.map((h, i) => [h, v[i]]))), header);
    const file = `${baseName}.csv`.replace(/[^\w.-]+/g, "-");
    await logExport(file, await sha256(csv));
    download(file, csv);
  };
  const exportXlsx = async () => {
    const { labels, values } = exportRows(selectedRows, lang);
    const bytes = buildXlsx(labels, values, "Results");
    const file = `${baseName}.xlsx`.replace(/[^\w.-]+/g, "-");
    const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
    await logExport(file, [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""));
    downloadBytes(file, bytes, XLSX_MIME);
  };

  return (
    <Page title={L("Xem kết quả", "Results")}>
      <p className="muted small">{L("Chỉ nhóm nghiên cứu thấy trang này. Thầy cô và nhà trường chỉ nhận báo cáo cấp lớp.", "Only the research team sees this page. Teachers and schools get class-level reports only.")}</p>
      <div className="row">
        <label>{L("Vòng", "Round")}
          <select value={round} onChange={(e) => setRound(e.target.value)}>
            <option value="">{L("Tất cả các vòng", "All rounds")}</option>
            {(rounds.data ?? []).map((r) => <option key={r.round_id} value={r.round_id}>{r.round_id}{r.label && r.label !== r.round_id ? ` · ${r.label}` : ""}</option>)}
          </select>
        </label>
        <label>{L("Lớp", "Class")}
          <select value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="">{L("Tất cả các lớp", "All classes")}</option>
            {(classes.data ?? []).map((c) => <option key={c.class_code} value={c.class_code}>{c.class_code}</option>)}
          </select>
        </label>
      </div>
      <ErrorNote error={error ?? rounds.error ?? classes.error} />
      <div className="row">
        <button className="small" disabled={!rows.length || allPicked} onClick={() => setPicked(new Set(rows.map((r) => r.attempt_id)))}>{L("Chọn tất cả", "Select all")}</button>
        <button className="small" disabled={!picked.size} onClick={() => setPicked(new Set())}>{L("Bỏ chọn tất cả", "Deselect all")}</button>
        <span className="muted small">{L(`Đã chọn ${selectedRows.length} / ${rows.length}`, `${selectedRows.length} of ${rows.length} selected`)}</span>
        <Busy className="small" disabled={!selectedRows.length} onClick={exportXlsx}>{L("Xuất Excel (.xlsx)", "Export Excel (.xlsx)")}</Busy>
        <Busy className="small" disabled={!selectedRows.length} onClick={exportCsv}>{L("Xuất CSV", "Export CSV")}</Busy>
      </div>
      <Table rows={rows} columns={[
        { key: "_pick", label: "", render: (r) => (
          <input type="checkbox" aria-label={L(`Chọn ${r.student_code}`, `Select ${r.student_code}`)} checked={picked.has(r.attempt_id)} onChange={() => toggle(r.attempt_id)} />
        ) },
        { key: "student_code", label: L("Mã", "Code") }, { key: "class_code", label: L("Lớp", "Class") }, { key: "round_id", label: L("Vòng", "Round") }, { key: "form_id", label: L("Đề", "Form") },
        { key: "part1_score", label: L("Phần 1", "Part 1"), render: (r) => `${fmt(r.part1_score)} / ${fmt(r.part1_max)}` },
        { key: "part2_score", label: L("Phần 2", "Part 2"), render: (r) => `${fmt(r.part2_score)} / ${fmt(r.part2_max)}` },
        { key: "part1_seconds", label: L("Thời gian P1 (giây)", "P1 time (s)") }, { key: "part2_seconds", label: L("Thời gian P2 (giây)", "P2 time (s)") },
        { key: "chat_turns", label: L("Lượt hỏi", "Chat turns") }, { key: "regenerations", label: L("Tạo lại", "Regenerated") },
        { key: "guard_hits", label: L("Bị chặn", "Guard hits") }, { key: "chat_copy_events", label: L("Sao chép từ chat", "Copies from chat") },
        { key: "paste_events", label: L("Dán", "Pastes") }, { key: "interruptions", label: L("Gián đoạn", "Interruptions") },
        { key: "tutor_version", label: L("Trợ lý", "Tutor") },
        { key: "_", label: "", render: (r) => <Link to={`/staff/chat/${r.attempt_id}`}>{L("Xem log", "Log")}</Link> },
      ]} />
      <p className="muted small">{L("Điểm câu tự luận ngắn được cập nhật sau khi chấm. File xuất ra chỉ gồm các dòng đã chọn, có mã học sinh và không có tên, bỏ học sinh đã rút hoặc chưa đồng ý, và được ghi vào nhật ký. Hãy lưu file ở nơi chỉ nhóm nghiên cứu mở được.", "Short-answer scores update after rating. The exported file holds only the ticked rows, with student codes and no names, leaves out withdrawn or non-consenting students, and is recorded in the audit log. Keep it where only the research team can open it.")}</p>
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
