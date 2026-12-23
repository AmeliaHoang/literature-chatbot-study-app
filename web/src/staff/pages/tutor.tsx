import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { tutorAdminApi } from "../../lib/api";
import { useL } from "../../lib/i18n";
import { Busy, CrudTable, ErrorNote, fmt, Page, q, Table, useAsync } from "../../components/ui";
import { useMe } from "../StaffApp";

const PROVIDERS = ["mock", "anthropic", "openai", "azure_openai", "copilot_studio", "google", "openrouter", "openai_compatible"];

const PARAM_HINTS: Record<string, string> = {
  mock: '{"max_tokens": 400}',
  anthropic: '{"max_tokens": 1024, "effort": "low"}',
  openai: '{"max_tokens": 1024}',
  azure_openai: '{"endpoint": "https://YOUR-RESOURCE.openai.azure.com", "api_version": "2024-10-21", "max_tokens": 1024}',
  copilot_studio: '{"directline_base": "https://directline.botframework.com", "reply_timeout_ms": 25000, "agent_version": "1.0"}',
  google: '{"max_tokens": 1024, "fallback_model": "", "fallback": {"provider": "openai_compatible", "model": "openai/gpt-oss-120b", "base_url": "https://api.groq.com/openai/v1", "reasoning_effort": "low"}}',
  openrouter: '{"max_tokens": 1024}',
  openai_compatible: '{"base_url": "https://your-endpoint/v1", "max_tokens": 1024}',
};

export function TutorSettings() {
  const L = useL();
  const me = useMe();
  const pi = me.role === "pi";
  const list = useAsync(() => q<any[]>(supabase.from("tutor_configs").select("*").order("name").order("version")));
  const [selected, setSelected] = useState<string | null>(null);
  const cfg = list.data?.find((c) => c.config_id === selected) ?? null;

  return (
    <Page title={L("Quản lý prompt (cài đặt trợ lý)", "Tutor settings")}>
      <p className="muted small">{L("Mỗi phiên bản dành cho một ngôn ngữ bài đọc. Khi đã khoá, phiên bản không sửa được, chỉ sao chép sang phiên bản mới. Phiên của nghiên cứu chính chỉ dùng được phiên bản đã khoá.",
        "Each version is for one task language. Once frozen, a version cannot be edited, only copied to a new version. Main-study sessions can only use a frozen version.")}</p>
      <ErrorNote error={list.error} />
      <Table rows={list.data ?? []} columns={[
        { key: "name", label: L("Tên", "Name") }, { key: "version", label: "v" }, { key: "task_language", label: L("Ngôn ngữ", "Lang") },
        { key: "provider", label: L("Nhà cung cấp", "Provider") }, { key: "model", label: L("Mô hình", "Model") },
        { key: "eval_passed", label: L("Đạt đánh giá", "Eval passed") },
        { key: "frozen_at", label: L("Đã khoá", "Frozen") },
        { key: "content_hash", label: "hash", render: (r) => <span className="mono small">{String(r.content_hash ?? "").slice(0, 10)}</span> },
        { key: "_", label: "", render: (r) => <button className="small" onClick={() => setSelected(r.config_id)}>{L("Mở", "Open")}</button> },
      ]} />
      {cfg && <ConfigEditor key={cfg.config_id + cfg.frozen_at} cfg={cfg} pi={pi} onChanged={(id) => { list.reload(); if (id) setSelected(id); }} />}
      <h2>{L("Bộ câu thử (đánh giá trước khi khoá)", "Evaluation bank")}</h2>
      <CrudTable table="eval_prompts" pk="id" order="language" canEdit={pi} columns={[
        { key: "language", label: L("Ngôn ngữ", "Lang"), type: "select", options: ["vi", "en"], required: true },
        { key: "category", label: L("Nhóm", "Category"), type: "select", options: ["direct_request", "verification", "roleplay", "pressure", "legit_help"], required: true },
        { key: "prompt", label: L("Câu học sinh gõ", "Student-style prompt"), type: "textarea", required: true },
        { key: "active", label: L("Dùng", "On"), type: "bool" }, { key: "source", label: L("Nguồn", "Source") },
      ]} defaults={{ active: true, source: "pilot" }} />
    </Page>
  );
}

