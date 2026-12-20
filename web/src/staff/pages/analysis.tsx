import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { useL } from "../../lib/i18n";
import { download, joinWide, parseCsv, pivot, sha256, toCsv, type Row } from "../../lib/csv";
import { Busy, CrudTable, ErrorNote, fetchAll, Page, q, Table, useAsync } from "../../components/ui";
import { useMe } from "../StaffApp";


export function Indicators() {
  const L = useL();
  const me = useMe();
  const { data, error, reload } = useAsync(() => fetchAll("indicators", "*", (qb) => qb.order("student_code")));
  const [msg, setMsg] = useState<string | null>(null);
  const load = async (file: File) => {
    const { rows } = parseCsv(await file.text());
    const num = (v: string) => (v === "" || v === undefined ? null : Number(v));
    const clean = rows.map((r) => ({
      student_code: r.student_code, script_version: r.script_version,
      n_turns: num(r.n_turns), share_instrumental: num(r.share_instrumental), share_executive: num(r.share_executive),
      share_verification: num(r.share_verification), attempt_first_rate: num(r.attempt_first_rate), copying_index: num(r.copying_index),
      chat_copy_events: num(r.chat_copy_events), paste_events: num(r.paste_events), ai_supported_score: num(r.ai_supported_score),
      ai_free_score: num(r.ai_free_score), guard_hits: num(r.guard_hits), regenerations: num(r.regenerations),
    }));
    for (let i = 0; i < clean.length; i += 500) {
      await q(supabase.from("indicators").upsert(clean.slice(i, i + 500), { onConflict: "student_code,script_version" }));
    }
    setMsg(L(`Đã nạp ${clean.length} dòng.`, `${clean.length} rows loaded.`));
    reload();
  };
  return (
    <Page title={L("Chỉ số từ nhật ký", "Log indicators")}>
      <p className="muted small">{L("Các chỉ số (tỷ lệ yêu cầu, làm trước khi hỏi, chỉ số sao chép) được tính bằng script có phiên bản trong thư mục analysis/ của kho mã, rồi nạp lại vào đây. Khi bộ mã thay đổi sau thí điểm, chạy lại script với phiên bản mới.",
        "Indicators (request shares, attempt-first, copying index) are computed by the versioned scripts in the repository's analysis/ folder and loaded back here. When the coding scheme changes after the pilot, rerun the script with a new version.")}</p>
      {me.role === "pi" && <label className="file">{L("Nạp indicators.csv", "Load indicators.csv")}<input type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && load(e.target.files[0]).catch((er) => setMsg(er.message))} /></label>}
      {msg && <p className="ok">{msg}</p>}
      <ErrorNote error={error} />
      <Table rows={data ?? []} />
    </Page>
  );
}

export function Matching() {
  const L = useL();
  const { data, error, reload } = useAsync(() => q<any>(supabase.rpc("round_matching_report")));
  return (
    <Page title={L("Ghép mã giữa các vòng", "Round-matching report")} actions={<button onClick={reload}>↻</button>}>
      <ErrorNote error={error} />
      {data && (
        <>
          <p className={data.clear ? "ok" : "error"}>{data.clear ? L("Không còn mã thiếu hay trùng. Có thể xuất dữ liệu.", "No missing or duplicate codes. Exports can go ahead.")
            : L("Còn mã thiếu hoặc có thể trùng. Kiểm tra trước khi xuất.", "Some codes are missing or possibly duplicated. Check before exporting.")}</p>
          <h3>{L("Theo vòng", "By round")}</h3>
          <Table rows={(data.rounds ?? []).map((r: any) => ({ round: r.round_id, expected: r.expected, present: r.present, missing: (r.missing ?? []).join(" ") }))} />
          <h3>{L("Có thể trùng (cùng mã dự phòng)", "Possible duplicates (same backup code)")}</h3>
          <Table rows={(data.possible_duplicates ?? []).map((c: string[]) => ({ codes: c.join(", ") }))} empty={L("Không có.", "None.")} />
          <h3>{L("Học sinh chuyển lớp", "Class changes")}</h3>
          <Table rows={data.class_changes ?? []} empty={L("Không có.", "None.")} />
          <h3>{L("Mã lạ trong các file nhập", "Unknown codes in imports")}</h3>
          <Table rows={data.unknown_codes_in_imports ?? []} empty={L("Không có.", "None.")} />
        </>
      )}
    </Page>
  );
}

