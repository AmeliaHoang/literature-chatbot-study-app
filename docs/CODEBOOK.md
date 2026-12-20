# Questionnaire codebook file · Tệp bộ mã phiếu khảo sát

The principal investigator uploads the questionnaire as one CSV file in
**Console → Instruments and codebook → Upload the questionnaire codebook**.
Start from the sample file on that page
(`web/public/templates/questionnaire_codebook_template.csv`). Its rows are
invented examples that show the format; replace them with the study's questions.

Nghiên cứu viên chính tải phiếu khảo sát lên dưới dạng một tệp CSV trong
**Bảng điều khiển → Công cụ và bộ mã → Tải lên bộ mã phiếu khảo sát**. Hãy bắt đầu
từ tệp mẫu trên trang đó. Các dòng trong tệp mẫu chỉ là ví dụ để minh hoạ cách
điền; hãy thay bằng câu hỏi của nghiên cứu.

One row = one question. Save as CSV UTF-8 (Excel: *File → Save As → CSV UTF-8*).
Commas or semicolons both work as the separator. Every row is checked before
anything is saved, and the page lists each problem with its row number.

| Column | Required | What to put in it |
|---|---|---|
| `item_code` | yes | Short unique code, e.g. `A1`, `B3`. Used in exports and in the response import. Letters, digits, `_ . -`. |
| `part` | yes | Part of the questionnaire, e.g. `A`. Students see one part per screen. |
| `sort_order` | | Order in the questionnaire (1, 2, 3 …). Empty = row order. |
| `part_title_vi`, `part_title_en` | | Heading of the part, shown at the top of its screen. |
| `stem_vi`, `stem_en` | | Shared lead-in shown above the part's items, e.g. "In Literature lessons, …". |
| `text_vi`, `text_en` | one of them | The question. Students see the Vietnamese wording when it exists, otherwise the English. |
| `response_kind` | yes | `likert` for a rating scale, `choice` for one answer from a list (background questions). |
| `scale_min`, `scale_max` | likert | Lowest and highest scale point, e.g. `1` and `5`. Each item can have its own scale. For `choice` they can be left empty. |
| `scale_labels_vi`, `scale_labels_en` | likert | One label per scale point, from lowest to highest, separated by `\|`, e.g. `Never\|Sometimes\|Often\|Always`. |
| `choices` | choice | `number=Vietnamese label\|English label`, options separated by `;`, e.g. `1=Nam\|Male;2=Nữ\|Female;3=Không muốn trả lời\|Prefer not to say`. |
| `construct`, `subscale` | | Scale codes for scoring and analysis, e.g. `EXAMPLE_SCALE`, `S1`. Use `marker` for marker items. |
| `target_dimension`, `orientation` | | Optional extra coding. `orientation` is empty, `M` or `P`. |
| `reverse_scored` | | `true` if the item is reverse scored, otherwise `false` or empty. |
| `is_marker` | | `true` for marker or attention items. |
| `source` | | Where the item comes from, e.g. `New`, `Adapted`. |

Notes

- **A1 = gender.** The app copies item `A1` (1 male, 2 female, 3 prefer not to
  say) to the participant record for the analysis file. Leave it out if the
  study does not ask about gender.
- Uploading again with the same instrument ID updates items with the same code
  and keeps items that are not in the file. A locked instrument cannot be
  changed; use a new instrument ID (and version) instead.
- After saving, **Download blank response file** gives a CSV with
  `student_code` and one column per item, for entering paper forms through
  **Questionnaire import**.