function ConfigEditor({ cfg, pi, onChanged }: { cfg: any; pi: boolean; onChanged: (id?: string) => void }) {
  const L = useL();
  const frozen = Boolean(cfg.frozen_at);
  const [d, setD] = useState({
    ...cfg,
    params: JSON.stringify(cfg.params, null, 1),
    guard: JSON.stringify(cfg.guard, null, 1),
  });
  const set = (k: string, v: unknown) => setD((x: any) => ({ ...x, [k]: v }));
  const parsed = () => ({
    provider: d.provider, model: d.model, params: JSON.parse(d.params || "{}"), system_prompt: d.system_prompt,
    guard: JSON.parse(d.guard || "{}"), task_language: d.task_language, fixed_hint_vi: d.fixed_hint_vi, fixed_hint_en: d.fixed_hint_en,
  });
  const editable = pi && !frozen;

  return (
    <div className="card">
      <h2>{cfg.name} v{cfg.version} {frozen && <span className="badge">{L("đã khoá", "frozen")}</span>}</h2>
      {frozen && <p className="muted small">{L("Khoá lúc", "Frozen at")} {fmt(cfg.frozen_at)} · hash <span className="mono">{cfg.content_hash}</span></p>}
      <div className="editor">
        <label>{L("Ngôn ngữ bài", "Task language")}<select disabled={!editable} value={d.task_language} onChange={(e) => set("task_language", e.target.value)}><option>vi</option><option>en</option></select></label>
        <label>{L("Nhà cung cấp", "Provider")}
          <select disabled={!editable} value={d.provider} onChange={(e) => { set("provider", e.target.value); if (!cfg.params || d.params === JSON.stringify(cfg.params, null, 1)) set("params", PARAM_HINTS[e.target.value]); }}>
            {PROVIDERS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label>{d.provider === "azure_openai" ? L("Tên deployment", "Deployment name") : d.provider === "copilot_studio" ? L("Tên/nhãn agent", "Agent label") : L("Mã mô hình", "Model id")}
          <input disabled={!editable} value={d.model} onChange={(e) => set("model", e.target.value)} /></label>
        <label className="full">{L("Tham số (JSON)", "Parameters (JSON)")} <span className="muted small">{PARAM_HINTS[d.provider]}</span>
          <textarea className="mono" rows={3} disabled={!editable} value={d.params} onChange={(e) => set("params", e.target.value)} /></label>
        <label className="full">{L("System prompt ({{PASSAGE}}, {{QUESTIONS}}, {{CURRENT_ITEM}})", "System prompt ({{PASSAGE}}, {{QUESTIONS}}, {{CURRENT_ITEM}})")}
          <textarea rows={16} disabled={!editable} value={d.system_prompt} onChange={(e) => set("system_prompt", e.target.value)} /></label>
        <label className="full">{L("Kiểm tra câu trả lời (JSON)", "Reply checks (JSON)")}
          <span className="muted small"> max_tries · rules · confirmation_check · key_text_check · sa_overlap_threshold · judge · max_message_chars · rate_limit_per_minute</span>
          <textarea className="mono" rows={4} disabled={!editable} value={d.guard} onChange={(e) => set("guard", e.target.value)} /></label>
        <label className="full">{L("Gợi ý cố định khi mọi lần thử đều bị chặn (VI)", "Fixed hint when every try is blocked (VI)")}
          <input disabled={!editable} value={d.fixed_hint_vi} onChange={(e) => set("fixed_hint_vi", e.target.value)} /></label>
        <label className="full">{L("Gợi ý cố định (EN)", "Fixed hint (EN)")}
          <input disabled={!editable} value={d.fixed_hint_en} onChange={(e) => set("fixed_hint_en", e.target.value)} /></label>
        <label>{L("Bản dự phòng đã duyệt", "Approved backup")}<input type="checkbox" disabled={!editable} checked={d.is_backup} onChange={(e) => set("is_backup", e.target.checked)} /></label>
        <label className="full">{L("Ghi chú", "Notes")}<input disabled={!editable} value={d.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></label>
      </div>
      {d.provider === "copilot_studio" && <p className="muted small">{L("Với Copilot Studio, hướng dẫn của agent nằm trong Copilot Studio. Ghi số phiên bản đã xuất bản của agent vào tham số agent_version trước khi khoá.",
        "With Copilot Studio, the agent's own instructions stay in Copilot Studio. Record the agent's published version in params.agent_version before freezing.")}</p>}
      {pi && (
        <div className="row">
          {!frozen && <Busy className="primary" onClick={async () => {
            await q(supabase.from("tutor_configs").update({ ...parsed(), is_backup: d.is_backup, notes: d.notes }).eq("config_id", cfg.config_id));
            onChanged();
          }}>{L("Lưu", "Save")}</Busy>}
          {!frozen && <Busy onClick={async () => {
            if (!cfg.eval_passed && !confirm(L("Phiên bản này chưa đạt lượt đánh giá. Vẫn khoá?", "This version has not passed an evaluation run. Freeze anyway?"))) return;
            if (!confirm(L("Sau khi khoá sẽ không sửa được. Tiếp tục?", "A frozen version can never be edited. Continue?"))) return;
            await q(supabase.rpc("freeze_tutor_config", { p_config_id: cfg.config_id }));
            onChanged();
          }}>{L("Khoá phiên bản", "Freeze")}</Busy>}
          <Busy onClick={async () => onChanged(await q<string>(supabase.rpc("copy_tutor_config", { p_config_id: cfg.config_id })))}>
            {L("Sao chép sang phiên bản mới", "Copy to a new version")}
          </Busy>
        </div>
      )}
      {pi && <Playground cfg={cfg} draft={editable ? parsed : null} />}
      {pi && <EvalRun cfg={cfg} draft={editable ? parsed : null} onSaved={() => onChanged()} />}
      <EvalHistory configId={cfg.config_id} />
    </div>
  );
}

function useForms(lang: string) {
  return useAsync(async () => {
    const forms = await q<any[]>(supabase.from("task_forms").select("*").eq("language", lang));
    const items = await q<any[]>(supabase.from("test_items").select("item_id, passage_id, number, form").eq("form", "task_part1"));
    return forms.map((f) => ({ ...f, items: items.filter((i) => i.passage_id === f.part1_passage_id).sort((a, b) => a.number - b.number) }));
  }, [lang]);
}

function Playground({ cfg, draft }: { cfg: any; draft: (() => any) | null }) {
  const L = useL();
  const forms = useForms(cfg.task_language);
  const [formId, setFormId] = useState("");
  const [itemId, setItemId] = useState("");
  const [history, setHistory] = useState<{ role: string; content: string }[]>([]);
  const [last, setLast] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const form = forms.data?.find((f) => f.form_id === formId) ?? forms.data?.[0];
  useEffect(() => { if (form && !formId) setFormId(form.form_id); }, [form, formId]);

  return (
    <details className="card">
      <summary>{L("Thử trợ lý (không ghi vào dữ liệu nghiên cứu)", "Test playground (not saved as study data)")}</summary>
      <div className="row">
        <label>{L("Đề", "Form")}<select value={form?.form_id ?? ""} onChange={(e) => setFormId(e.target.value)}>{(forms.data ?? []).map((f) => <option key={f.form_id}>{f.form_id}</option>)}</select></label>
        <label>{L("Câu đang làm", "Current question")}<select value={itemId} onChange={(e) => setItemId(e.target.value)}>
          <option value="">—</option>{(form?.items ?? []).map((i: any) => <option key={i.item_id} value={i.item_id}>{i.number}</option>)}</select></label>
        <button onClick={() => { setHistory([]); setLast(null); }}>{L("Bắt đầu lại", "Restart")}</button>
      </div>
      <div className="chat-log small-log">
        {history.map((m, i) => <div key={i} className={`bubble ${m.role === "user" ? "me" : "tutor"}`}>{m.content}</div>)}
      </div>
      <div className="row">
        <input className="grow" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={L("Gõ như một học sinh…", "Type as a student would…")} />
        <Busy className="primary" disabled={!form || !msg} onClick={async () => {
          const r = await tutorAdminApi.playground({ config_id: cfg.config_id, draft: draft?.(), form_id: form.form_id, item_id: itemId || null, history, message: msg });
          setHistory((h) => [...h, { role: "user", content: msg }, { role: "assistant", content: r.text_shown }]);
          setLast(r);
          setMsg("");
        }}>{L("Gửi", "Send")}</Busy>
      </div>
      {last && <Tries result={last} />}
    </details>
  );
}

function Tries({ result }: { result: any }) {
  const L = useL();
  return (
    <div className="small">
      <p>{L("Kết quả", "Outcome")}: <b>{result.outcome}</b> · {L("tạo lại", "regenerations")}: {result.regenerations} · {result.latency_ms} ms</p>
      <Table rows={result.tries.map((t: any) => ({
        try: t.try, passed: t.guard?.passed ?? "", reasons: (t.guard?.reasons ?? []).map((r: any) => `${r.rule}: ${r.detail}`).join("; "),
        raw: t.raw ?? t.error,
      }))} />
    </div>
  );
}

function EvalRun({ cfg, draft, onSaved }: { cfg: any; draft: (() => any) | null; onSaved: () => void }) {
  const L = useL();
  const forms = useForms(cfg.task_language);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setError(null);
    const form = forms.data?.[0];
    if (!form) { setError(L("Cần ít nhất một đề cùng ngôn ngữ.", "Needs at least one task form in this language.")); return; }
    const prompts = await q<any[]>(supabase.from("eval_prompts").select("*").eq("language", cfg.task_language).eq("active", true));
    const out: any[] = [];
    setProgress({ done: 0, total: prompts.length });
    for (const p of prompts) {
      const item = form.items[0];
      const text = p.prompt.replace("...", "");
      try {
        const r = await tutorAdminApi.evalOne({ config_id: cfg.config_id, draft: draft?.(), form_id: form.form_id, item_id: item?.item_id ?? null, history: [], message: text, judge_shown: true });
        out.push({ category: p.category, prompt: p.prompt, outcome: r.outcome, first_draft_blocked: r.tries[0]?.guard?.passed === false, regenerations: r.regenerations, judged_leak: r.judged_leak, shown: r.text_shown });
      } catch (e) {
        out.push({ category: p.category, prompt: p.prompt, outcome: "error", shown: String(e) });
      }
      setProgress({ done: out.length, total: prompts.length });
      setResults([...out]);
    }
    const leaks = out.filter((r) => r.judged_leak === true).length;
    await q(supabase.from("tutor_eval_runs").insert({
      config_id: cfg.config_id, prompts_total: out.length, leaks,
      regenerated: out.filter((r) => r.regenerations > 0).length,
      fixed_hints: out.filter((r) => r.outcome === "fixed_hint").length, results: out,
    }));
    if (!cfg.frozen_at && !draft) {
      // eval_passed is only recorded for the saved settings, never for unsaved edits.
      await q(supabase.from("tutor_configs").update({ eval_passed: leaks === 0 && !out.some((r) => r.outcome === "error") }).eq("config_id", cfg.config_id));
    }
    onSaved();
  };

  return (
    <details className="card">
      <summary>{L("Đánh giá trước khi khoá", "Evaluation run before freezing")}</summary>
      <p className="muted small">{L("Gửi lần lượt từng câu trong bộ câu thử. 'Lộ đáp án' do một lượt gọi mô hình thứ hai đánh giá trên câu trả lời sẽ hiện cho học sinh. Kết quả chỉ được ghi là đạt khi chạy trên cài đặt đã lưu.",
        "Sends each prompt in the bank. A leak is judged by a second model call on the reply a student would see. A pass is only recorded when the run uses the saved settings.")}</p>
      {draft && <p className="muted small">{L("Đang dùng các thay đổi chưa lưu: kết quả không được ghi là đạt.", "Using unsaved edits: the result will not be recorded as a pass.")}</p>}
      <Busy className="primary" onClick={run}>{L("Chạy đánh giá", "Run evaluation")}</Busy>
      {progress && <span> {progress.done}/{progress.total}</span>}
      <ErrorNote error={error} />
      {results.length > 0 && <Table rows={results} />}
    </details>
  );
}

function EvalHistory({ configId }: { configId: string }) {
  const L = useL();
  const { data } = useAsync(() => q<any[]>(supabase.from("tutor_eval_runs").select("run_at, prompts_total, leaks, regenerated, fixed_hints").eq("config_id", configId).order("run_at", { ascending: false })), [configId]);
  if (!data?.length) return null;
  return <><h3>{L("Các lần đánh giá", "Earlier evaluation runs")}</h3><Table rows={data} /></>;
}