export function Interviews() {
  const L = useL();
  const profiles = useAsync(() => fetchAll("indicators", "student_code, script_version, share_instrumental, share_executive, share_verification, attempt_first_rate, copying_index"));
  const consent = useAsync(() => fetchAll("participants", "student_code, interview_consent, audio_consent", (qb) => qb.eq("interview_consent", true)));
  const ok = new Set((consent.data ?? []).map((c: any) => c.student_code));
  return (
    <Page title={L("Lập kế hoạch phỏng vấn", "Interview planner")}>
      <p className="muted small">{L("Chỉ học sinh có đồng ý phỏng vấn mới được mời. Bản ghi âm và bản gỡ băng nằm trong NVivo, không ở đây; ở đây chỉ dùng bí danh.",
        "Only students with interview consent can be invited. Recordings and transcripts stay in NVivo; this page uses pseudonyms only.")}</p>
      <h3>{L("Hồ sơ để chọn có chủ đích (học sinh đã đồng ý)", "Profiles for purposive selection (consenting students)")}</h3>
      <Table rows={(profiles.data ?? []).filter((p: any) => ok.has(p.student_code))} />
      <h3>{L("Danh sách phỏng vấn", "Interview list")}</h3>
      <CrudTable table="interview_records" pk="id" order="created_at" columns={[
        { key: "person_code", label: L("Mã", "Code"), required: true },
        { key: "person_kind", label: L("Đối tượng", "Kind"), type: "select", options: ["student", "teacher"], required: true },
        { key: "selection_profile", label: L("Lý do chọn", "Selection profile") },
        { key: "scheduled_for", label: L("Lịch", "Scheduled"), type: "datetime" },
        { key: "consent_to_record", label: L("Đồng ý ghi âm", "Consent to record"), type: "bool" },
        { key: "status", label: L("Trạng thái", "Status"), type: "select", options: ["proposed", "invited", "scheduled", "done", "declined"] },
        { key: "pseudonym", label: L("Bí danh", "Pseudonym") }, { key: "note", label: L("Ghi chú", "Note") },
      ]} defaults={{ status: "proposed", person_kind: "student" }} />
    </Page>
  );
}

// ---------------------------------------------------------------------------
async function versions() {
  const inst = await q<any[]>(supabase.from("instruments").select("instrument_id, version"));
  const tutors = await q<any[]>(supabase.from("tutor_configs").select("name, version, content_hash, frozen_at").not("frozen_at", "is", null));
  return {
    codebook: inst.map((i) => `${i.instrument_id}-${i.version}`).join("_") || "nocodebook",
    tutor: tutors.map((t) => `${t.name}v${t.version}-${String(t.content_hash).slice(0, 6)}`).join("_") || "nofrozentutor",
  };
}

async function saveExport(name: string, rows: Row[], columns?: string[]) {
  const v = await versions();
  const date = new Date().toISOString().slice(0, 10);
  const file = `${name}_${date}_${v.codebook}_${v.tutor}.csv`.replace(/[^\w.-]+/g, "-");
  const csv = toCsv(rows, columns);
  const hash = await sha256(csv);
  await q(supabase.rpc("log_access", { p_action: "export", p_record_type: name, p_record_id: file, p_detail: { rows: rows.length }, p_file_hash: hash }));
  download(file, csv);
}

async function analysisFile(): Promise<Row[]> {
  const [people, qlong, tasks, paper, ind] = await Promise.all([
    fetchAll("v_participants_export"),
    fetchAll("v_questionnaire_long", "student_code, round_id, item_code, value"),
    fetchAll("v_task_results"),
    fetchAll("v_paper_scores", "student_code, item_id, genre, score, max_score"),
    fetchAll("indicators"),
  ]);
  const base = new Map(people.map((p: any) => [p.student_code, p]));
  const q1 = pivot(qlong.map((r: any) => ({ ...r, col: `${r.round_id}_${r.item_code}` })), "student_code", "col", "value");
  const t = new Map(tasks.map((r: any) => [r.student_code, {
    task_round: r.round_id, task_form: r.form_id, task_language: r.task_language, task_counterbalance: r.counterbalance_label,
    ai_supported_score: r.part1_score, ai_supported_max: r.part1_max, ai_free_score: r.part2_score, ai_free_max: r.part2_max,
    chat_turns: r.chat_turns, guard_hits: r.guard_hits, regenerations: r.regenerations, chat_copy_events: r.chat_copy_events,
    paste_events: r.paste_events, tutor_version: r.tutor_version,
  }]));
  const pItems = pivot(paper.map((r: any) => ({ ...r, col: `paper_${r.item_id}` })), "student_code", "col", "score");
  const pTotals = new Map<string, Row>();
  for (const r of paper as any[]) {
    const row = pTotals.get(r.student_code) ?? { COM: 0, COM_literary: 0, COM_informational: 0 };
    const s = Number(r.score ?? 0);
    row.COM = (row.COM as number) + s;
    row[`COM_${r.genre}`] = ((row[`COM_${r.genre}`] as number) ?? 0) + s;
    pTotals.set(r.student_code, row);
  }
  const latest = new Map<string, Row>();
  for (const r of ind as any[]) {
    const prev = latest.get(r.student_code);
    if (!prev || String(r.script_version) > String(prev.indicator_script)) {
      const { student_code: _s, computed_at: _c, script_version, ...rest } = r;
      latest.set(r.student_code, { indicator_script: script_version, ...rest });
    }
  }
  return joinWide("student_code", base as Map<string, Row>, q1, t as Map<string, Row>, pTotals, pItems, latest)
    .filter((r) => base.has(String(r.student_code)));
}

