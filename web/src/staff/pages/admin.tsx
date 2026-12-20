import { useState, type ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import { useL, useLang } from "../../lib/i18n";
import { Busy, CrudTable, ErrorNote, Page, q, Table, useAsync } from "../../components/ui";
import { useMe } from "../StaffApp";

const ROLES = ["pi", "team", "coder", "rater", "data_entry", "teacher"];

export function Admin() {
  const L = useL();
  const settings = useAsync(() => q<any>(supabase.from("app_settings").select("*").single()));
  const staff = useAsync(() => q<any[]>(supabase.from("staff_users").select("*").order("role")));
  const audit = useAsync(() => q<any[]>(supabase.from("audit_log").select("at, user_id, actor, action, record_type, record_id, export_file_hash").order("at", { ascending: false }).limit(300)));
  const [n, setN] = useState<any>({ role: "team", class_scope: "" });

  const setSetting = async (patch: Record<string, unknown>) => {
    await q(supabase.from("app_settings").update(patch).eq("id", true));
    settings.reload();
  };

  return (
    <Page title={L("Quản trị", "Admin")}>
      <h2>{L("Cài đặt", "Settings")}</h2>
      {settings.data && (
        <div className="editor card">
          <label>{L("Bắt buộc xác thực hai bước cho nhóm nghiên cứu", "Require a second sign-in step for staff")}
            <input type="checkbox" checked={settings.data.require_staff_mfa} onChange={(e) => {
              if (!e.target.checked && !confirm(L("Tắt bước xác thực thứ hai làm tài khoản kém an toàn hơn. Tiếp tục?", "Turning this off makes staff accounts less safe. Continue?"))) return;
              setSetting({ require_staff_mfa: e.target.checked });
            }} /></label>
          <label>{L("Học sinh tạo mã dự phòng ở lần đăng nhập đầu", "Students make a backup code at first sign-in")}
            <input type="checkbox" checked={settings.data.backup_code_enabled} onChange={(e) => setSetting({ backup_code_enabled: e.target.checked })} /></label>
          <label>{L("Ẩn nhóm nhỏ hơn (học sinh)", "Hide groups smaller than (students)")}
            <input type="number" min={1} value={settings.data.small_group_min} onChange={(e) => setSetting({ small_group_min: Number(e.target.value) })} /></label>
          <label>{L("Ngôn ngữ mặc định của phiếu khảo sát", "Default questionnaire language")}
            <select value={settings.data.default_language} onChange={(e) => setSetting({ default_language: e.target.value })}><option>vi</option><option>en</option></select></label>
        </div>
      )}

      <h2>{L("Người dùng và vai trò", "Users and roles")}</h2>
      <p className="muted small">{L("Mời người dùng trong Supabase (Authentication → Users → Invite), rồi cấp vai trò ở đây. Giáo viên và người nhập liệu chỉ thấy các lớp trong phạm vi.",
        "Invite the person in Supabase (Authentication → Users → Invite), then give them a role here. Teachers and data entry assistants see only the classes in their scope.")}</p>
      <div className="editor card">
        <label>Email<input value={n.email ?? ""} onChange={(e) => setN({ ...n, email: e.target.value })} /></label>
        <label>{L("Vai trò", "Role")}<select value={n.role} onChange={(e) => setN({ ...n, role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label>{L("Nhãn (ví dụ Coder 1, không ghi tên)", "Label (e.g. Coder 1; no names)")}<input value={n.label ?? ""} onChange={(e) => setN({ ...n, label: e.target.value })} /></label>
        {n.role === "teacher" && <label>{L("Mã giáo viên", "Teacher code")}<input value={n.teacher_code ?? ""} onChange={(e) => setN({ ...n, teacher_code: e.target.value })} /></label>}
        {(n.role === "teacher" || n.role === "data_entry") && <label>{L("Các lớp (phân cách bằng dấu phẩy)", "Classes (comma separated)")}<input value={n.class_scope} onChange={(e) => setN({ ...n, class_scope: e.target.value })} /></label>}
        <Busy className="primary" disabled={!n.email} onClick={async () => {
          await q(supabase.rpc("add_staff", {
            p_email: n.email, p_role: n.role, p_label: n.label || null, p_teacher_code: n.teacher_code || null,
            p_class_scope: String(n.class_scope || "").split(",").map((s: string) => s.trim()).filter(Boolean),
          }));
          setN({ role: "team", class_scope: "" });
          staff.reload();
        }}>{L("Cấp vai trò", "Give role")}</Busy>
      </div>
      <ErrorNote error={staff.error} />
      <Table rows={staff.data ?? []} columns={[
        { key: "email", label: "Email" }, { key: "role", label: L("Vai trò", "Role") }, { key: "display_label", label: L("Nhãn", "Label") },
        { key: "teacher_code", label: L("Mã GV", "Teacher") }, { key: "class_scope", label: L("Lớp", "Classes"), render: (r) => (r.class_scope ?? []).join(", ") },
        { key: "active", label: L("Hoạt động", "Active") },
        { key: "_", label: "", render: (r) => <Busy className="small" onClick={async () => { await q(supabase.from("staff_users").update({ active: !r.active }).eq("user_id", r.user_id)); staff.reload(); }}>
          {r.active ? L("Tắt", "Deactivate") : L("Bật", "Activate")}</Busy> },
      ]} />

      <h2>{L("Dữ liệu mẫu", "Demo data")}</h2>
      <Busy className="danger" onClick={async () => {
        if (!confirm(L("Xoá trường DEMO, lớp, mã, văn bản và đề mẫu?", "Delete the DEMO school, class, codes, passages and forms?"))) return;
        await q(supabase.rpc("remove_demo_data"));
      }}>{L("Xoá dữ liệu mẫu", "Remove demo data")}</Busy>

      <h2>{L("Nhật ký truy cập và thay đổi", "Audit log")}</h2>
      <Table rows={audit.data ?? []} />
    </Page>
  );
}

/** Tiny Markdown: **bold**, lists, numbered lists, paragraphs. */
function Markdown({ text }: { text: string }) {
  const blocks = text.split(/\n\s*\n/);
  const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*-\s/.test(l))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*-\s/, ""))}</li>)}</ul>;
        if (lines.every((l) => /^\s*\d+\.\s/.test(l))) return <ol key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*\d+\.\s/, ""))}</li>)}</ol>;
        return <p key={i}>{lines.map((l, j) => <span key={j}>{inline(l)}{j < lines.length - 1 && <br />}</span>)}</p>;
      })}
    </>
  );
}

