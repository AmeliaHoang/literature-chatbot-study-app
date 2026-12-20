#!/usr/bin/env python3
"""Compute the log indicators from the app's exports.

Usage:
    python3 analysis/indicators.py EXPORT_FOLDER [--out indicators.csv]

EXPORT_FOLDER holds the CSV files downloaded from the console's Exports page
(file names start with: task_results, chat_log, answer_events, final_answers,
coding). The output can be loaded back on the Indicators page.

Definitions (change SCRIPT_VERSION whenever a definition changes):
  n_turns              chat turns sent by the student in Part 1
  share_*              share of the student's coded turns coded executive /
                       instrumental / verification. A turn's code is the agreed
                       code after review; else the code both coders gave; else
                       the single coder's code. Unresolved disagreements are
                       left out.
  attempt_first_rate   of the items the student asked about, the share where a
                       non-empty draft answer existed before the first turn
                       tagged to that item. When the tag is missing, the item
                       in focus at that moment is used (counted in
                       inferred_tags).
  copying_index        mean, over the student's non-empty Part 1 short answers,
                       of the share of the answer's word trigrams that appear
                       in the tutor replies shown to the student. Accents and
                       case are ignored.
  chat_copy_events, paste_events, guard_hits, regenerations: counts from the
                       task results file.
  ai_supported_score   Part 1 score; ai_free_score: Part 2 score.

Only the Python standard library is used.
"""

from __future__ import annotations

import argparse
import csv
import glob
import os
import re
import sys
import unicodedata
from collections import defaultdict

SCRIPT_VERSION = "ind-1.0"
REQUEST_CODES = ("executive", "instrumental", "verification")


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFD", text or "")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D").lower()
    return re.sub(r"\s+", " ", text).strip()


def words(text: str) -> list[str]:
    return [w for w in re.sub(r"[^\w\s]", " ", normalize(text)).split(" ") if w]


def trigrams(text: str) -> set[str]:
    w = words(text)
    return {" ".join(w[i : i + 3]) for i in range(len(w) - 2)}


def overlap_share(target: str, source: str) -> float | None:
    t = trigrams(target)
    if not t:
        return None
    s = trigrams(source)
    return len(t & s) / len(t)


def read(folder: str, prefix: str) -> list[dict]:
    files = sorted(glob.glob(os.path.join(folder, f"{prefix}*.csv")))
    if not files:
        return []
    with open(files[-1], encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def final_codes(coding: list[dict]) -> dict[str, str]:
    by_turn: dict[str, list[dict]] = defaultdict(list)
    for r in coding:
        by_turn[r["turn_id"]].append(r)
    out = {}
    for turn, rows in by_turn.items():
        agreed = next((r["final_code"] for r in rows if r.get("final_code")), "")
        codes = {r["code"] for r in rows}
        if agreed:
            out[turn] = agreed
        elif len(codes) == 1:
            out[turn] = codes.pop()
    return out


def compute(folder: str) -> list[dict]:
    results = read(folder, "task_results")
    chat = read(folder, "chat_log")
    events = read(folder, "answer_events")
    answers = read(folder, "final_answers")
    coding = read(folder, "coding")
    if not results:
        sys.exit("No task_results*.csv in the folder.")

    codes = final_codes(coding)
    chat_by_student: dict[str, list[dict]] = defaultdict(list)
    for t in chat:
        chat_by_student[t["student_code"]].append(t)
    events_by_student: dict[str, list[dict]] = defaultdict(list)
    for e in events:
        events_by_student[e["student_code"]].append(e)
    answers_by_student: dict[str, list[dict]] = defaultdict(list)
    for a in answers:
        answers_by_student[a["student_code"]].append(a)

    out = []
    for r in results:
        code = r["student_code"]
        turns = sorted(chat_by_student.get(code, []), key=lambda t: int(t["turn_number"]))

        coded = [codes[t["turn_id"]] for t in turns if t["turn_id"] in codes]
        shares = {c: (sum(1 for x in coded if x == c) / len(coded) if coded else None) for c in REQUEST_CODES}

        # Attempt-first
        drafts: dict[str, list[str]] = defaultdict(list)
        for e in events_by_student.get(code, []):
            if e["type"] in ("draft_change", "option_chosen", "paste") and (e.get("value_snapshot") or "").strip():
                drafts[e["item_id"]].append(e.get("client_time") or e.get("server_time"))
        first_ask: dict[str, str] = {}
        inferred = 0
        for t in turns:
            item = t.get("item_tag") or ""
            if not item and t.get("item_in_focus"):
                item = t["item_in_focus"]
                inferred += 1
            if item and item not in first_ask:
                first_ask[item] = t["sent_at"]
        asked = len(first_ask)
        before = sum(1 for item, at in first_ask.items() if any(d and d < at for d in drafts.get(item, [])))
        attempt_first = before / asked if asked else None

        # Copying index
        shown = " ".join(t.get("text_shown") or "" for t in turns)
        shares_copy = []
        for a in answers_by_student.get(code, []):
            if a.get("form") == "task_part1" and a.get("type") == "sa" and (a.get("response") or "").strip():
                s = overlap_share(a["response"], shown)
                if s is not None:
                    shares_copy.append(s)
        copying = sum(shares_copy) / len(shares_copy) if shares_copy else None

        out.append({
            "student_code": code,
            "script_version": SCRIPT_VERSION,
            "n_turns": len(turns),
            "share_instrumental": fmt(shares["instrumental"]),
            "share_executive": fmt(shares["executive"]),
            "share_verification": fmt(shares["verification"]),
            "coded_turns": len(coded),
            "attempt_first_rate": fmt(attempt_first),
            "items_asked": asked,
            "inferred_tags": inferred,
            "copying_index": fmt(copying),
            "chat_copy_events": r.get("chat_copy_events", ""),
            "paste_events": r.get("paste_events", ""),
            "ai_supported_score": r.get("part1_score", ""),
            "ai_free_score": r.get("part2_score", ""),
            "guard_hits": r.get("guard_hits", ""),
            "regenerations": r.get("regenerations", ""),
        })
    return out


def fmt(v: float | None) -> str:
    return "" if v is None else f"{v:.4f}"


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("folder")
    p.add_argument("--out", default="indicators.csv")
    args = p.parse_args()
    rows = compute(args.folder)
    with open(args.out, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} students -> {args.out} ({SCRIPT_VERSION})")


if __name__ == "__main__":
    main()
