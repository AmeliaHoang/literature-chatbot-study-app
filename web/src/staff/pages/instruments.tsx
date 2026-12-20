import { useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useL } from "../../lib/i18n";
import { cronbachAlpha, download, isStraightLine, parseCsv, pivot, sha256, toCsv } from "../../lib/csv";
import { parseCodebook, responseTemplateColumns, type CodebookResult } from "../../lib/codebook";
import { Busy, CrudTable, ErrorNote, fetchAll, Page, q, Table, useAsync } from "../../components/ui";
import { useMe } from "../StaffApp";

function useInstruments() {
  return useAsync(() => q<any[]>(supabase.from("instruments").select("*").order("instrument_id")));
}
function useRounds() {
  return useAsync(() => q<any[]>(supabase.from("rounds").select("*").order("round_id")));
}

export function Instruments() {
  const L = useL();
  const me = useMe();
  const instruments = useInstruments();
  const [id, setId] = useState<string>("");
  const current = id || instruments.data?.[0]?.instrument_id || "";
  const [msg, setMsg] = useState<string | null>(null);
  const [ver, setVer] = useState(0);

  const importTranslations = async (file: File) => {
    const { rows } = parseCsv(await file.text());
    let n = 0;
    for (const r of rows) {
      if (!r.item_code) continue;
      const patch: Record<string, string> = {};
      if (r.text_vi !== undefined) patch.text_vi = r.text_vi;
      if (r.text_en !== undefined) patch.text_en = r.text_en;
      if (!Object.keys(patch).length) continue;
      await q(supabase.from("items").update(patch).eq("instrument_id", current).eq("item_code", r.item_code));
      n++;
    }
    setMsg(L(`Đã cập nhật ${n} câu.`, `${n} items updated.`));
  };

  return (
    <Page title={L("Công cụ và bộ mã", "Instruments and codebook")}>
      {me.role === "pi" && <CodebookUpload onSaved={(iid) => { instruments.reload(); setId(iid); setVer((v) => v + 1); }} />}
      <h2>{L("Các phiên bản phiếu khảo sát", "Questionnaire versions")}</h2>
      <p className="muted small">{L(
        "Mỗi dòng là một phiên bản. Các phiên bản của cùng một phiếu có chung “Nhóm”. Trạng thái: nháp (đang soạn), đang dùng, ngừng dùng. Khoá một phiên bản để không ai sửa được câu hỏi.",
        "Each row is one version. Versions of the same questionnaire share a “Family”. Status: draft (being written), active (in use), retired (no longer used). Lock a version so nobody can change its questions.")}</p>
      <CrudTable key={`inst-${ver}`} table="instruments" pk="instrument_id" canEdit={me.role === "pi"}
        onDelete={async (keys) => {
          for (const k of keys) await q(supabase.rpc("delete_instrument_version", { p_instrument_id: k }));
          instruments.reload();
        }}
        columns={[
          { key: "instrument_id", label: "ID", required: true }, { key: "version", label: L("Phiên bản", "Version"), required: true },
          { key: "family", label: L("Nhóm", "Family") },
          { key: "status", label: L("Trạng thái", "Status"), type: "select", options: ["draft", "active", "retired"] },
          { key: "based_on", label: L("Sao từ", "Copied from"), readOnly: true },
          { key: "title_vi", label: L("Tên (VI)", "Title (VI)") }, { key: "title_en", label: L("Tên (EN)", "Title (EN)") },
          { key: "approved_on", label: L("Ngày duyệt", "Approved on"), type: "date" }, { key: "locked", label: L("Khoá", "Locked"), type: "bool" },
          { key: "notes", label: L("Ghi chú", "Notes"), type: "textarea", hideInTable: true },
        ]} />
      {me.role === "pi" && <NewVersion instruments={instruments.data ?? []} onMade={(iid) => { instruments.reload(); setId(iid); setVer((v) => v + 1); }} />}
      <div className="row">
        <label>{L("Công cụ", "Instrument")}
          <select value={current} onChange={(e) => setId(e.target.value)}>
            {(instruments.data ?? []).map((i) => <option key={i.instrument_id}>{i.instrument_id}</option>)}
          </select>
        </label>
        {me.role === "pi" && (
          <label className="file">{L("Nhập bản dịch (CSV: item_code, text_vi, text_en)", "Import wording (CSV: item_code, text_vi, text_en)")}
            <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && importTranslations(e.target.files[0]).catch((er) => setMsg(er.message))} />
          </label>
        )}
      </div>
      {current && (
        <button onClick={async () => {
          const rows = await q<any[]>(supabase.from("items").select("item_code, sort_order").eq("instrument_id", current));
          download(`responses_${current}.csv`, toCsv([], responseTemplateColumns(rows)));
        }}>{L("Tải tệp nhập câu trả lời trống", "Download blank response file")}</button>
      )}
      {msg && <p className="ok">{msg}</p>}
      <p className="muted small">{L("Học sinh thấy câu tiếng Việt nếu có; nếu ô tiếng Việt trống, câu tiếng Anh sẽ hiện ra. Hãy nhập bản dịch đã được duyệt trước khi mở phiên.",
        "Students see the Vietnamese wording when it exists, and the English otherwise. Enter the approved translation before opening any session.")}</p>
      {current && <h2>{L(`Câu hỏi của ${current}`, `Questions in ${current}`)}</h2>}
      {current && me.role === "pi" && (
        <p className="muted small">{L(
          "Thêm một câu bằng nút “Thêm”. Thêm nhiều câu một lúc bằng cách tải tệp bộ mã ở trên với mã ID của phiên bản này: câu có mã mới được thêm, câu trùng mã được cập nhật. Đánh dấu nhiều câu rồi bấm “Xoá các dòng đã chọn” để xoá hàng loạt. Câu đã có câu trả lời thì không xoá được; hãy tạo phiên bản mới.",
          "Add one question with “Add”. Add many at once by uploading a codebook file above with this version's ID: new codes are added and matching codes are updated. Tick several questions and press “Delete selected” to delete in bulk. Questions that already have answers cannot be deleted; make a new version instead.")}</p>
      )}
      {current && <CrudTable key={`${current}-${ver}`} table="items" pk="item_code" filter={{ instrument_id: current }} order="sort_order"
        canEdit={me.role === "pi"} defaults={{ instrument_id: current }} bulk
        onDelete={(keys) => q(supabase.rpc("delete_items", { p_instrument_id: current, p_item_codes: keys }))}
        columns={[
          { key: "item_code", label: L("Mã", "Code"), required: true }, { key: "part", label: L("Phần", "Part"), required: true },
          { key: "sort_order", label: "#", type: "number", required: true },
          { key: "construct", label: L("Cấu trúc", "Construct") }, { key: "subscale", label: L("Thang con", "Subscale") },
          { key: "target_dimension", label: L("Chiều", "Dimension") }, { key: "orientation", label: "M/P", type: "select", options: ["M", "P"] },
          { key: "source", label: L("Nguồn", "Source") },
          { key: "text_vi", label: L("Câu (VI)", "Wording (VI)"), type: "textarea" },
          { key: "text_en", label: L("Câu (EN)", "Wording (EN)"), type: "textarea" },
          { key: "response_kind", label: L("Kiểu", "Kind"), type: "select", options: ["likert", "choice"], hideInTable: true },
          { key: "scale_min", label: "min", type: "number", hideInTable: true }, { key: "scale_max", label: "max", type: "number", hideInTable: true },
          { key: "scale_labels_vi", label: L("Nhãn thang (VI)", "Scale labels (VI)"), type: "array", hideInTable: true },
          { key: "scale_labels_en", label: L("Nhãn thang (EN)", "Scale labels (EN)"), type: "array", hideInTable: true },
          { key: "choices", label: L("Lựa chọn (JSON)", "Choices (JSON)"), type: "json", hideInTable: true },
          { key: "reverse_scored", label: L("Đảo điểm", "Reverse"), type: "bool" }, { key: "is_marker", label: "Marker", type: "bool" },
          { key: "part_title_vi", label: L("Tên phần (VI)", "Part title (VI)"), hideInTable: true },
          { key: "part_title_en", label: L("Tên phần (EN)", "Part title (EN)"), hideInTable: true },
          { key: "stem_vi", label: L("Câu dẫn (VI)", "Lead-in (VI)"), hideInTable: true },
          { key: "stem_en", label: L("Câu dẫn (EN)", "Lead-in (EN)"), hideInTable: true },
        ]} />}
    </Page>
  );
}

