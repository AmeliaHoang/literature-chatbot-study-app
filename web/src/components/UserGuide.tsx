import { useState } from "react";
import guide from "../guide/user-guide.json";
import { useL, useLang } from "../lib/i18n";
import { Markdown } from "./Markdown";

export type GuideRole = keyof typeof guide.roles;
export const GUIDE_ROLES = Object.keys(guide.roles) as GuideRole[];

export function guideSections(role: GuideRole) {
  return guide.sections.filter((s) => (s.roles as string[]).includes(role));
}

/**
 * The built-in user guide. Staff see the parts for their own role; the PI and
 * the research team can switch to any role, to help others.
 */
export function UserGuide({ role, canSwitch = false }: { role: GuideRole; canSwitch?: boolean }) {
  const L = useL();
  const { lang } = useLang();
  const [shown, setShown] = useState<GuideRole>(role);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="user-guide">
      {canSwitch && (
        <div className="row">
          <label>{L("Hướng dẫn cho", "Guide for")}
            <select value={shown} onChange={(e) => { setShown(e.target.value as GuideRole); setOpen(null); }}>
              {GUIDE_ROLES.map((r) => <option key={r} value={r}>{guide.roles[r][lang]}</option>)}
            </select>
          </label>
        </div>
      )}
      {guideSections(shown).map((s) => (
        <div key={s.id} className="card">
          <h3><button className="link" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>{s.title[lang]}</button></h3>
          {open === s.id && <Markdown text={s.body[lang]} />}
        </div>
      ))}
    </div>
  );
}
