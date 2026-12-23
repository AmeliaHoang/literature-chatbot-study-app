import { useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useL, useLang } from "../../lib/i18n";
import { Busy, ErrorNote, fetchAll, Page, q, Table, useAsync } from "../../components/ui";
import { useMe } from "../StaffApp";

export function PaperEntry() {
  const L = useL();
  const me = useMe();
  const classes = useAsync(() => q<any[]>(supabase.from("classes").select("class_code").order("class_code")));
  const items = useAsync(() => q<any[]>(supabase.from("test_items").select("item_id, passage_id, number, type, max_score").eq("form", "paper").order("passage_id").order("number")));
  const [cls, setCls] = useState("");
  const [entryRound, setEntryRound] = useState<1 | 2>(1);
  const students = useAsync(async () => (cls ? fetchAll("participants", "student_code", (qb) => qb.eq("class_code", cls).eq("status", "active").order("student_code")) : []), [cls]);
  const [code, setCode] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const load = async (c: string) => {
    setCode(c);
    setMsg(null);
    const rows = await q<any[]>(supabase.from("paper_responses").select("item_id, raw_response").eq("student_code", c).eq("entry_round", entryRound));
    setValues(Object.fromEntries(rows.map((r) => [r.item_id, r.raw_response ?? ""])));
  };

  const save = async () => {
    const rows = (items.data ?? []).map((i) => ({
      student_code: code, item_id: i.item_id, entry_round: entryRound,
      raw_response: (values[i.item_id] ?? "").trim() || null,
    }));
    await q(supabase.from("paper_responses").upsert(rows, { onConflict: "student_code,item_id,entry_round" }));
    setMsg(L(`Đã lưu ${code}.`, `${code} saved.`));
  };

  const research = me.role === "pi" || me.role === "team";

  return (
    <Page title={L("Nhập bài kiểm tra giấy", "Paper test entry")}>
      <div className="row">
        <label>{L("Lớp", "Class")}<select value={cls} onChange={(e) => { setCls(e.target.value); setCode(""); }}>
          <option value="">—</option>{(classes.data ?? []).map((c) => <option key={c.class_code}>{c.class_code}</option>)}</select></label>
        <label>{L("Lần nhập", "Entry")}<select value={entryRound} onChange={(e) => { setEntryRound(Number(e.target.value) as 1 | 2); setCode(""); }}>
          <option value={1}>{L("Lần 1", "First entry")}</option><option value={2}>{L("Lần 2 (kiểm tra)", "Second entry (check)")}</option></select></label>
      </div>
      {!items.data?.length && <p className="muted">{L("Chưa có câu hỏi nào dùng cho bài kiểm tra giấy (Quản lý đề → Câu hỏi → Dùng cho: paper).", "No paper-test items yet (Content → Items → Used in: paper).")}</p>}
      {cls && (
        <div className="split">
          <div className="list">
            {(students.data ?? []).map((s: any) => (
              <button key={s.student_code} className={s.student_code === code ? "on" : ""} onClick={() => load(s.student_code)}>{s.student_code}</button>
            ))}
          </div>
          {code && (
            <div className="card grow">
              <h3>{code} · {L(`lần nhập ${entryRound}`, `entry ${entryRound}`)}</h3>
              <div className="entry-grid">
                {(items.data ?? []).map((i) => (
                  <label key={i.item_id}>
                    {i.passage_id} · {i.number} ({i.type.toUpperCase()})
                    {i.type === "mc"
                      ? <input value={values[i.item_id] ?? ""} maxLength={1} onChange={(e) => setValues({ ...values, [i.item_id]: e.target.value.toUpperCase().replace(/[^A-D]/g, "") })} />
                      : <textarea rows={2} value={values[i.item_id] ?? ""} onChange={(e) => setValues({ ...values, [i.item_id]: e.target.value })} />}
                  </label>
                ))}
              </div>
              <Busy className="primary" onClick={save}>{L("Lưu", "Save")}</Busy>
              {msg && <span className="ok"> {msg}</span>}
            </div>
          )}
        </div>
      )}
      {research && <DoubleEntry />}
    </Page>
  );
}

function DoubleEntry() {
  const L = useL();
  const { data } = useAsync(() => fetchAll("v_paper_double_entry", "*", (qb) => qb.eq("mismatch", true)));
  return (
    <>
      <h3>{L("Lệch giữa hai lần nhập", "Double-entry mismatches")}</h3>
      <Table rows={data ?? []} empty={L("Không có chỗ lệch.", "No mismatches.")} />
    </>
  );
}

