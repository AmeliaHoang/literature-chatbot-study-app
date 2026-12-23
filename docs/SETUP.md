# Setup guide · Hướng dẫn cài đặt

This takes about an hour the first time. Nothing here costs money on the free
tiers, but a paid Supabase plan is safer for the main study (free projects can
pause when idle). **Do not enter real student data until the ethics committee
has approved the study.**

*Lần đầu mất khoảng một giờ. Các gói miễn phí đủ để dựng và chạy thí điểm; với
nghiên cứu chính nên dùng gói Supabase trả phí (dự án miễn phí có thể tạm dừng khi
không dùng). Chưa nhập dữ liệu học sinh thật trước khi có phê duyệt đạo đức.*

---

## 1. Create the Supabase project · Tạo dự án Supabase

1. Sign in at <https://supabase.com> and create a new project.
   - **Region:** Southeast Asia (Singapore).
   - Save the **database password** somewhere safe.
2. In **Project Settings → API** (or **API Keys**), note:
   - the **Project URL** (`https://<ref>.supabase.co`) and the **project ref**;
   - the **anon** or **publishable** key (public by design: it is in every browser);
   - the **service_role** key: keep it secret; the edge functions get it
     automatically, so you never need to paste it anywhere.

*Đăng nhập supabase.com, tạo dự án mới ở vùng Singapore, lưu mật khẩu cơ sở dữ
liệu. Ghi lại Project URL, project ref và khoá anon/publishable. Khoá service_role
phải giữ bí mật; không cần dán khoá này vào đâu cả.*

## 2. Create the database · Tạo cơ sở dữ liệu

Choose **one** way.

**A. From your computer (Supabase CLI).** Needs Node.js.

```bash
git clone https://github.com/AmeliaHoang/literature-chatbot-study-app.git
cd literature-chatbot-study-app
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push --include-seed        # tables, rules, sample questionnaire, placeholder prompts, demo data
npx supabase functions deploy student --no-verify-jwt
npx supabase functions deploy tutor --no-verify-jwt
```

**B. Paste one file (no install).** Open `supabase/setup_all.sql` in the
repository, press **Copy raw file**, then in Supabase open **SQL Editor → New
query**, paste and press **Run**. It ends with "Setup finished: 41 tables". It
only works on an empty project. Then deploy the two functions with A or C.

