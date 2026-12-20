import { useCallback, useEffect, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { useL } from "../lib/i18n";

export function Page({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page">
      <div className="page-head">
        <h1>{title}</h1>
        <div className="row">{actions}</div>
      </div>
      {children}
    </div>
  );
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const run = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fn());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    run();
  }, [run]);
  return { data, error, loading, reload: run };
}

/** Throws the Supabase error so useAsync shows it. */
export async function q<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return <p className="error" role="alert">{error}</p>;
}

export function Busy({ onClick, children, className, disabled }: { onClick: () => Promise<unknown>; children: ReactNode; className?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="busy-wrap">
      <button className={className} disabled={busy || disabled} onClick={async () => {
        setBusy(true);
        setErr(null);
        try {
          await onClick();
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      }}>{busy ? "…" : children}</button>
      {err && <span className="error small"> {err}</span>}
    </span>
  );
}

interface ColDef { key: string; label?: string; render?: (r: any) => ReactNode }

export function Table({ rows, columns, empty }: { rows: Record<string, any>[]; columns?: ColDef[]; empty?: string }) {
  const L = useL();
  const cols: ColDef[] = columns ?? Object.keys(rows[0] ?? {}).map((key) => ({ key }));
  if (!rows.length) return <p className="muted">{empty ?? L("Chưa có dữ liệu.", "Nothing here yet.")}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{cols.map((c) => <th key={c.key}>{c.label ?? c.key}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c.key}>{c.render ? c.render(r) : fmt(r[c.key])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function fmt(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "✓" : "–";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return new Date(s).toLocaleString();
  return s;
}

// ---------------------------------------------------------------------------
// A small editable table for setup data (waves, schools, passages, items ...).
export interface Col {
  key: string;
  label: string;
  type?: "text" | "number" | "bool" | "select" | "textarea" | "json" | "date" | "datetime" | "array";
  options?: string[];
  required?: boolean;
  readOnly?: boolean;
  hideInTable?: boolean;
}

export function CrudTable({ table, pk, columns, filter, order, canEdit = true, defaults, onDelete, bulk = false }: {
  table: string; pk: string; columns: Col[]; filter?: Record<string, unknown>; order?: string; canEdit?: boolean; defaults?: Record<string, unknown>;
  /** Delete through a function (for checks the table alone cannot make). */
  onDelete?: (keys: string[]) => Promise<unknown>;
  /** Show tick boxes and a "Delete selected" button. */
  bulk?: boolean;
}) {
  const L = useL();
  const { data, error, reload } = useAsync(async () => {
    let query = supabase.from(table).select("*");
    for (const [k, v] of Object.entries(filter ?? {})) query = query.eq(k, v as never);
    if (order) query = query.order(order);
    return q<any[]>(query);
  }, [table, JSON.stringify(filter), order]);
  const [editing, setEditing] = useState<Record<string, any> | null>(null);
  const [isNew, setIsNew] = useState(false);

  const save = async () => {
    const row: Record<string, any> = {};
    for (const c of columns) {
      if (c.readOnly) continue;
      let v = editing![c.key];
      if (c.type === "number") v = v === "" || v === null || v === undefined ? null : Number(v);
      if (c.type === "json" && typeof v === "string") v = v.trim() ? JSON.parse(v) : null;
      if (c.type === "array" && typeof v === "string") v = v.split(",").map((s: string) => s.trim()).filter(Boolean);
      if ((c.type === "text" || c.type === "select" || c.type === "textarea" || c.type === undefined) && v === "") v = null;
      row[c.key] = v;
    }
    if (isNew) await q(supabase.from(table).insert({ ...defaults, ...row }));
    else {
      // The filter columns are part of the key for tables such as items.
      let u: any = supabase.from(table).update(row).eq(pk, editing![pk]);
      for (const [k, v] of Object.entries(filter ?? {})) u = u.eq(k, v);
      await q(u);
    }
    setEditing(null);
    reload();
  };

  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkErr, setBulkErr] = useState<string | null>(null);

  const removeKeys = async (keys: string[]) => {
    if (onDelete) await onDelete(keys);
    else {
      let d: any = supabase.from(table).delete().in(pk, keys);
      for (const [k, v] of Object.entries(filter ?? {})) d = d.eq(k, v);
      await q(d);
    }
    setPicked(new Set());
    reload();
  };

  const remove = async (r: any) => {
    if (!confirm(L("Xoá dòng này?", "Delete this row?"))) return;
    await removeKeys([r[pk]]);
  };

  const rows = data ?? [];
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r[pk]));
  const flip = (key: string) => setPicked((old) => {
    const next = new Set(old);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return (
    <div>
      <ErrorNote error={error} />
      <div className="row">
        {canEdit && <button onClick={() => { setIsNew(true); setEditing({ ...defaults }); }}>+ {L("Thêm", "Add")}</button>}
        {canEdit && bulk && (
          <Busy className="danger" disabled={picked.size === 0} onClick={async () => {
            setBulkErr(null);
            if (!confirm(L(`Xoá ${picked.size} dòng đã chọn?`, `Delete the ${picked.size} selected rows?`))) return;
            try { await removeKeys([...picked]); } catch (e) { setBulkErr(e instanceof Error ? e.message : String(e)); }
          }}>{L(`Xoá các dòng đã chọn (${picked.size})`, `Delete selected (${picked.size})`)}</Busy>
        )}
      </div>
      <ErrorNote error={bulkErr} />
      {canEdit && bulk && rows.length > 0 && (
        <label className="small"><input type="checkbox" checked={allPicked}
          onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r[pk])))} /> {L("Chọn tất cả", "Select all")}</label>
      )}
      <Table rows={rows} columns={[
        ...(canEdit && bulk ? [{
          key: "_pick",
          label: "",
          render: (r: any) => <input type="checkbox" aria-label={L("Chọn", "Select")} checked={picked.has(r[pk])} onChange={() => flip(r[pk])} />,
        }] : []),
        ...columns.filter((c) => !c.hideInTable).map((c) => ({
          key: c.key, label: c.label,
          render: (r: any) => (c.type === "textarea" ? String(r[c.key] ?? "").slice(0, 80) + (String(r[c.key] ?? "").length > 80 ? "…" : "") : fmt(r[c.key])),
        })),
        ...(canEdit ? [{
          key: "_actions", label: "",
          render: (r: any) => (
            <span className="row">
              <button className="small" onClick={() => { setIsNew(false); setEditing({ ...r }); }}>{L("Sửa", "Edit")}</button>
              <button className="small danger" onClick={() => remove(r).catch((e) => alert(e.message))}>{L("Xoá", "Delete")}</button>
            </span>
          ),
        }] : []),
      ]} />
      {editing && (
        <div className="editor card">
          {columns.map((c) => (
            <label key={c.key} className={c.type === "textarea" || c.type === "json" ? "full" : ""}>
              {c.label}{c.required ? " *" : ""}
              <Input col={c} value={editing[c.key]} disabled={c.readOnly || (!isNew && c.key === pk)}
                onChange={(v) => setEditing({ ...editing, [c.key]: v })} />
            </label>
          ))}
          <div className="row">
            <Busy className="primary" onClick={save}>{L("Lưu", "Save")}</Busy>
            <button onClick={() => setEditing(null)}>{L("Huỷ", "Cancel")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Input({ col, value, onChange, disabled }: { col: Col; value: any; onChange: (v: any) => void; disabled?: boolean }) {
  switch (col.type) {
    case "bool":
      return <input type="checkbox" checked={Boolean(value)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />;
    case "select":
      return (
        <select value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {(col.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case "textarea":
      return <textarea rows={8} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case "json":
      return <textarea rows={5} className="mono" disabled={disabled}
        value={typeof value === "string" ? value : value == null ? "" : JSON.stringify(value, null, 1)}
        onChange={(e) => onChange(e.target.value)} />;
    case "array":
      return <input value={Array.isArray(value) ? value.join(", ") : value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case "number":
      return <input type="number" value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case "date":
      return <input type="date" value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case "datetime":
      return <input type="datetime-local" value={value ? String(value).slice(0, 16) : ""} disabled={disabled}
        onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />;
    default:
      return <input value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
  }
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="stat"><div className="stat-value">{value}</div><div className="stat-label">{label}</div></div>;
}

/** Reads every row of a table or view, 1000 at a time (the API's page size). */
export async function fetchAll<T = any>(table: string, select = "*", apply?: (qb: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let qb: any = supabase.from(table).select(select);
    if (apply) qb = apply(qb);
    const { data, error } = await qb.range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