function NewVersion({ instruments, onMade }: { instruments: any[]; onMade: (id: string) => void }) {
  const L = useL();
  const [from, setFrom] = useState("");
  const [newId, setNewId] = useState("");
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const src = from || instruments[0]?.instrument_id || "";
  return (
    <div className="card">
      <h3>{L("Tạo phiên bản mới", "Make a new version")}</h3>
      <p className="muted small">{L(
        "Sao chép một phiên bản cùng tất cả câu hỏi thành một bản nháp mới. Câu trả lời cũ vẫn gắn với phiên bản cũ. Sửa, thêm hoặc xoá câu trong bản mới, rồi đặt trạng thái “active” khi dùng.",
        "Copy a version, with all its questions, into a new draft. Earlier answers stay with the earlier version. Edit, add or delete questions in the new one, then set its status to “active” when you use it.")}</p>
      <div className="row">
        <label>{L("Sao từ", "Copy from")}
          <select value={src} onChange={(e) => setFrom(e.target.value)}>
            {instruments.map((i) => <option key={i.instrument_id} value={i.instrument_id}>{i.instrument_id} (v{i.version})</option>)}
          </select>
        </label>
        <label>{L("ID mới", "New ID")}<input value={newId} onChange={(e) => setNewId(e.target.value.trim())} placeholder="Q-MAIN-v2" /></label>
        <label>{L("Phiên bản", "Version")}<input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="2.0" /></label>
        <label>{L("Ghi chú", "Notes")}<input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <Busy className="primary" disabled={!src || !newId || !version} onClick={async () => {
          const id = await q<string>(supabase.rpc("new_instrument_version", { p_from: src, p_new_id: newId, p_version: version, p_notes: notes || null }));
          setNewId(""); setVersion(""); setNotes("");
          onMade(id);
        }}>{L("Tạo bản nháp", "Make draft")}</Busy>
      </div>
    </div>
  );
}

