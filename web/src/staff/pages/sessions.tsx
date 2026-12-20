import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useL } from "../../lib/i18n";
import { Busy, ErrorNote, fmt, Page, q, Stat, Table, useAsync } from "../../components/ui";
import { useMe } from "../StaffApp";

export function Sessions() {
  const L = useL();
  const me = useMe();
  const pi = me.role === "pi";
  const list = useAsync(() => q<any[]>(supabase.from("sessions").select("*, tutor:tutor_configs!sessions_config_id_fkey(name, version, frozen_at)").order("created_at", { ascending: false })));
  const refs = useAsync(async () => ({
    classes: await q<any[]>(supabase.from("classes").select("class_code").order("class_code")),
    rounds: await q<any[]>(supabase.from("rounds").select("round_id, type, wave_id").order("round_id")),
    instruments: await q<any[]>(supabase.from("instruments").select("instrument_id")),
    forms: await q<any[]>(supabase.from("task_forms").select("form_id, language").eq("active", true)),
    configs: await q<any[]>(supabase.from("tutor_configs").select("config_id, name, version, task_language, frozen_at, is_backup").order("name")),
  }));
  const [n, setN] = useState<any>({ teacher_can_open: true });
  const [live, setLive] = useState<Record<string, any>>({});
  const round = refs.data?.rounds.find((r) => r.round_id === n.round_id);
  const kind = round ? (round.type === "logged_task" ? "task" : round.type === "paper_test" ? null : "questionnaire") : null;
  const form = refs.data?.forms.find((f) => f.form_id === n.form_id);
  const configs = (refs.data?.configs ?? []).filter((c) => !form || c.task_language === form.language);

  return (
    <Page title={L("Mở/đóng phiên", "Sessions")}>
      {pi && (
        <div className="card">
          <h3>{L("Lên lịch phiên mới", "Schedule a session")}</h3>
          <div className="editor">
            <label>{L("Lớp", "Class")}<select value={n.class_code ?? ""} onChange={(e) => setN({ ...n, class_code: e.target.value })}>
              <option value="">—</option>{(refs.data?.classes ?? []).map((c) => <option key={c.class_code}>{c.class_code}</option>)}</select></label>
            <label>{L("Vòng", "Round")}<select value={n.round_id ?? ""} onChange={(e) => setN({ ...n, round_id: e.target.value })}>
              <option value="">—</option>{(refs.data?.rounds ?? []).filter((r) => r.type !== "paper_test").map((r) => <option key={r.round_id}>{r.round_id}</option>)}</select></label>
            {kind === "questionnaire" && <label>{L("Công cụ", "Instrument")}<select value={n.instrument_id ?? ""} onChange={(e) => setN({ ...n, instrument_id: e.target.value })}>
              <option value="">—</option>{(refs.data?.instruments ?? []).map((i) => <option key={i.instrument_id}>{i.instrument_id}</option>)}</select></label>}
            {kind === "task" && <>
              <label>{L("Đề", "Task form")}<select value={n.form_id ?? ""} onChange={(e) => setN({ ...n, form_id: e.target.value })}>
                <option value="">—</option>{(refs.data?.forms ?? []).map((f) => <option key={f.form_id}>{f.form_id}</option>)}</select></label>
              <label>{L("Phiên bản trợ lý", "Tutor version")}<select value={n.config_id ?? ""} onChange={(e) => setN({ ...n, config_id: e.target.value })}>
                <option value="">—</option>{configs.map((c) => <option key={c.config_id} value={c.config_id}>{c.name} v{c.version}{c.frozen_at ? " 🔒" : ""}</option>)}</select></label>
              <label>{L("Bản dự phòng (tuỳ chọn)", "Backup version (optional)")}<select value={n.backup_config_id ?? ""} onChange={(e) => setN({ ...n, backup_config_id: e.target.value || null })}>
                <option value="">—</option>{configs.filter((c) => c.is_backup).map((c) => <option key={c.config_id} value={c.config_id}>{c.name} v{c.version}{c.frozen_at ? " 🔒" : ""}</option>)}</select></label>
            </>}
            <label>{L("Dự kiến", "Planned for")}<input type="datetime-local" onChange={(e) => setN({ ...n, scheduled_for: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label>
            <label>{L("Giáo viên được mở/đóng", "Teacher may open and close")}<input type="checkbox" checked={n.teacher_can_open} onChange={(e) => setN({ ...n, teacher_can_open: e.target.checked })} /></label>
          </div>
          <Busy className="primary" disabled={!n.class_code || !kind} onClick={async () => {
            await q(supabase.from("sessions").insert({ ...n, kind }));
            setN({ teacher_can_open: true });
            list.reload();
          }}>{L("Tạo phiên", "Create session")}</Busy>
          <p className="muted small">{L("Bài kiểm tra giấy không cần phiên; nhập ở trang Nhập bài kiểm tra giấy.", "The paper test needs no session; enter it on the Paper test entry page.")}</p>
        </div>
      )}
      <ErrorNote error={list.error} />
      <Table rows={list.data ?? []} columns={[
        { key: "class_code", label: L("Lớp", "Class") }, { key: "round_id", label: L("Vòng", "Round") }, { key: "kind", label: L("Loại", "Kind") },
        { key: "form_id", label: L("Đề", "Form") },
        { key: "tutor", label: L("Trợ lý", "Tutor"), render: (r) => (r.tutor ? `${r.tutor.name} v${r.tutor.version}${r.tutor.frozen_at ? " 🔒" : ""}` : "") },
        { key: "backup_active", label: L("Đang dùng dự phòng", "Backup on") },
        { key: "scheduled_for", label: L("Dự kiến", "Planned") }, { key: "status", label: L("Trạng thái", "Status") },
        { key: "pin", label: "PIN", render: (r) => <b className="mono">{r.pin}</b> },
        { key: "_live", label: L("Trực tiếp", "Live"), render: (r) => live[r.session_id] ? `${live[r.session_id].signed_in}/${live[r.session_id].enrolled} · ✓${live[r.session_id].submitted}` : "" },
        { key: "_a", label: "", render: (r) => (
          <span className="row">
            {r.status !== "open"
              ? <Busy className="small" onClick={async () => { await q(supabase.rpc("open_session", { p_session_id: r.session_id })); list.reload(); }}>{L("Mở", "Open")}</Busy>
              : <Busy className="small" onClick={async () => { await q(supabase.rpc("close_session", { p_session_id: r.session_id })); list.reload(); }}>{L("Đóng", "Close")}</Busy>}
            <Busy className="small" onClick={async () => setLive({ ...live, [r.session_id]: await q(supabase.rpc("session_live_counts", { p_session_id: r.session_id })) })}>↻</Busy>
            {pi && r.backup_config_id && <Busy className="small" onClick={async () => {
              if (!confirm(L("Chuyển phiên này sang bản dự phòng? Thay đổi được ghi lại với từng lượt chat.", "Switch this session to its backup version? The switch is recorded on every affected turn."))) return;
              await q(supabase.rpc("set_backup_active", { p_session_id: r.session_id, p_active: !r.backup_active }));
              list.reload();
            }}>{r.backup_active ? L("Tắt dự phòng", "Backup off") : L("Bật dự phòng", "Backup on")}</Busy>}
            {pi && r.status !== "open" && <button className="small danger" onClick={async () => {
              if (!confirm(L("Xoá phiên này cùng mọi bài làm của nó?", "Delete this session and all work done in it?"))) return;
              const { error } = await supabase.from("sessions").delete().eq("session_id", r.session_id);
              if (error) alert(error.message);
              list.reload();
            }}>{L("Xoá", "Delete")}</button>}
          </span>
        ) },
      ]} />
    </Page>
  );
}

export function Proctor() {
  const L = useL();
  const me = useMe();
  const list = useAsync(() => q<any[]>(supabase.from("sessions").select("session_id, class_code, round_id, kind, status, pin, teacher_can_open, scheduled_for").order("scheduled_for")));
  const [current, setCurrent] = useState<string | null>(null);
  const s = list.data?.find((x) => x.session_id === current);
  const [counts, setCounts] = useState<any>(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!s) return;
    const load = async () => setCounts(await q(supabase.rpc("session_live_counts", { p_session_id: s.session_id })).catch(() => null));
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [s?.session_id]);

  const canControl = me.role === "pi" || s?.teacher_can_open;

  return (
    <Page title={L("Giám sát lớp", "Proctor screen")} actions={<Link to="/staff/guides">{L("Kịch bản tiết học", "Lesson scripts")}</Link>}>
      <ErrorNote error={list.error} />
      <div className="row wrap">
        {(list.data ?? []).map((x) => (
          <button key={x.session_id} className={x.session_id === current ? "on" : ""} onClick={() => setCurrent(x.session_id)}>
            {x.class_code} · {x.round_id} · {x.status}
          </button>
        ))}
      </div>
      {!list.data?.length && <p className="muted">{L("Chưa có phiên nào cho lớp của bạn.", "No sessions for your classes yet.")}</p>}
      {s && (
        <div className="card">
          <h2>{s.class_code} · {s.round_id} ({s.kind === "task" ? L("bài đọc có trợ lý", "reading task") : L("phiếu khảo sát", "questionnaire")})</h2>
          {s.status === "open" ? (
            <div className="pin-board">
              <div className="muted">{L("Mã PIN cho học sinh", "PIN for students")}</div>
              <div className="pin">{s.pin}</div>
              <div className="muted small">{location.href.split("#")[0]}</div>
            </div>
          ) : <p>{L("Phiên đang đóng.", "The session is closed.")}</p>}
          {canControl ? (
            <div className="row">
              {s.status !== "open"
                ? <Busy className="primary" onClick={async () => { await q(supabase.rpc("open_session", { p_session_id: s.session_id })); list.reload(); }}>{L("Mở phiên", "Open session")}</Busy>
                : <Busy onClick={async () => { if (confirm(L("Đóng phiên? Học sinh chưa nộp sẽ bị đăng xuất.", "Close the session? Students who have not submitted will be signed out."))) { await q(supabase.rpc("close_session", { p_session_id: s.session_id })); list.reload(); } }}>{L("Đóng phiên", "Close session")}</Busy>}
            </div>
          ) : <p className="muted small">{L("Nghiên cứu viên chính sẽ mở phiên này.", "The principal investigator opens this session.")}</p>}
          {counts && (
            <div className="stats">
              <Stat label={L("Trong lớp", "Enrolled")} value={counts.enrolled} />
              <Stat label={L("Đã vào", "Signed in")} value={counts.signed_in} />
              <Stat label={L("Đang làm", "Working")} value={counts.working} />
              <Stat label={L("Đã nộp", "Submitted")} value={counts.submitted} />
              <Stat label={L("Mất kết nối", "Disconnected")} value={counts.disconnected} />
            </div>
          )}
          <h3>{L("Ghi chú sự cố", "Incident note")}</h3>
          <div className="row">
            <input className="grow" value={note} onChange={(e) => { setNote(e.target.value); setSaved(false); }} placeholder={L("Ví dụ: mất điện 5 phút lúc 9:10", "e.g. power cut for 5 minutes at 9:10")} />
            <Busy disabled={!note} onClick={async () => { await q(supabase.from("session_incidents").insert({ session_id: s.session_id, note })); setNote(""); setSaved(true); }}>{L("Lưu", "Save")}</Busy>
          </div>
          {saved && <p className="ok small">{L("Đã lưu.", "Saved.")}</p>}
          <p className="muted small">{L("Màn hình này chỉ hiện số lượng, không hiện câu trả lời, mã hay đoạn chat của học sinh nào.", "This screen shows counts only, never any student's answers, code or chat.")} {fmt(new Date().toISOString())}</p>
        </div>
      )}
    </Page>
  );
}
