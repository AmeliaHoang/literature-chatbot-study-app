# Literature chatbot study app

The research platform for the study *Classroom Goal Structures, AI-Assisted
Help-Seeking, and Reading Comprehension of Unseen Texts among Vietnamese Grade
11 Students*. It runs the in-app questionnaire, the 45-minute logged reading
task with the AI tutor, paper-test entry, rating and prompt coding, and the
analysis exports. Every record is kept under an anonymous student code and is
open only to the research team.

> **Nền tảng nghiên cứu** cho đề tài về cấu trúc mục tiêu lớp học, cách học sinh
> lớp 11 nhờ AI hỗ trợ và đọc hiểu văn bản mới. Ứng dụng chạy phiếu khảo sát, bài
> đọc 45 phút có trợ lý AI (ghi nhật ký), nhập bài kiểm tra giấy, chấm điểm, mã hoá
> lượt hỏi và xuất dữ liệu phân tích. Mọi dữ liệu chỉ gắn với mã ẩn danh và chỉ
> nhóm nghiên cứu xem được. Hướng dẫn cài đặt có phần tiếng Việt trong
> [docs/SETUP.md](docs/SETUP.md).

**Nothing here is live yet.** Setting it up (Supabase project, API keys,
GitHub Pages) is in [docs/SETUP.md](docs/SETUP.md). No real student data should
go in until the ethics committee has approved the study.

## How it fits together

```
 Browser (GitHub Pages, static)          Supabase (Singapore region)
 ┌──────────────────────────┐            ┌──────────────────────────────────┐
 │ Student task  #/         │──student──▶│ Edge function: student           │
 │  sign-in, questionnaire, │   token    │  code + PIN sign-in, autosave,   │
 │  Part 1 + chat, Part 2   │──────────▶ │  events, server-side clock       │
 │                          │            │ Edge function: tutor             │
 │                          │            │  input checks → frozen settings  │
 │                          │            │  → provider → reply check →      │
 │                          │            │  regenerate → log → show         │──▶ Anthropic / OpenAI /
 │ Research console #/staff │──staff JWT▶│ Postgres + row-level security    │    Azure OpenAI / Copilot
 │  (PI, team, coders,      │  (2-step)  │  7 roles, audit log, exports     │    Studio / Gemini / …
 │   raters, data entry,    │            └──────────────────────────────────┘
 │   teachers)              │
 └──────────────────────────┘
```

- **Students never touch the database.** They sign in with the code on their
  slip and the session PIN on the board; the `student` function checks every
  request against a short-lived token, and the clock for each part runs on the
  server.
- **The tutor is one function.** It holds the API keys, fills the prompt from
  the task form (never the answer key), checks each reply, regenerates when a
  reply gives away an answer (three tries by default), and logs every try before
  the student sees anything. Switching provider is a change of tutor settings,
  not of code. A provider refusal counts as a blocked try. The tutor never
  switches model on its own; only the PI can turn on a pre-approved backup.
- **Staff access is enforced in the database.** Row-level security gives each
  role only what its page needs; teachers get counts and class-level summaries
  only (groups under five hidden); coders and raters work blind.
- **Main-study sessions can only use a frozen tutor version.** Frozen versions
  can't be edited, only copied, and each chat turn records the version it used.

## What's in the repository

| Folder | Contents |
|---|---|
| `web/` | React + TypeScript + Vite front end (student task and research console). Vietnamese and English throughout. |
| `supabase/migrations/` | Database tables, row-level security, functions and export views. |
| `supabase/seed/` | A sample questionnaire built from the codebook template, waves and rounds, placeholder tutor instructions (VI and EN), the evaluation bank, guides, and **placeholder** demo data. |
| `supabase/functions/` | Edge functions `student` and `tutor`, with the provider adapters, the reply check (guard), the personal-information check and tests. |
| `supabase/tests/` | SQL checks of the access rules and workflows. |
| `analysis/` | Versioned indicator script (Python) and SPSS/Mplus export script (R). |
| `docs/` | Setup guide (English and Vietnamese) and the defaults to confirm. |
| `.github/workflows/` | Tests on every push; Pages, Supabase deploy and backups run only by hand or once their secrets exist. |

## Running the tests

```bash
cd web && npm ci && npm run typecheck && npm test && npm run build   # front end
deno task check && deno task test                                     # edge functions (from the repo root)
PGHOST=localhost PGUSER=postgres scripts/test-db.sh                   # database, needs PostgreSQL 15+
cd analysis && python3 -m unittest -v                                 # indicator definitions
```

The same checks run on GitHub on every push (`.github/workflows/ci.yml`).

## Before the pilot

See [docs/DECISIONS.md](docs/DECISIONS.md) for the defaults chosen where the
design left a question open, and the checklist in the console's Guidance hub.
In short: remove the demo data, enter the approved Vietnamese questionnaire
wording, enter the real passages and keys, choose and test the AI provider,
freeze the tutor versions, create codes and print the slips.

## Privacy notes

- The app never stores names, birth dates, phone numbers or photos. The
  name-to-code list stays offline with the research team.
- Passages, items, keys and all study data live only in the database and reach
  a browser only after sign-in. **Keep study content and data out of this
  repository.** The repository is public, so it holds only invented sample
  items, a placeholder tutor prompt and sample passages. The real questionnaire
  is uploaded in the console as a codebook CSV (see `docs/CODEBOOK.md`), and the
  real tutor instructions, passages and items are entered there too.
- Chat text goes to whichever AI provider is chosen. Use a plan that does not
  train on API data, check its terms for under-18 users, and name it in the
  consent forms.