async function raschFile(): Promise<Row[]> {
  const paper = await fetchAll("v_paper_scores", "student_code, item_id, score");
  return [...pivot(paper, "student_code", "item_id", "score").values()];
}

async function dictionary(): Promise<Row[]> {
  const items = await fetchAll("items", "instrument_id, item_code, construct, subscale, text_vi, text_en, scale_min, scale_max, reverse_scored");
  const rows: Row[] = items.map((i: any) => ({
    variable: `<round>_${i.item_code}`, label_vi: i.text_vi, label_en: i.text_en, values: `${i.scale_min}-${i.scale_max}`,
    missing: "blank = skipped / not shown / invalid", source: `${i.instrument_id} ${i.construct ?? ""} ${i.subscale ?? ""}${i.reverse_scored ? " (reverse)" : ""}`,
  }));
  const fixed: [string, string, string, string][] = [
    ["student_code", "Mã học sinh", "Student code", "participants"],
    ["class_code", "Mã lớp", "Class code", "participants"],
    ["school_code", "Mã trường", "School code", "classes"],
    ["school_type", "Loại trường", "School type (public/private)", "schools"],
    ["school_setting", "Khu vực", "Setting (urban/rural)", "schools"],
    ["gender", "Giới tính (A1)", "Gender (A1)", "questionnaire"],
    ["prior_lit_grade", "Điểm Ngữ văn học kỳ trước", "Previous-semester Literature grade", "school records, with consent"],
    ["ai_supported_score", "Điểm Phần 1 (có trợ lý)", "Part 1 score (with the tutor)", "logged task"],
    ["ai_free_score", "Điểm Phần 2 (không trợ lý)", "Part 2 score (without the tutor)", "logged task"],
    ["chat_turns", "Số lượt hỏi", "Chat turns", "chat log"],
    ["guard_hits", "Số lần trợ lý bị chặn", "Replies blocked by the guard", "chat log"],
    ["regenerations", "Số lần tạo lại", "Regenerated replies", "chat log"],
    ["chat_copy_events", "Số lần sao chép từ chat", "Copy events from the chat", "ui events"],
    ["paste_events", "Số lần dán vào ô trả lời", "Paste events into answer boxes", "answer events"],
    ["COM", "Điểm đọc hiểu bài giấy", "Paper test total (COM)", "paper test"],
    ["COM_literary", "Điểm văn bản văn học", "Literary subscore", "paper test"],
    ["COM_informational", "Điểm văn bản thông tin", "Informational subscore", "paper test"],
    ["share_instrumental", "Tỷ lệ hỏi giải thích/gợi ý", "Share of instrumental requests", "indicators script"],
    ["share_executive", "Tỷ lệ xin đáp án", "Share of executive requests", "indicators script"],
    ["share_verification", "Tỷ lệ kiểm tra cách hiểu", "Share of verification requests", "indicators script"],
    ["attempt_first_rate", "Tỷ lệ làm trước khi hỏi", "Attempt-first rate", "indicators script"],
    ["copying_index", "Chỉ số sao chép", "Copying index", "indicators script"],
  ];
  return [...fixed.map(([variable, label_vi, label_en, source]) => ({ variable, label_vi, label_en, values: "", missing: "blank", source })), ...rows];
}