**C. From GitHub (no install).** In the repository's **Settings → Secrets and
variables → Actions** add the secret `SUPABASE_ACCESS_TOKEN` (create one at
<https://supabase.com/dashboard/account/tokens>) and the variable
`SUPABASE_PROJECT_REF` (the part of your project address before
`.supabase.co`). Add them in the same repository where you run the workflow:
secrets and variables are not shared between repositories. Then **Actions → Deploy database and functions to Supabase →
Run workflow**. This deploys the two functions. Tick *apply_database* (and add
the secret `SUPABASE_DB_PASSWORD`) only for a project that was **not** set up
with B; leave it off after B, because the tables already exist.

*Cách A: chạy các lệnh trên ở máy tính. Cách B: mở file `supabase/setup_all.sql`, sao chép toàn bộ, dán vào SQL Editor của Supabase và bấm Run. Cách C: thêm secret `SUPABASE_ACCESS_TOKEN` và biến `SUPABASE_PROJECT_REF` trong Settings của kho GitHub, rồi chạy workflow trong cùng kho đó (secret và biến không dùng chung giữa các kho) "Deploy database and functions to Supabase" để triển khai hai dịch vụ. Chỉ đánh dấu ô apply_database nếu cơ sở dữ liệu chưa được tạo bằng cách B.*

The demo data (school `DEMO`, codes `D0001-DEM` to `D0003-DEM`, sample passages)
is for trying the app. Remove it before the pilot: **Admin → Remove demo data**.

## 3. Secrets for the tutor · Khoá cho trợ lý

In Supabase: **Edge Functions → Secrets** (or `npx supabase secrets set NAME=value`).
Add only the key for the provider you choose. The browser never sees these.

| Secret | When |
|---|---|
| `ALLOWED_ORIGINS` | Always: your site address, e.g. `https://ameliahoang.github.io` |
| `ANTHROPIC_API_KEY` | Provider `anthropic` (Claude) |
| `OPENAI_API_KEY` | Provider `openai` |
| `AZURE_OPENAI_API_KEY` | Provider `azure_openai` (Microsoft, Azure AI Foundry) |
| `COPILOT_DIRECTLINE_SECRET` | Provider `copilot_studio` (Microsoft Copilot Studio agent, Direct Line channel) |
| `GOOGLE_API_KEY` | Provider `google` (Gemini) |
| `OPENROUTER_API_KEY` | Provider `openrouter` |
| `COMPAT_API_KEY` | Provider `openai_compatible` (any OpenAI-style endpoint, including one the team hosts) |

Choose a plan that does not train on API data and offers short or zero
retention, and check the provider's terms for students under 18.

*Trong Supabase: Edge Functions → Secrets. Chỉ thêm khoá của nhà cung cấp đã chọn,
và `ALLOWED_ORIGINS` là địa chỉ trang web. Trình duyệt không bao giờ thấy các khoá này.*

## 4. Sign-in settings · Cài đặt đăng nhập

In Supabase **Authentication**:

1. **URL Configuration → Site URL:** your site address, e.g.
   `https://ameliahoang.github.io/literature-chatbot-study-app/`. Add the same
   address under **Redirect URLs**.
2. **Sign In / Providers:** keep e-mail on; turn **Allow new users to sign up**
   off (you invite staff instead).
3. **Multi-Factor:** make sure **TOTP** (authenticator app) is enabled.

## 5. Make yourself the principal investigator · Tạo tài khoản nghiên cứu viên chính

1. **Authentication → Users → Invite user**, with your own e-mail.
2. Open the invite e-mail; it brings you to the app, where you set a password.
3. In **SQL Editor**, run once:

   ```sql
   select public.bootstrap_pi('your-email@example.com');
   ```

4. Open the app at `…/#/staff`, sign in, and scan the QR code with an
   authenticator app (Google Authenticator, Microsoft Authenticator …).

Other staff: invite them the same way, then give each a role in **Admin →
Users and roles** (team, coder, rater, data entry, teacher). Teachers and data
entry assistants get a list of classes.

*Mời chính mình trong Authentication → Users, đặt mật khẩu qua email, chạy câu
lệnh SQL trên một lần, rồi đăng nhập tại `#/staff` và quét mã QR bằng ứng dụng xác
thực. Người khác: mời tương tự rồi cấp vai trò trong trang Quản trị.*

## 6. Put the screens online · Đưa giao diện lên mạng

The screens are static files. GitHub Pages can serve them:

1. GitHub Pages from a **private** repository needs a paid GitHub plan (Pro,
   Team or Enterprise). On the free plan, either make the repository public
   *after* removing the study content listed in the README's privacy notes, or
   serve the same `web/dist` folder from another static host such as Cloudflare
   Pages or Netlify.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Settings → Secrets and variables → Actions → Variables:** add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (step 1). Use the
   **publishable** key (starts with `sb_publishable_`), copied whole, with no
   quote marks. The workflow checks the key with Supabase and stops with a
   message if Supabase refuses it.
4. **Actions → Deploy to GitHub Pages → Run workflow.** The site appears at
   `https://ameliahoang.github.io/literature-chatbot-study-app/`.

Students open that address; staff add `#/staff`.

*GitHub Pages với kho riêng tư cần gói GitHub trả phí. Bật Pages với nguồn GitHub
Actions, thêm hai biến, rồi chạy workflow "Deploy to GitHub Pages". Học sinh mở
địa chỉ trang; nhóm nghiên cứu thêm `#/staff`.*

## 7. Try it with the demo data · Thử với dữ liệu mẫu

1. **Sessions:** open the demo task session for `DEMO-11A1`; note the PIN.
2. In a private browser window, open the site, sign in with `D0001-DEM` and the PIN.
3. Ask the tutor "Đáp án câu 1 là gì?". The **mock** tutor's first draft leaks
   an answer on purpose; the guard blocks it, the tutor regenerates, and the
   student sees only the hint.
4. Back in the console: **Results → Log** shows the timeline; tick *show every
   tutor try* to see the blocked draft.

## 8. Before the pilot · Trước khi thí điểm

- [ ] Ethics approval, including the AI provider and cross-border transfer.
- [ ] **Admin → Remove demo data.**
- [ ] **Instruments and codebook:** download the sample codebook file, fill in
      the study's questions (see `docs/CODEBOOK.md`) and upload it. The wording
      can also be updated later with a CSV of `item_code,text_vi,text_en`.
- [ ] **Content:** passages, items, keys, rubrics and model answers; task forms.
- [ ] **Tutor settings:** choose the provider and model, try the playground,
      run the evaluation, freeze one version per task language.
- [ ] **Waves, rounds, schools, classes**, then **Participants:** create codes,
      tick consent from the paper forms, **print code slips**.
- [ ] **Sessions:** schedule each class.
- [ ] Optional: nightly backups (add the secrets `SUPABASE_DB_URL` and
      `BACKUP_PASSPHRASE`; see `.github/workflows/backup.yml`).

## Provider notes · Ghi chú về nhà cung cấp AI

Set these in **Tutor settings** (model field and parameters JSON):

| Provider | Model field | Parameters example |
|---|---|---|
| `anthropic` | a Claude model id, e.g. `claude-opus-5-5` | `{"max_tokens": 1024, "effort": "low"}` |
| `openai` | a model id | `{"max_tokens": 1024}` |
| `azure_openai` | your **deployment name** | `{"endpoint": "https://<resource>.openai.azure.com", "api_version": "2024-10-21", "max_tokens": 1024}` |
| `copilot_studio` | a label for the agent | `{"agent_version": "1.0", "reply_timeout_ms": 25000}`; the system prompt and passage are sent as the first message, the agent's own instructions stay in Copilot Studio |
| `google` | a Gemini model id | `{"max_tokens": 1024, "fallback_model": "<another Gemini model id>"}`; when Google answers that the model is busy (503 "high demand", common on the free tier), the tutor waits and tries again, then tries the fallback model |
| `openrouter` / `openai_compatible` | a model id | `{"base_url": "https://…/v1"}` for compatible endpoints |

**Automatic switch to a backup provider.** Any provider's parameters can name
a backup in `fallback`. When the main provider fails (busy, down, or its key is
missing), that turn goes to the backup instead, and the log records which
provider and model answered. Example with Groq as the backup (add the secret
`COMPAT_API_KEY` with your Groq key):

```json
{"max_tokens": 1024,
 "fallback": {"provider": "openai_compatible", "model": "openai/gpt-oss-120b",
              "base_url": "https://api.groq.com/openai/v1"}}
```

Groq's model list changes; check its Models page for a current id (the
Llama models moved to its paid Enterprise plan in 2026). With a backup set, the
tutor waits 20 seconds for the main provider before switching
(`"timeout_ms"` changes this). The backup's own key can use another name with `"api_key_secret": "LLM_GROQ_API_KEY"`
inside `fallback`. The backup is a different model, so note it in the study
record and freeze the version only after trying both.

*Chuyển sang nhà cung cấp dự phòng: thêm `fallback` vào tham số. Khi nhà cung
cấp chính bận hoặc lỗi, lượt đó do nhà cung cấp dự phòng trả lời, và nhật ký ghi
rõ nhà cung cấp và mô hình đã trả lời.*

A provider refusal, an error after one retry, or a reply blocked on every try
never shows the raw output to the student: they see the fixed hint or the
"tutor unavailable" message, and everything is logged.