function useStaff(role: string) {
  return useAsync(() => q<any[]>(supabase.from("staff_users").select("user_id, email, display_label").eq("role", role).eq("active", true)));
}

function PickStaff({ role, value, onChange }: { role: string; value: string[]; onChange: (v: string[]) => void }) {
  const staff = useStaff(role);
  return (
    <span className="row wrap">
      {(staff.data ?? []).map((s) => (
        <label key={s.user_id} className="inline">
          <input type="checkbox" checked={value.includes(s.user_id)} onChange={(e) => onChange(e.target.checked ? [...value, s.user_id] : value.filter((x) => x !== s.user_id))} />
          {s.display_label || s.email}
        </label>
      ))}
    </span>
  );
}

export function Rating() {
  const L = useL();
  const me = useMe();
  const pi = me.role === "pi";
  const queue = useAsync(() => (me.role === "rater" ? q<any[]>(supabase.rpc("rater_queue")) : Promise.resolve([])));
  const [scores, setScores] = useState<Record<string, string>>({});
  const [raters, setRaters] = useState<string[]>([]);
  const [source, setSource] = useState("task");
  const [share, setShare] = useState(0.2);
  const [result, setResult] = useState<any>(null);
  const agreement = useAsync(async () => (me.role !== "rater" ? q<any>(supabase.rpc("rating_agreement", { p_source: source })) : null), [source]);

  return (
    <Page title={L("Chấm câu tự luận ngắn", "Short-answer rating")}>
      {me.role === "rater" && (
        <>
          <p className="muted small">{L("Bạn không biết câu trả lời của ai. Chấm theo hướng dẫn chấm.", "You do not know whose answer this is. Score against the rubric.")}</p>
          {(queue.data ?? []).length === 0 && <p>{L("Không còn câu nào cần chấm.", "Nothing left to rate.")}</p>}
          {(queue.data ?? []).map((r) => (
            <div key={r.rating_id} className="card">
              <p className="muted small">{r.passage_title}</p>
              <p><b>{r.item_stem}</b></p>
              <p className="answer">{r.response_text || <i>{L("(bỏ trống)", "(blank)")}</i>}</p>
              <details><summary>{L("Hướng dẫn chấm", "Rubric")}</summary><p>{r.rubric}</p></details>
              <div className="row">
                {Array.from({ length: r.max_score + 1 }, (_, i) => i).map((s) => (
                  <label key={s} className="inline"><input type="radio" name={r.rating_id} checked={scores[r.rating_id] === String(s)} onChange={() => setScores({ ...scores, [r.rating_id]: String(s) })} />{s}</label>
                ))}
                <Busy disabled={scores[r.rating_id] === undefined} onClick={async () => {
                  await q(supabase.rpc("save_rating", { p_rating_id: r.rating_id, p_score: Number(scores[r.rating_id]) }));
                  queue.reload();
                }}>{L("Lưu", "Save")}</Busy>
              </div>
            </div>
          ))}
        </>
      )}
      {me.role !== "rater" && (
        <>
          <label>{L("Nguồn", "Source")}<select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="task">{L("Bài có trợ lý", "Logged task")}</option><option value="paper">{L("Bài giấy", "Paper test")}</option></select></label>
          {pi && (
            <div className="card">
              <h3>{L("Phân công chấm", "Assign ratings")}</h3>
              <PickStaff role="rater" value={raters} onChange={setRaters} />
              <label>{L("Tỷ lệ chấm hai người", "Share double-rated")}<input type="number" step={0.05} min={0} max={1} value={share} onChange={(e) => setShare(Number(e.target.value))} /></label>
              <Busy className="primary" disabled={!raters.length} onClick={async () => setResult(await q(supabase.rpc("assign_ratings", { p_rater_ids: raters, p_source: source, p_sample_share: share })))}>
                {L("Phân công các câu chưa chấm", "Assign unrated answers")}</Busy>
              {result && <p className="ok">{JSON.stringify(result)}</p>}
            </div>
          )}
          <h3>{L("Độ thống nhất giữa người chấm", "Rater agreement")}</h3>
          <Table rows={agreement.data ? [agreement.data] : []} />
        </>
      )}
    </Page>
  );
}

