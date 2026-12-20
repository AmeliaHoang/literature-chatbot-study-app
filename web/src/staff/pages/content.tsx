import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { useL } from "../../lib/i18n";
import { CrudTable, Page, q, useAsync } from "../../components/ui";
import { useMe } from "../StaffApp";

export function Content() {
  const L = useL();
  const me = useMe();
  const edit = me.role === "pi";
  const [tab, setTab] = useState("passages");
  const passages = useAsync(() => q<any[]>(supabase.from("passages").select("passage_id, title").order("passage_id")));
  const [passage, setPassage] = useState("");
  const current = passage || passages.data?.[0]?.passage_id || "";

  return (
    <Page title={L("Quản lý đề", "Content: passages, items and task forms")}>
      <p className="muted small">{L("Văn bản, câu hỏi và đáp án chỉ nằm trong cơ sở dữ liệu và chỉ đến trình duyệt sau khi học sinh đăng nhập; không bao giờ đưa vào mã nguồn trên GitHub. Các văn bản DEMO chỉ để thử, không phải văn bản nghiên cứu.",
        "Passages, items and keys live only in the database and reach a browser only after sign-in; never put them in the GitHub code. DEMO passages are for testing only and are not study texts.")}</p>
      <div className="tabs">
        {[["passages", L("Văn bản", "Passages")], ["items", L("Câu hỏi", "Items")], ["forms", L("Đề (bộ bài)", "Task forms")]].map(([k, label]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === "passages" && <CrudTable table="passages" pk="passage_id" order="passage_id" canEdit={edit} columns={[
        { key: "passage_id", label: "ID", required: true }, { key: "title", label: L("Tiêu đề", "Title"), required: true },
        { key: "language", label: L("Ngôn ngữ", "Language"), type: "select", options: ["vi", "en"], required: true },
        { key: "genre", label: L("Loại văn bản", "Genre"), type: "select", options: ["literary", "informational"], required: true },
        { key: "text_type", label: L("Thể loại", "Text type") },
        { key: "body", label: L("Nội dung (dòng trống để tách đoạn)", "Text (blank line between paragraphs)"), type: "textarea", required: true },
        { key: "word_count", label: L("Số từ", "Words"), readOnly: true },
        { key: "published_source", label: L("Nguồn", "Published source") },
        { key: "permission_note", label: L("Ghi chú bản quyền", "Permission note") },
        { key: "is_placeholder", label: L("Văn bản mẫu", "Placeholder"), type: "bool" },
      ]} />}
      {tab === "items" && (
        <>
          <label>{L("Văn bản", "Passage")}
            <select value={current} onChange={(e) => setPassage(e.target.value)}>
              {(passages.data ?? []).map((p) => <option key={p.passage_id} value={p.passage_id}>{p.passage_id} · {p.title}</option>)}
            </select>
          </label>
          {current && <CrudTable key={current} table="test_items" pk="item_id" filter={{ passage_id: current }} order="number" canEdit={edit}
            defaults={{ passage_id: current, max_score: 1 }} columns={[
              { key: "item_id", label: "ID", required: true },
              { key: "form", label: L("Dùng cho", "Used in"), type: "select", options: ["paper", "task_part1", "task_part2"], required: true },
              { key: "number", label: "#", type: "number", required: true },
              { key: "type", label: L("Loại", "Type"), type: "select", options: ["mc", "sa"], required: true },
              { key: "cognitive_level", label: L("Mức độ", "Level"), type: "select", options: ["recognizing", "understanding", "applying_evaluating"] },
              { key: "stem", label: L("Câu hỏi", "Question"), type: "textarea", required: true },
              { key: "options", label: L('Phương án (JSON: [{"key":"A","text":"…"}])', 'Options (JSON: [{"key":"A","text":"…"}])'), type: "json", hideInTable: true },
              { key: "answer_key", label: L("Đáp án", "Key") },
              { key: "rubric", label: L("Hướng dẫn chấm", "Rubric"), type: "textarea", hideInTable: true },
              { key: "model_answer", label: L("Câu trả lời mẫu (để kiểm tra trợ lý không chép)", "Model answer (used by the tutor check)"), type: "textarea", hideInTable: true },
              { key: "max_score", label: L("Điểm tối đa", "Max score"), type: "number" },
              { key: "parallel_item_id", label: L("Câu song song", "Parallel item") },
            ]} />}
        </>
      )}
      {tab === "forms" && <CrudTable table="task_forms" pk="form_id" order="form_id" canEdit={edit} columns={[
        { key: "form_id", label: "ID", required: true },
        { key: "language", label: L("Ngôn ngữ", "Language"), type: "select", options: ["vi", "en"], required: true },
        { key: "part1_passage_id", label: L("Văn bản Phần 1 (có trợ lý)", "Part 1 passage (with tutor)"), required: true },
        { key: "part2_passage_id", label: L("Văn bản Phần 2 (tự làm)", "Part 2 passage (alone)"), required: true },
        { key: "part1_minutes", label: L("Phút Phần 1", "Part 1 minutes"), type: "number" },
        { key: "part2_minutes", label: L("Phút Phần 2", "Part 2 minutes"), type: "number" },
        { key: "counterbalance_label", label: L("Nhãn đối trọng", "Counterbalance label") },
        { key: "active", label: L("Đang dùng", "On"), type: "bool" },
      ]} />}
    </Page>
  );
}
