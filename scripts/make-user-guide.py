#!/usr/bin/env python3
"""Write docs/USER_GUIDE.md from web/src/guide/user-guide.json (the same text the app shows)."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
g = json.loads((root / "web/src/guide/user-guide.json").read_text(encoding="utf-8"))
out = ["# User guide · Hướng dẫn sử dụng", "",
       "The same guide is in the app: staff open **Guidance hub** (`#/staff/guides`), and students press **Help** on the student page.",
       "Generated from `web/src/guide/user-guide.json` by `scripts/make-user-guide.py`; edit the JSON, then run the script.", ""]
for role, names in g["roles"].items():
    secs = [s for s in g["sections"] if role in s["roles"]]
    out += [f"## {names['en']} · {names['vi']}", ""]
    out += [f"- [{s['title']['en']}](#{s['id']}-en)" for s in secs]
    out.append("")
out += ["---", ""]
for s in g["sections"]:
    who = ", ".join(g["roles"][r]["en"] for r in s["roles"])
    out += [f"<a id=\"{s['id']}-en\"></a>", f"## {s['title']['en']}", "", f"*For: {who}*", "", s["body"]["en"], "",
            f"### {s['title']['vi']}", "", s["body"]["vi"], "", "---", ""]
(root / "docs/USER_GUIDE.md").write_text("\n".join(out), encoding="utf-8")
print("wrote docs/USER_GUIDE.md")
