"""Run with: python3 -m unittest discover analysis"""

import csv
import os
import tempfile
import unittest

import indicators as ind


def write(folder, name, rows):
    with open(os.path.join(folder, name), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


class IndicatorTests(unittest.TestCase):
    def test_overlap_ignores_accents(self):
        self.assertEqual(ind.overlap_share("Chiếc đèn là kỷ niệm", "chiec den la ky niem quy"), 1.0)
        self.assertIsNone(ind.overlap_share("hai từ", "x"))

    def test_final_codes(self):
        coding = [
            {"turn_id": "t1", "code": "executive", "final_code": ""},
            {"turn_id": "t1", "code": "executive", "final_code": ""},
            {"turn_id": "t2", "code": "executive", "final_code": ""},
            {"turn_id": "t2", "code": "instrumental", "final_code": ""},
            {"turn_id": "t3", "code": "verification", "final_code": ""},
            {"turn_id": "t4", "code": "executive", "final_code": "instrumental"},
        ]
        self.assertEqual(ind.final_codes(coding), {"t1": "executive", "t3": "verification", "t4": "instrumental"})

    def test_compute(self):
        with tempfile.TemporaryDirectory() as d:
            write(d, "task_results_x.csv", [{"student_code": "S1", "part1_score": "3", "part2_score": "2",
                                             "chat_copy_events": "1", "paste_events": "0", "guard_hits": "1", "regenerations": "1"}])
            write(d, "chat_log_x.csv", [
                {"student_code": "S1", "turn_id": "t1", "turn_number": "1", "item_tag": "I1", "item_in_focus": "",
                 "sent_at": "2026-01-01T09:05:00Z", "text_shown": "Hãy đọc lại đoạn một về chiếc đèn dầu cũ"},
                {"student_code": "S1", "turn_id": "t2", "turn_number": "2", "item_tag": "", "item_in_focus": "I2",
                 "sent_at": "2026-01-01T09:06:00Z", "text_shown": "Gợi ý thêm"},
            ])
            write(d, "answer_events_x.csv", [
                {"student_code": "S1", "item_id": "I1", "type": "option_chosen", "value_snapshot": "B",
                 "client_time": "2026-01-01T09:04:00Z", "server_time": ""},
                {"student_code": "S1", "item_id": "I2", "type": "draft_change", "value_snapshot": "x",
                 "client_time": "2026-01-01T09:07:00Z", "server_time": ""},
            ])
            write(d, "final_answers_x.csv", [
                {"student_code": "S1", "item_id": "I2", "form": "task_part1", "type": "sa", "response": "về chiếc đèn dầu cũ"},
            ])
            write(d, "coding_x.csv", [{"turn_id": "t1", "code": "instrumental", "final_code": ""}])
            [row] = ind.compute(d)
        self.assertEqual(row["n_turns"], 2)
        self.assertEqual(row["attempt_first_rate"], "0.5000")
        self.assertEqual(row["inferred_tags"], 1)
        self.assertEqual(row["share_instrumental"], "1.0000")
        self.assertEqual(row["copying_index"], "1.0000")


if __name__ == "__main__":
    unittest.main()
