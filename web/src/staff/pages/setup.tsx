import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useL } from "../../lib/i18n";
import { Busy, CrudTable, ErrorNote, fetchAll, Page, q, Stat, Table, useAsync } from "../../components/ui";
import { download, toCsv } from "../../lib/csv";
import { useMe } from "../StaffApp";

export function Dashboard() {
  const L = useL();
  const { data, error } = useAsync(async () => {
    const [participants, classes, qa, paper, attempts] = await Promise.all([
      fetchAll("participants", "student_code, class_code, status, parental_consent, student_assent"),
      fetchAll("classes", "class_code, school_code, wave_id"),
      fetchAll("questionnaire_attempts", "student_code, round_id, submitted_at"),
      fetchAll("paper_responses", "student_code", (qb) => qb.eq("entry_round", 1)),
      fetchAll("attempts", "student_code, part2_submitted_at"),
    ]);
    return { participants, classes, qa, paper, attempts };
  });

  const rows = useMemo(() => {
    if (!data) return [];
    const qDone = new Set(data.qa.filter((a: any) => a.submitted_at).map((a: any) => a.student_code));
    const pDone = new Set(data.paper.map((p: any) => p.student_code));
    const tDone = new Set(data.attempts.filter((a: any) => a.part2_submitted_at).map((a: any) => a.student_code));
    return data.classes.map((c: any) => {
      const ps = data.participants.filter((p: any) => p.class_code === c.class_code && p.status === "active");
      const consented = ps.filter((p: any) => p.parental_consent && p.student_assent);
      const pct = (n: number) => (consented.length ? `${n} (${Math.round((100 * n) / consented.length)}%)` : "0");
      return {
        wave: c.wave_id, school: c.school_code, class: c.class_code, codes: ps.length,
        consented: consented.length,
        questionnaire: pct(consented.filter((p: any) => qDone.has(p.student_code)).length),
        paper_test: pct(consented.filter((p: any) => pDone.has(p.student_code)).length),
        logged_task: pct(consented.filter((p: any) => tDone.has(p.student_code)).length),
      };
    });
  }, [data]);

  const totals = data && {
    codes: data.participants.filter((p: any) => p.status === "active").length,
    consented: data.participants.filter((p: any) => p.status === "active" && p.parental_consent && p.student_assent).length,
    tasks: data.attempts.filter((a: any) => a.part2_submitted_at).length,
  };

  return (
    <Page title={L("Tổng quan nghiên cứu", "Study dashboard")}>
      <ErrorNote error={error} />
      {totals && (
        <div className="stats">
          <Stat label={L("Mã đang dùng", "Active codes")} value={totals.codes} />
          <Stat label={L("Đã đồng ý", "Consented")} value={totals.consented} />
          <Stat label={L("Bài có trợ lý đã nộp", "Logged tasks done")} value={totals.tasks} />
        </div>
      )}
      <Table rows={rows} />
      <p className="muted small">{L("Tỷ lệ tính trên số học sinh đã có đồng ý của phụ huynh và học sinh.", "Percentages are of students with both parental consent and student assent.")}</p>
    </Page>
  );
}