export function QuestionnaireImport() {
  const L = useL();
  const instruments = useInstruments();
  const rounds = useRounds();
  const [roundId, setRoundId] = useState("");
  const [instrumentId, setInstrumentId] = useState("");
  const [file, setFile] = useState<{ name: string; text: string; hash: string } | null>(null);
  const [codeCol, setCodeCol] = useState("");
  const [map, setMap] = useState<Record<string, string>>({});
  const [result, setResult] = useState<any>(null);
  const items = useAsync(async () => (instrumentId ? q<any[]>(supabase.from("items").select("item_code").eq("instrument_id", instrumentId).order("sort_order")) : []), [instrumentId]);
  const parsed = useMemo(() => (file ? parseCsv(file.text) : null), [file]);

  const onFile = async (f: File) => {
    const text = await f.text();
    setFile({ name: f.name, text, hash: await sha256(text) });
    const p = parseCsv(text);
    const codes = new Set((items.data ?? []).map((i) => i.item_code.toLowerCase()));
    const auto: Record<string, string> = {};
    for (const c of p.columns) if (codes.has(c.trim().toLowerCase())) auto[c] = (items.data ?? []).find((i) => i.item_code.toLowerCase() === c.trim().toLowerCase())!.item_code;
    setMap(auto);
    setCodeCol(p.columns.find((c) => /code|ma/i.test(c)) ?? p.columns[0] ?? "");
    setResult(null);
  };

  const rowsForCommit = () => (parsed?.rows ?? []).map((r) => ({
    student_code: String(r[codeCol] ?? "").trim().toUpperCase(),
    values: Object.fromEntries(Object.entries(map).filter(([, ic]) => ic).map(([col, ic]) => [ic, r[col] === "" ? null : r[col]])),
  }));

  return (
    <Page title={L("Nhập phiếu khảo sát từ CSV", "Questionnaire import (CSV)")}>
      <p className="muted">{L("Dùng khi học sinh làm phiếu giấy hoặc trên công cụ khác. Mỗi dòng là một học sinh; một cột là mã học sinh; mỗi cột còn lại là một câu (B1, C4…).",
        "For paper forms or forms filled elsewhere. One row per student; one column holds the student code; each other column is an item (B1, C4 …).")}</p>
      <div className="row">
        <label>{L("Vòng", "Round")}<select value={roundId} onChange={(e) => setRoundId(e.target.value)}>
          <option value="">—</option>{(rounds.data ?? []).map((r) => <option key={r.round_id}>{r.round_id}</option>)}</select></label>
        <label>{L("Công cụ", "Instrument")}<select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
          <option value="">—</option>{(instruments.data ?? []).map((i) => <option key={i.instrument_id}>{i.instrument_id}</option>)}</select></label>
        <label className="file">CSV<input type="file" accept=".csv,text/csv" disabled={!instrumentId} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} /></label>
      </div>
      {parsed && (
        <>
          {parsed.errors.length > 0 && <ErrorNote error={parsed.errors.slice(0, 5).join("; ")} />}
          <p>{L(`${parsed.rows.length} dòng, ${parsed.columns.length} cột.`, `${parsed.rows.length} rows, ${parsed.columns.length} columns.`)}</p>
          <label>{L("Cột mã học sinh", "Student code column")}
            <select value={codeCol} onChange={(e) => setCodeCol(e.target.value)}>{parsed.columns.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <div className="map-grid">
            {parsed.columns.filter((c) => c !== codeCol).map((c) => (
              <label key={c}>{c}
                <select value={map[c] ?? ""} onChange={(e) => setMap({ ...map, [c]: e.target.value })}>
                  <option value="">{L("(bỏ qua)", "(ignore)")}</option>
                  {(items.data ?? []).map((i) => <option key={i.item_code}>{i.item_code}</option>)}
                </select>
              </label>
            ))}
          </div>
          <h3>{L("Xem trước", "Preview")}</h3>
          <Table rows={rowsForCommit().slice(0, 5).map((r) => ({ code: r.student_code, ...r.values }))} />
          <Busy className="primary" disabled={!roundId || !codeCol} onClick={async () => {
            setResult(await q(supabase.rpc("commit_questionnaire_import", {
              p_round_id: roundId, p_instrument_id: instrumentId, p_file_name: file!.name, p_file_hash: file!.hash,
              p_column_map: { code: codeCol, items: map }, p_rows: rowsForCommit(),
            })));
          }}>{L("Kiểm tra và ghi vào", "Validate and commit")}</Busy>
        </>
      )}
      {result && (
        <div className="card">
          <p className="ok">{L(`Đọc ${result.rows_read} dòng, nhận ${result.rows_accepted} dòng không lỗi.`, `Read ${result.rows_read} rows; ${result.rows_accepted} had no errors.`)}</p>
          <Table rows={(result.errors ?? []).slice(0, 200)} empty={L("Không có lỗi.", "No errors.")} />
        </div>
      )}
      <ImportHistory />
    </Page>
  );
}