export function Coding() {
  const L = useL();
  const { lang } = useLang();
  const me = useMe();
  const pi = me.role === "pi";
  const scheme = useAsync(() => q<any[]>(supabase.from("coding_schemes").select("*").eq("active", true).order("created_at", { ascending: false })));
  const active = scheme.data?.[0];
  const queue = useAsync(() => (me.role === "coder" ? q<any[]>(supabase.rpc("coder_queue")) : Promise.resolve([])));
  const [round, setRound] = useState(1);
  const agreement = useAsync(async () => (me.role !== "coder" ? q<any>(supabase.rpc("coding_agreement", { p_round: round })) : null), [round]);
  const [coders, setCoders] = useState<string[]>([]);
  const [share, setShare] = useState(0.2);
  const [result, setResult] = useState<any>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const turn = queue.data?.[0];

  return (
    <Page title={L("Mã hoá lượt hỏi", "Coding workbench")}>
      {me.role === "coder" && active && (
        <>
          <p className="muted small">{L(`Còn ${queue.data?.length ?? 0} lượt.`, `${queue.data?.length ?? 0} turns left.`)} {L("Bạn không thấy mã học sinh, lớp hay điểm.", "You do not see student codes, classes or scores.")}</p>
          {turn ? (
            <div className="card">
              {turn.prior_context?.length > 0 && (
                <details><summary>{L("Hai lượt trước", "Two turns before")}</summary>
                  {turn.prior_context.map((c: any, i: number) => <div key={i} className="small"><div className="bubble me">{c.student}</div><div className="bubble tutor">{c.tutor}</div></div>)}
                </details>
              )}
              {turn.item_stem && <p className="muted small">{L("Câu học sinh chọn", "Question tagged")}: {turn.item_stem}</p>}
              <div className="bubble me big">{turn.student_message}</div>
              <details><summary>{L("Trợ lý trả lời", "Tutor reply")}</summary><div className="bubble tutor">{turn.text_shown}</div></details>
              <input className="grow" placeholder={L("Ghi chú (tuỳ chọn)", "Note (optional)")} value={notes[turn.turn_id] ?? ""} onChange={(e) => setNotes({ ...notes, [turn.turn_id]: e.target.value })} />
              <div className="row wrap">
                {active.codes.map((c: any) => (
                  <Busy key={c.code} onClick={async () => {
                    await q(supabase.rpc("save_prompt_code", { p_turn_id: turn.turn_id, p_round: turn.coding_round, p_scheme_id: active.scheme_id, p_code: c.code, p_note: notes[turn.turn_id] ?? null }));
                    queue.reload();
                  }}>{lang === "vi" ? c.label_vi : c.label_en}</Busy>
                ))}
              </div>
              <details><summary>{L("Định nghĩa", "Definitions")}</summary>
                <ul>{active.codes.map((c: any) => <li key={c.code}><b>{lang === "vi" ? c.label_vi : c.label_en}</b>: {c.definition}</li>)}</ul>
              </details>
            </div>
          ) : <p>{L("Đã mã hoá xong các lượt được giao.", "All assigned turns are coded.")}</p>}
        </>
      )}
      {me.role !== "coder" && (
        <>
          <label>{L("Vòng mã hoá", "Coding round")}<input type="number" min={1} value={round} onChange={(e) => setRound(Number(e.target.value))} /></label>
          {pi && (
            <div className="card">
              <h3>{L("Phân công", "Assign turns")}</h3>
              <PickStaff role="coder" value={coders} onChange={setCoders} />
              <label>{L("Tỷ lệ mã hoá kép", "Share double-coded")}<input type="number" step={0.05} min={0} max={1} value={share} onChange={(e) => setShare(Number(e.target.value))} /></label>
              <Busy className="primary" disabled={coders.length !== 2} onClick={async () => setResult(await q(supabase.rpc("assign_coding", { p_coder_ids: coders, p_sample_share: share, p_round: round })))}>
                {L("Phân công các lượt chưa giao (chọn 2 người)", "Assign unassigned turns (pick 2 coders)")}</Busy>
              {result && <p className="ok">{JSON.stringify(result)}</p>}
            </div>
          )}
          <h3>{L("Độ thống nhất (kappa, mục tiêu ≥ .70)", "Agreement (kappa, target ≥ .70)")}</h3>
          <Table rows={agreement.data ? [agreement.data] : []} />
          {active && <Disagreements round={round} scheme={active} canResolve={pi} />}
        </>
      )}
    </Page>
  );
}