export function StudySetup() {
  const L = useL();
  const me = useMe();
  const edit = me.role === "pi";
  const [tab, setTab] = useState("waves");
  const tabs: [string, string][] = [
    ["waves", L("Đợt", "Waves")], ["rounds", L("Vòng", "Rounds")], ["schools", L("Trường", "Schools")],
    ["teachers", L("Giáo viên", "Teachers")], ["classes", L("Lớp", "Classes")],
  ];
  return (
    <Page title={L("Đợt, vòng, trường, lớp", "Waves, rounds, schools and classes")}>
      <div className="tabs">{tabs.map(([k, label]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>)}</div>
      {tab === "waves" && <CrudTable table="waves" pk="wave_id" order="wave_id" canEdit={edit} columns={[
        { key: "wave_id", label: "ID", required: true }, { key: "name", label: L("Tên", "Name"), required: true },
        { key: "kind", label: L("Loại", "Kind"), type: "select", options: ["pilot", "main", "followup", "practice"] },
        { key: "starts_on", label: L("Bắt đầu", "Starts"), type: "date" }, { key: "ends_on", label: L("Kết thúc", "Ends"), type: "date" },
        { key: "status", label: L("Trạng thái", "Status"), type: "select", options: ["planned", "active", "closed"] },
      ]} />}
      {tab === "rounds" && <CrudTable table="rounds" pk="round_id" order="round_id" canEdit={edit} columns={[
        { key: "round_id", label: "ID", required: true }, { key: "wave_id", label: L("Đợt", "Wave"), required: true },
        { key: "type", label: L("Loại", "Type"), type: "select", options: ["questionnaire", "paper_test", "logged_task", "resurvey"] },
        { key: "label", label: L("Tên", "Label") }, { key: "sort_order", label: L("Thứ tự", "Order"), type: "number" },
        { key: "opens_at", label: L("Mở", "Opens"), type: "datetime" }, { key: "closes_at", label: L("Đóng", "Closes"), type: "datetime" },
        { key: "status", label: L("Trạng thái", "Status"), type: "select", options: ["planned", "open", "closed"] },
      ]} />}
      {tab === "schools" && <CrudTable table="schools" pk="school_code" order="school_code" canEdit={edit} columns={[
        { key: "school_code", label: L("Mã trường", "School code"), required: true },
        { key: "type", label: L("Loại", "Type"), type: "select", options: ["public", "private"] },
        { key: "setting", label: L("Khu vực", "Setting"), type: "select", options: ["urban", "rural"] },
        { key: "province", label: L("Tỉnh/thành", "Province") },
      ]} />}
      {tab === "teachers" && <CrudTable table="teachers" pk="teacher_code" order="teacher_code" canEdit={edit} columns={[
        { key: "teacher_code", label: L("Mã giáo viên", "Teacher code"), required: true },
        { key: "school_code", label: L("Trường", "School") },
        { key: "interview_consent", label: L("Đồng ý phỏng vấn", "Interview consent"), type: "bool" },
        { key: "note", label: L("Ghi chú (không ghi tên)", "Note (no names)") },
      ]} />}
      {tab === "classes" && <CrudTable table="classes" pk="class_code" order="class_code" canEdit={edit} columns={[
        { key: "class_code", label: L("Mã lớp", "Class code"), required: true },
        { key: "school_code", label: L("Trường", "School"), required: true },
        { key: "wave_id", label: L("Đợt", "Wave"), required: true },
        { key: "grade", label: L("Khối", "Grade"), type: "number" },
        { key: "teacher_code", label: L("Giáo viên", "Teacher") },
      ]} />}
      <p className="muted small">{L("Không ghi tên người thật ở bất kỳ ô nào.", "Never type a real person's name in any field.")}</p>
    </Page>
  );
}

const FLAGS = ["parental_consent", "student_assent", "grades_consent", "interview_consent", "audio_consent"] as const;

export function Participants() {
  const L = useL();
  const me = useMe();
  const pi = me.role === "pi";
  // The PI and the research team see the full table with consent flags. Coders
  // and raters see only codes, classes and status.
  const full = pi || me.role === "team";
  const [classCode, setClassCode] = useState("");
  const classes = useAsync(() => q<any[]>(supabase.rpc("list_account_classes")));
  const list = useAsync(() => (full
    ? fetchAll("participants", "*", (qb) => (classCode ? qb.eq("class_code", classCode) : qb).order("student_code"))
    : q<any[]>(supabase.rpc("list_student_accounts", { p_class_code: classCode || null }))), [classCode, full]);

  const toggle = async (code: string, flag: string, value: boolean) => {
    await q(supabase.from("participants").update({ [flag]: value }).eq("student_code", code));
    list.reload();
  };

  return (
    <Page title={L("Tài khoản học sinh và mã", "Student accounts and codes")} actions={classCode && <Link to={`/staff/slips/${encodeURIComponent(classCode)}`}>{L("In phiếu mã", "Print code slips")}</Link>}>
      <div className="row">
        <label>{L("Lớp", "Class")}
          <select value={classCode} onChange={(e) => setClassCode(e.target.value)}>
            <option value="">{L("Tất cả", "All")}</option>
            {(classes.data ?? []).map((c) => <option key={c.class_code}>{c.class_code}</option>)}
          </select>
        </label>
      </div>
      <ErrorNote error={classes.error} />
      {classCode
        ? <CreateAccounts classCode={classCode} onDone={list.reload} />
        : <p className="muted small">{L("Chọn một lớp để tạo tài khoản học sinh cho lớp đó.", "Choose a class to create student accounts for it.")}</p>}
      {full && (
        <p className="muted small">{L("Đánh dấu đồng ý theo phiếu giấy. Học sinh chưa có đồng ý của phụ huynh và học sinh không vào được bài và không có trong dữ liệu xuất.",
          "Tick consent from the paper forms. Students without both parental consent and student assent cannot sign in and are left out of every export.")}</p>
      )}
      <ErrorNote error={list.error} />
      <Table rows={list.data ?? []} columns={full ? [
        { key: "student_code", label: L("Mã", "Code") },
        { key: "class_code", label: L("Lớp", "Class") },
        ...FLAGS.map((f) => ({
          key: f, label: f.replace("_", " "),
          render: (r: any) => <input type="checkbox" checked={r[f]} disabled={!pi} onChange={(e) => toggle(r.student_code, f, e.target.checked).catch((er) => alert(er.message))} />,
        })),
        { key: "status", label: L("Trạng thái", "Status") },
        { key: "self_code_hash", label: L("Mã dự phòng", "Backup code"), render: (r: any) => (r.self_code_hash ? "✓" : "") },
        ...(pi ? [{
          key: "_w", label: "",
          render: (r: any) => r.status === "active" && (
            <button className="small danger" onClick={async () => {
              const how = prompt(L("Rút khỏi nghiên cứu. Gõ 'sealed' để giữ nhưng không bao giờ xuất, hoặc 'deleted' để xoá dữ liệu.",
                "Withdraw. Type 'sealed' to keep the records but never export them, or 'deleted' to delete them."));
              if (how !== "sealed" && how !== "deleted") return;
              const { error } = await supabase.rpc("withdraw_student", { p_code: r.student_code, p_handling: how });
              if (error) alert(error.message);
              list.reload();
            }}>{L("Rút", "Withdraw")}</button>
          ),
        }] : []),
      ] : [
        { key: "student_code", label: L("Mã", "Code") },
        { key: "class_code", label: L("Lớp", "Class") },
        { key: "status", label: L("Trạng thái", "Status") },
        { key: "created_at", label: L("Ngày tạo", "Created") },
      ]} />
      {pi && <MoveStudent onDone={list.reload} />}
      {pi && <FindBackup />}
    </Page>
  );
}

/** Create student accounts: a number of new IDs, or a list of chosen IDs. */
function CreateAccounts({ classCode, onDone }: { classCode: string; onDone: () => void }) {
  const L = useL();
  const [mode, setMode] = useState<"count" | "ids">("count");
  const [count, setCount] = useState(30);
  const [prefix, setPrefix] = useState("S");
  const [ids, setIds] = useState("");
  const [created, setCreated] = useState<string[] | null>(null);
  const idList = ids.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
  return (
    <div className="card">
      <h3>{L(`Tạo tài khoản học sinh cho lớp ${classCode}`, `Create student accounts for ${classCode}`)}</h3>
      <p className="muted small">{L(
        "Mỗi tài khoản gồm mã số học sinh (ví dụ S0001) và ba ký tự ngẫu nhiên, thành mã in trên phiếu (S0001-K7Q). Học sinh vào bài bằng mã này cùng mã PIN của phiên. Không ghi tên học sinh ở đây.",
        "Each account is a student ID (such as S0001) plus three random characters, which together make the code printed on the slip (S0001-K7Q). Students sign in with this code and the session PIN. Never type a student's name here.")}</p>
      <div className="row">
        <label><input type="radio" checked={mode === "count"} onChange={() => setMode("count")} /> {L("Đánh số tự động", "Number them for me")}</label>
        <label><input type="radio" checked={mode === "ids"} onChange={() => setMode("ids")} /> {L("Dùng mã số tôi chọn", "Use IDs I choose")}</label>
      </div>
      {mode === "count" ? (
        <div className="row">
          <label>{L("Số tài khoản", "How many")}<input type="number" min={1} value={count} onChange={(e) => setCount(Number(e.target.value))} /></label>
          <label>{L("Chữ đầu mã", "Prefix")}<input value={prefix} maxLength={2} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></label>
          <Busy className="primary" disabled={count < 1 || !prefix} onClick={async () => {
            setCreated(await q<string[]>(supabase.rpc("generate_codes", { p_class_code: classCode, p_count: count, p_prefix: prefix })));
            onDone();
          }}>{L("Tạo tài khoản", "Create accounts")}</Busy>
        </div>
      ) : (
        <div>
          <label className="full">{L("Mã số học sinh, mỗi dòng một mã hoặc cách nhau bằng dấu phẩy (một hoặc hai chữ cái và tối đa sáu chữ số)",
            "Student IDs, one per line or separated by commas (one or two letters and up to six digits)")}
            <textarea rows={4} value={ids} onChange={(e) => setIds(e.target.value)} placeholder={"S0101\nS0102\nS0103"} />
          </label>
          <Busy className="primary" disabled={idList.length === 0} onClick={async () => {
            setCreated(await q<string[]>(supabase.rpc("create_student_accounts", { p_class_code: classCode, p_ids: idList })));
            setIds("");
            onDone();
          }}>{L(`Tạo ${idList.length} tài khoản`, `Create ${idList.length} accounts`)}</Busy>
        </div>
      )}
      {created && (
        <div>
          <p className="ok">{L(`Đã tạo ${created.length} tài khoản.`, `${created.length} accounts created.`)}</p>
          <div className="row">
            <button onClick={() => download(`accounts_${classCode}.csv`, toCsv(created.map((c) => ({ student_id: c.split("-")[0], student_code: c, class_code: classCode })),
              ["student_id", "student_code", "class_code"]))}>{L("Tải danh sách (CSV)", "Download the list (CSV)")}</button>
            <Link to={`/staff/slips/${encodeURIComponent(classCode)}`}>{L("In phiếu mã", "Print code slips")}</Link>
          </div>
        </div>
      )}
    </div>
  );
}

function MoveStudent({ onDone }: { onDone: () => void }) {
  const L = useL();
  const [code, setCode] = useState("");
  const [cls, setCls] = useState("");
  return (
    <div className="card">
      <h3>{L("Học sinh chuyển lớp", "Student changed class")}</h3>
      <p className="muted small">{L("Mã giữ nguyên; lịch sử lớp được ghi lại.", "The code stays the same; the class history is recorded.")}</p>
      <div className="row">
        <input placeholder="S0001-K7Q" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <input placeholder="SCH01-11A2" value={cls} onChange={(e) => setCls(e.target.value)} />
        <Busy onClick={async () => { await q(supabase.from("participants").update({ class_code: cls }).eq("student_code", code)); onDone(); }}>
          {L("Chuyển", "Move")}
        </Busy>
      </div>
    </div>
  );
}

function FindBackup() {
  const L = useL();
  const [code, setCode] = useState("");
  const [found, setFound] = useState<string[] | null>(null);
  return (
    <div className="card">
      <h3>{L("Tìm mã khi học sinh mất phiếu", "Find a code for a lost slip")}</h3>
      <p className="muted small">{L("Hỏi học sinh mã dự phòng (ví dụ chữ cái đầu tên mẹ và chữ số cuối số nhà, viết liền). Hệ thống chỉ so khớp dạng băm. Nghiên cứu viên chính xác nhận mọi kết quả với danh sách ngoại tuyến.",
        "Ask the student for their backup code (for example, mother's initial and last digit of the house number, together). The app only compares hashed forms. The PI confirms every match against the offline list.")}</p>
      <div className="row">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="M7" autoComplete="off" />
        <Busy onClick={async () => setFound(await q<string[]>(supabase.rpc("find_by_backup_code", { p_code: code })))}>{L("Tìm", "Find")}</Busy>
      </div>
      {found && <p>{found.length ? found.join(", ") : L("Không thấy.", "No match.")}</p>}
    </div>
  );
}

export function CodeSlips() {
  const L = useL();
  const { classCode } = useParams();
  const { data: all } = useAsync(() => q<any[]>(supabase.rpc("list_student_accounts", { p_class_code: classCode ?? null })), [classCode]);
  const data = (all ?? []).filter((p) => p.status === "active");
  const appUrl = location.href.split("#")[0];
  return (
    <div className="slips-page">
      <div className="no-print row">
        <button className="primary" onClick={() => window.print()}>{L("In", "Print")}</button>
        <Link to="/staff/participants">{L("← Quay lại", "← Back")}</Link>
        <span className="muted small">{L("Nhóm nghiên cứu in và phát tận tay. Cột tên để trống và chỉ ghi tay trên bản giữ ngoại tuyến.",
          "The research team prints and hands these out. The name line is left blank and written by hand only on the copy kept offline.")}</span>
      </div>
      <div className="slips">
        {(data ?? []).map((p: any) => (
          <div className="slip" key={p.student_code}>
            <div className="slip-title">{L("Phiếu mã học sinh", "Student code slip")}</div>
            <div className="slip-code">{p.student_code}</div>
            <div className="small">{L("Trang web", "Website")}: {appUrl}</div>
            <div className="small">{L("Giữ phiếu này cho tất cả các buổi. Không ghi tên lên phiếu.", "Keep this slip for every session. Do not write your name on it.")}</div>
            <div className="slip-cut">✂</div>
          </div>
        ))}
      </div>
    </div>
  );
}