function ImportHistory() {
  const L = useL();
  const { data } = useAsync(() => q<any[]>(supabase.from("questionnaire_imports").select("import_id, round_id, file_name, uploaded_at, rows_read, rows_accepted").order("uploaded_at", { ascending: false })));
  return <><h3>{L("Các lần nhập", "Earlier imports")}</h3><Table rows={data ?? []} /></>;
}

export function QuestionnaireExplorer() {
  const L = useL();
  const rounds = useRounds();
  const [roundId, setRoundId] = useState("");
  const { data, error } = useAsync(async () => {
    if (!roundId) return null;
    const [resp, items] = await Promise.all([
      fetchAll("v_questionnaire_long", "*", (qb) => qb.eq("round_id", roundId)),
      fetchAll("items", "item_code, part, construct, subscale, sort_order"),
    ]);
    return { resp, items };
  }, [roundId]);

  const analysis = useMemo(() => {
    if (!data) return null;
    const codes = [...new Set(data.resp.map((r: any) => r.item_code))];
    const order = new Map(data.items.map((i: any) => [i.item_code, i.sort_order]));
    codes.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    const wide = [...pivot(data.resp, "student_code", "item_code", "value").values()];
    const itemStats = codes.map((c) => {
      const vals = data.resp.filter((r: any) => r.item_code === c);
      const answered = vals.filter((v: any) => v.value !== null).map((v: any) => v.value as number);
      const dist: Record<string, number> = {};
      answered.forEach((v) => (dist[v] = (dist[v] ?? 0) + 1));
      const mean = answered.length ? answered.reduce((a, b) => a + b, 0) / answered.length : null;
      return {
        item: c, n: answered.length, missing: vals.length - answered.length,
        mean: mean === null ? "" : mean.toFixed(2),
        distribution: Object.entries(dist).sort().map(([k, n]) => `${k}:${n}`).join("  "),
      };
    });
    const groups = new Map<string, string[]>();
    for (const i of data.items) {
      const key = i.subscale ? `${i.construct} / ${i.subscale}` : i.construct;
      if (!key || ["demographic", "marker", "AI_frequency"].includes(i.construct)) continue;
      groups.set(key, [...(groups.get(key) ?? []), i.item_code]);
    }
    const reliability = [...groups].map(([g, its]) => {
      const a = cronbachAlpha(wide, its);
      return { scale: g, items: its.join(" "), alpha: a === null ? "" : a.toFixed(2) };
    });
    const byPart = new Map<string, string[]>();
    for (const i of data.items) byPart.set(i.part, [...(byPart.get(i.part) ?? []), i.item_code]);
    const straight = wide.flatMap((r: any) =>
      [...byPart].filter(([p, its]) => p !== "A" && isStraightLine(its.map((c) => (r[c] ?? null) as number | null)))
        .map(([p]) => ({ student_code: r.student_code, part: p })));
    return { n: wide.length, itemStats, reliability, straight };
  }, [data]);

  return (
    <Page title={L("Khám phá phiếu khảo sát", "Questionnaire explorer")}>
      <label>{L("Vòng", "Round")}<select value={roundId} onChange={(e) => setRoundId(e.target.value)}>
        <option value="">—</option>{(rounds.data ?? []).map((r) => <option key={r.round_id}>{r.round_id}</option>)}</select></label>
      <ErrorNote error={error} />
      {analysis && (
        <>
          <p>{L(`${analysis.n} học sinh có câu trả lời.`, `${analysis.n} students with responses.`)}</p>
          <h3>{L("Độ tin cậy nhanh (Cronbach's alpha)", "Quick reliability check (Cronbach's alpha)")}</h3>
          <Table rows={analysis.reliability} />
          <p className="muted small">{L("Chỉ để kiểm tra nhanh; phân tích chính thức làm trong phần mềm thống kê.", "A quick check only; the formal analysis is done in your statistics software.")}</p>
          <h3>{L("Phân bố từng câu", "Item distributions")}</h3>
          <Table rows={analysis.itemStats} />
          <h3>{L("Trả lời một kiểu (cùng một điểm cho cả phần)", "Straight-lining (same answer for a whole part)")}</h3>
          <Table rows={analysis.straight} empty={L("Không có.", "None.")} />
        </>
      )}
    </Page>
  );
}