function Disagreements({ round, scheme, canResolve }: { round: number; scheme: any; canResolve: boolean }) {
  const L = useL();
  const { data, reload } = useAsync(async () => {
    const codes = await fetchAll("v_coding", "*", (qb) => qb.eq("coding_round", round).eq("is_reliability_sample", true));
    const turns = await fetchAll("chat_turns", "turn_id, message_sent_to_model");
    return { codes, turns };
  }, [round]);
  const rows = useMemo(() => {
    if (!data) return [];
    const by = new Map<string, any[]>();
    for (const c of data.codes) by.set(c.turn_id, [...(by.get(c.turn_id) ?? []), c]);
    const msg = new Map(data.turns.map((t: any) => [t.turn_id, t.message_sent_to_model]));
    return [...by].filter(([, cs]) => cs.length === 2 && cs[0].code !== cs[1].code)
      .map(([turn_id, cs]) => ({ turn_id, message: msg.get(turn_id), coder_a: cs[0].code, coder_b: cs[1].code, final: cs[0].final_code }));
  }, [data]);
  return (
    <>
      <h3>{L("Xem xét chỗ bất đồng", "Disagreement review")}</h3>
      <Table rows={rows} empty={L("Không có bất đồng.", "No disagreements.")} columns={[
        { key: "message", label: L("Lượt hỏi", "Message") }, { key: "coder_a", label: "A" }, { key: "coder_b", label: "B" },
        { key: "final", label: L("Thống nhất", "Agreed"), render: (r) => canResolve ? (
          <select value={r.final ?? ""} onChange={async (e) => {
            await supabase.from("prompt_codes_final").upsert({ turn_id: r.turn_id, coding_round: round, scheme_id: scheme.scheme_id, code: e.target.value }, { onConflict: "turn_id,coding_round" });
            reload();
          }}>
            <option value="">—</option>{scheme.codes.map((c: any) => <option key={c.code}>{c.code}</option>)}
          </select>
        ) : r.final },
      ]} />
      <ErrorNote error={null} />
    </>
  );
}

interface SaRow {
  attempt_id: string; student_code: string; class_code: string; round_id: string; form_id: string;
  item_id: string; item_number: number; part: string; stem: string; rubric: string | null; model_answer: string | null;
  max_score: number; response: string | null; final_score: number | null; grade_source: string | null;
  graded_by_label: string | null; graded_at: string | null;
}

/** Score steps offered for a short answer: whole and half points up to the maximum. */
export function scoreSteps(max: number): number[] {
  const out: number[] = [];
  for (let s = 0; s <= max + 1e-9; s += 0.5) out.push(Math.round(s * 2) / 2);
  return out;
}