export function Exports() {
  const L = useL();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => async () => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const checkMatching = async () => {
    const r = await q<any>(supabase.rpc("round_matching_report"));
    if (!r.clear && !confirm(L("Báo cáo ghép mã còn vấn đề. Vẫn xuất?", "The round-matching report is not clear. Export anyway?"))) throw new Error(L("Đã dừng.", "Stopped."));
  };
  const files: [string, string, string, () => Promise<void>][] = [
    ["task_results", L("Kết quả bài có trợ lý", "Logged task results"), L("Một dòng mỗi học sinh", "One row per student"), async () => saveExport("task_results", await fetchAll("v_task_results"))],
    ["chat_log", L("Log chat", "Chat log"), L("Một dòng mỗi lượt", "One row per turn"), async () => saveExport("chat_log", await fetchAll("v_chat_log", "*", (qb) => qb.order("student_code").order("turn_number")))],
    ["chat_tries", L("Mọi lần thử của trợ lý", "Every tutor try"), L("Kể cả câu bị chặn", "Blocked replies included"), async () => saveExport("chat_tries", await fetchAll("v_chat_tries"))],
    ["answer_events", L("Sự kiện trả lời", "Answer events"), L("Bản nháp, dán, chọn phương án", "Drafts, pastes, option changes"), async () => saveExport("answer_events", await fetchAll("v_answer_events", "*", (qb) => qb.order("server_time")))],
    ["ui_events", L("Sự kiện giao diện", "UI events"), L("Sao chép từ chat, đổi tab, mất mạng", "Copies from chat, tab switches, connection"), async () => saveExport("ui_events", await fetchAll("v_ui_events", "*", (qb) => qb.order("server_time")))],
    ["final_answers", L("Câu trả lời cuối", "Final answers"), L("Một dòng mỗi học sinh × câu", "Student × item"), async () => saveExport("final_answers", await fetchAll("v_final_answers"))],
    ["questionnaire_long", L("Phiếu khảo sát (dạng dài)", "Questionnaire (long)"), L("Một dòng mỗi học sinh × câu × vòng", "Student × item × round"), async () => saveExport("questionnaire_long", await fetchAll("v_questionnaire_long"))],
    ["analysis", L("File phân tích", "Analysis file"), L("Một dòng mỗi học sinh, cho CFA/SEM", "One row per student, for CFA and SEM"), async () => { await checkMatching(); await saveExport("analysis", await analysisFile()); }],
    ["rasch", L("File Rasch", "Rasch file"), L("Học sinh × câu bài giấy", "Student × paper item"), async () => saveExport("rasch", await raschFile())],
    ["ratings", L("File chấm", "Rating file"), L("Độ thống nhất người chấm", "Rater agreement"), async () => saveExport("ratings", await fetchAll("v_ratings"))],
    ["coding", L("File mã hoá", "Coding file"), L("Lượt × người mã hoá", "Turn × coder"), async () => saveExport("coding", await fetchAll("v_coding"))],
    ["dictionary", L("Từ điển dữ liệu", "Data dictionary"), L("Tên biến, nhãn hai thứ tiếng", "Variable names, labels in both languages"), async () => saveExport("data_dictionary", await dictionary())],
  ];
  return (
    <Page title={L("Xuất dữ liệu", "Exports")}>
      <p className="muted small">{L("Mọi file đều đã ẩn danh, bỏ học sinh đã rút hoặc chưa đồng ý, ghi phiên bản bộ mã và trợ lý vào tên file, và được ghi vào nhật ký. CSV dùng UTF-8 để giữ dấu tiếng Việt và mở được trong Excel. Script R trong analysis/ chuyển file phân tích sang SPSS và Mplus.",
        "Every file is de-identified, leaves out withdrawn or non-consenting students, carries the codebook and tutor versions in its name, and is recorded in the audit log. CSV is UTF-8 so Vietnamese survives and Excel opens it. The R script in analysis/ turns the analysis file into SPSS and Mplus files.")}</p>
      <ErrorNote error={error} />
      <Table rows={files.map(([k, name, desc, fn]) => ({ k, name, desc, fn }))} columns={[
        { key: "name", label: L("File", "File") }, { key: "desc", label: L("Nội dung", "Contents") },
        { key: "_", label: "", render: (r) => <Busy onClick={run(r.fn)}>{L("Tải", "Download")}</Busy> },
      ]} />
    </Page>
  );
}

export function Reports() {
  const L = useL();
  const classes = useAsync(() => q<any[]>(supabase.from("classes").select("class_code").order("class_code")));
  const [out, setOut] = useState<any[]>([]);
  return (
    <Page title={L("Báo cáo cấp lớp", "Class-level reports")} actions={<button onClick={() => window.print()}>{L("In", "Print")}</button>}>
      <p className="muted small">{L("Chỉ có số liệu cấp lớp. Nhóm dưới 5 học sinh bị ẩn để học sinh có thể kể thật về việc dùng AI.", "Class-level figures only. Groups under five students are hidden, so students can report AI use honestly.")}</p>
      <Busy className="primary" onClick={async () => {
        const rows = [];
        for (const c of classes.data ?? []) rows.push(await q<any>(supabase.rpc("class_summary", { p_class_code: c.class_code })));
        setOut(rows);
      }}>{L("Tạo báo cáo", "Build reports")}</Busy>
      <Table rows={out.map((r) => r.suppressed ? { class_code: r.class_code, note: L(`Ẩn (dưới ${r.min_group} học sinh)`, `Hidden (fewer than ${r.min_group} students)`) } : r)} />
    </Page>
  );
}