function CodebookUpload({ onSaved }: { onSaved: (instrumentId: string) => void }) {
  const L = useL();
  const [meta, setMeta] = useState({ instrument_id: "", version: "1.0", title_vi: "", title_en: "" });
  const [file, setFile] = useState<{ name: string; result: CodebookResult } | null>(null);
  const [existing, setExisting] = useState<{ locked: boolean; items: string[]; answers: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const templateUrl = `${import.meta.env.BASE_URL}templates/questionnaire_codebook_template.csv`;

  const check = async (iid: string) => {
    if (!iid) return setExisting(null);
    const inst = await q<any[]>(supabase.from("instruments").select("locked").eq("instrument_id", iid));
    if (!inst.length) return setExisting(null);
    const items = await q<any[]>(supabase.from("items").select("item_code").eq("instrument_id", iid));
    const { count } = await supabase.from("questionnaire_responses").select("item_code", { count: "exact", head: true }).eq("instrument_id", iid);
    setExisting({ locked: inst[0].locked, items: items.map((i) => i.item_code), answers: count ?? 0 });
  };

  const save = async () => {
    setErr(null); setMsg(null);
    const iid = meta.instrument_id.trim();
    if (!iid || !meta.version.trim()) throw new Error(L("Hãy nhập mã công cụ và phiên bản.", "Enter the instrument ID and version."));
    if (existing?.locked) throw new Error(L("Công cụ này đã khoá; hãy tạo mã công cụ mới.", "This instrument is locked; use a new instrument ID."));
    const row: Record<string, string | null> = { instrument_id: iid, version: meta.version.trim() };
    if (meta.title_vi.trim()) row.title_vi = meta.title_vi.trim();
    if (meta.title_en.trim()) row.title_en = meta.title_en.trim();
    await q(supabase.from("instruments").upsert(row as any, { onConflict: "instrument_id" }));
    const items = file!.result.items.map((it) => ({ ...it, instrument_id: iid }));
    for (let i = 0; i < items.length; i += 200) {
      await q(supabase.from("items").upsert(items.slice(i, i + 200) as any, { onConflict: "instrument_id,item_code" }));
    }
    await supabase.rpc("log_access", { p_action: "codebook_upload", p_record_type: "instruments", p_record_id: iid,
      p_detail: { file: file!.name, items: items.length } });
    setMsg(L(`Đã lưu ${items.length} câu vào ${iid}.`, `${items.length} items saved to ${iid}.`));
    await check(iid);
    onSaved(iid);
  };

  const r = file?.result;
  const left = existing && r ? existing.items.filter((c) => !r.items.some((i) => i.item_code === c)) : [];
  return (
    <section className="card">
      <h3>{L("Tải lên bộ mã phiếu khảo sát", "Upload the questionnaire codebook")}</h3>
      <p className="muted small">{L(
        "Tải tệp mẫu, điền mỗi dòng một câu hỏi (câu thông tin cá nhân, câu đo lường, thang Likert của từng câu, mã câu…), rồi tải lên tại đây. Ứng dụng kiểm tra từng dòng trước khi lưu. Xem hướng dẫn các cột trong docs/CODEBOOK.md.",
        "Download the sample file, fill in one row per question (background questions, measurement items, each item's Likert scale, item codes …), then upload it here. Every row is checked before anything is saved. The columns are explained in docs/CODEBOOK.md.")}</p>
      <p><a href={templateUrl} download="questionnaire_codebook_template.csv">{L("Tải tệp mẫu (CSV)", "Download the sample file (CSV)")}</a></p>
      <div className="row">
        <label>{L("Mã công cụ", "Instrument ID")}<input value={meta.instrument_id} placeholder="Q-MAIN"
          onChange={(e) => setMeta({ ...meta, instrument_id: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })}
          onBlur={() => check(meta.instrument_id.trim()).catch((e) => setErr(e.message))} /></label>
        <label>{L("Phiên bản", "Version")}<input value={meta.version} onChange={(e) => setMeta({ ...meta, version: e.target.value })} /></label>
        <label>{L("Tên (VI)", "Title (VI)")}<input value={meta.title_vi} onChange={(e) => setMeta({ ...meta, title_vi: e.target.value })} /></label>
        <label>{L("Tên (EN)", "Title (EN)")}<input value={meta.title_en} onChange={(e) => setMeta({ ...meta, title_en: e.target.value })} /></label>
        <label className="file">CSV<input type="file" accept=".csv,text/csv" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setMsg(null); setErr(null);
          setFile({ name: f.name, result: parseCodebook(await f.text()) });
        }} /></label>
      </div>
      {existing && (
        <p className={existing.locked ? "error" : "muted small"}>
          {existing.locked
            ? L("Công cụ này đã khoá và không thể thay đổi.", "This instrument is locked and cannot be changed.")
            : L(`Công cụ này đã có ${existing.items.length} câu và ${existing.answers} câu trả lời. Các câu có cùng mã sẽ được cập nhật.`,
                `This instrument already has ${existing.items.length} items and ${existing.answers} answers. Items with the same code will be updated.`)}
        </p>
      )}
      {r && (
        <>
          {r.errors.length > 0 && (
            <div className="error"><strong>{L(`${r.errors.length} lỗi cần sửa trong tệp:`, `${r.errors.length} problems to fix in the file:`)}</strong>
              <ul>{r.errors.slice(0, 30).map((m, i) => <li key={i}>{m}</li>)}</ul></div>
          )}
          {r.warnings.length > 0 && <ul className="muted small">{r.warnings.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          {left.length > 0 && <p className="muted small">{L(`Các câu này đã có nhưng không có trong tệp, nên được giữ nguyên: ${left.join(", ")}.`,
            `These items exist but are not in the file, so they are kept as they are: ${left.join(", ")}.`)}</p>}
          <p>{L(`${r.items.length} câu đọc được.`, `${r.items.length} items read.`)}</p>
          <Table rows={r.items.slice(0, 200).map((i) => ({
            code: i.item_code, part: i.part, "#": i.sort_order, kind: i.response_kind,
            scale: i.response_kind === "likert" ? `${i.scale_min}–${i.scale_max}` : (i.choices ?? []).map((c) => c.value).join("/"),
            wording: i.text_vi ?? i.text_en, construct: i.construct, reverse: i.reverse_scored ? "✓" : "", marker: i.is_marker ? "✓" : "",
          }))} />
          <Busy className="primary" disabled={r.errors.length > 0 || !r.items.length || !meta.instrument_id || Boolean(existing?.locked)}
            onClick={() => save().catch((e) => setErr(e.message))}>{L("Lưu bộ mã", "Save the codebook")}</Busy>
        </>
      )}
      {err && <ErrorNote error={err} />}
      {msg && <p className="ok">{msg}</p>}
    </section>
  );
}