export function GradeShortAnswers() {
  const L = useL();
  const me = useMe();
  const [round, setRound] = useState("");
  const [cls, setCls] = useState("");
  const [item, setItem] = useState("");
  const [onlyUngraded, setOnlyUngraded] = useState(true);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  // The full list (for the drop-downs and the count), filtered on the page.
  const all = useAsync(() => q<SaRow[]>(supabase.rpc("sa_grading_list", { p_round: null, p_class: null, p_item: null, p_only_ungraded: false })));
  const rows = all.data ?? [];
  const uniq = (xs: string[]) => [...new Set(xs)].sort();
  const items = useMemo(() => {
    const m = new Map<string, SaRow>();
    for (const r of rows) if (!m.has(r.item_id)) m.set(r.item_id, r);
    return [...m.values()].sort((a, b) => a.item_id.localeCompare(b.item_id));
  }, [rows]);
  const shown = rows.filter((r) => (!round || r.round_id === round) && (!cls || r.class_code === cls) && (!item || r.item_id === item)
    && (!onlyUngraded || r.final_score === null));
  const inScope = rows.filter((r) => (!round || r.round_id === round) && (!cls || r.class_code === cls) && (!item || r.item_id === item));
  const graded = inScope.filter((r) => r.final_score !== null).length;
  const key = (r: SaRow) => `${r.attempt_id}/${r.item_id}`;
  const save = async (r: SaRow, score: number | null) => {
    setSaveError(null);
    try {
      await q(supabase.rpc("grade_short_answer", { p_attempt_id: r.attempt_id, p_item_id: r.item_id, p_score: score }));
      setDraft((d) => { const n = { ...d }; delete n[key(r)]; return n; });
      await all.reload();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Page title={L("Chấm câu trả lời ngắn", "Grade short answers")}>
      <p className="muted small">{L(
        "Chấm câu trả lời ngắn của bài làm có trợ lý theo hướng dẫn chấm. Điểm lưu ở đây là điểm cuối cùng và hiện ngay ở trang Xem kết quả. Chỉ hiện học sinh đã đồng ý và các phần đã nộp; giáo viên chỉ thấy lớp của mình. Mọi lần chấm được ghi nhật ký.",
        "Grade the short answers from the logged task against the rubric. A grade saved here is the final score and shows at once on the Results page. Only consenting students and submitted parts are listed; teachers see only their own classes. Every grade is recorded in the audit log.")}</p>
      {me.role === "teacher" && <p className="muted small">{L("Bạn chỉ thấy mã học sinh, không có tên.", "You see student codes only, never names.")}</p>}
      <div className="row">
        <label>{L("Vòng", "Round")}<select value={round} onChange={(e) => setRound(e.target.value)}>
          <option value="">{L("Tất cả các vòng", "All rounds")}</option>
          {uniq(rows.map((r) => r.round_id)).map((x) => <option key={x} value={x}>{x}</option>)}
        </select></label>
        <label>{L("Lớp", "Class")}<select value={cls} onChange={(e) => setCls(e.target.value)}>
          <option value="">{L("Tất cả các lớp", "All classes")}</option>
          {uniq(rows.map((r) => r.class_code)).map((x) => <option key={x} value={x}>{x}</option>)}
        </select></label>
        <label>{L("Câu hỏi", "Question")}<select value={item} onChange={(e) => setItem(e.target.value)}>
          <option value="">{L("Tất cả các câu", "All questions")}</option>
          {items.map((i) => <option key={i.item_id} value={i.item_id}>{i.item_id} · {L("câu", "Q")} {i.item_number}</option>)}
        </select></label>
        <label className="inline"><input type="checkbox" checked={onlyUngraded} onChange={(e) => setOnlyUngraded(e.target.checked)} />{L("Chỉ câu chưa chấm", "Ungraded only")}</label>
      </div>
      <p><b>{L(`Đã chấm ${graded} / ${inScope.length}`, `${graded} of ${inScope.length} graded`)}</b></p>
      <ErrorNote error={all.error ?? saveError} />
      {all.loading && !all.data && <p className="muted">…</p>}
      {!all.loading && shown.length === 0 && <p>{onlyUngraded ? L("Không còn câu nào cần chấm ở đây.", "Nothing left to grade here.") : L("Không có câu trả lời nào.", "No answers here.")}</p>}
      {shown.map((r) => {
        const k = key(r);
        const value = draft[k] ?? (r.final_score === null ? "" : String(r.final_score));
        const changed = draft[k] !== undefined && draft[k] !== (r.final_score === null ? "" : String(r.final_score));
        return (
          <div key={k} className="card">
            <p className="muted small">{r.student_code} · {r.class_code} · {r.round_id} · {r.form_id} · {r.part === "part1" ? L("Phần 1 (có trợ lý)", "Part 1 (with tutor)") : L("Phần 2 (tự làm)", "Part 2 (alone)")}</p>
            <p><b>{L("Câu", "Q")} {r.item_number}. {r.stem}</b></p>
            <p className="answer">{r.response?.trim() ? r.response : <i>{L("(bỏ trống)", "(blank)")}</i>}</p>
            <details><summary>{L("Hướng dẫn chấm và đáp án mẫu", "Rubric and model answer")}</summary>
              {r.rubric && <p>{r.rubric}</p>}
              {r.model_answer && <p className="muted"><i>{L("Đáp án mẫu: ", "Model answer: ")}</i>{r.model_answer}</p>}
            </details>
            <div className="row">
              {scoreSteps(Number(r.max_score)).map((s) => (
                <label key={s} className="inline"><input type="radio" name={k} checked={value !== "" && Number(value) === s} onChange={() => setDraft({ ...draft, [k]: String(s) })} />{s}</label>
              ))}
              <span className="muted small">/ {r.max_score}</span>
              <Busy className="primary" disabled={!changed || value === ""} onClick={() => save(r, Number(value))}>{L("Lưu điểm", "Save grade")}</Busy>
              {r.final_score !== null && <Busy onClick={() => save(r, null)}>{L("Xoá điểm", "Clear grade")}</Busy>}
            </div>
            {r.final_score !== null && (
              <p className="muted small">{r.grade_source === "ratings"
                ? L("Điểm từ người chấm độc lập (trung bình).", "Score from the blinded raters (mean).")
                : L(`Đã chấm: ${r.final_score} · bởi ${r.graded_by_label ?? "?"} · ${r.graded_at ? new Date(r.graded_at).toLocaleString() : ""}`,
                    `Graded ${r.final_score} by ${r.graded_by_label ?? "?"} · ${r.graded_at ? new Date(r.graded_at).toLocaleString() : ""}`)}</p>
            )}
          </div>
        );
      })}
    </Page>
  );
}