export function Guides() {
  const L = useL();
  const { lang } = useLang();
  const me = useMe();
  const { data, error } = useAsync(() => q<any[]>(supabase.from("guides").select("*").order("sort_order")));
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  return (
    <Page title={L("Hướng dẫn", "Guidance hub")} actions={me.role === "pi" && <button onClick={() => setEditing(!editing)}>{editing ? L("Xong", "Done") : L("Sửa hướng dẫn", "Edit guides")}</button>}>
      <ErrorNote error={error} />
      {editing ? (
        <CrudTable table="guides" pk="slug" order="sort_order" columns={[
          { key: "slug", label: "ID", required: true }, { key: "title_vi", label: L("Tiêu đề (VI)", "Title (VI)"), required: true },
          { key: "title_en", label: L("Tiêu đề (EN)", "Title (EN)"), required: true },
          { key: "body_vi", label: L("Nội dung (VI)", "Text (VI)"), type: "textarea" }, { key: "body_en", label: L("Nội dung (EN)", "Text (EN)"), type: "textarea" },
          { key: "audience", label: L("Dành cho (vai trò)", "Audience (roles)"), type: "array" }, { key: "sort_order", label: "#", type: "number" },
        ]} />
      ) : (data ?? []).map((g) => (
        <div key={g.slug} className="card">
          <h3><button className="link" onClick={() => setOpen(open === g.slug ? null : g.slug)}>{lang === "vi" ? g.title_vi : g.title_en}</button></h3>
          {open === g.slug && <Markdown text={lang === "vi" ? g.body_vi : g.body_en} />}
        </div>
      ))}
    </Page>
  );
}
