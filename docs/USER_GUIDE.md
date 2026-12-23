# User guide · Hướng dẫn sử dụng

The same guide is in the app: staff open **Guidance hub** (`#/staff/guides`), and students press **Help** on the student page.
Generated from `web/src/guide/user-guide.json` by `scripts/make-user-guide.py`; edit the JSON, then run the script.

## Principal investigator · Nghiên cứu viên chính

- [Signing in for the first time](#start-staff-en)
- [Who can do what](#roles-en)
- [Creating student accounts](#accounts-en)
- [Questionnaires and versions](#questionnaires-en)
- [Preparing a round](#study-setup-en)
- [Results and exports](#analysis-en)
- [Coding turns](#coding-en)
- [Grading short answers](#grading-en)
- [Scoring short answers](#rating-en)
- [Entering paper tests](#data-entry-en)
- [For teachers](#teacher-en)
- [For students](#student-en)
- [Keeping data private](#privacy-en)

## Research team · Nhóm nghiên cứu

- [Signing in for the first time](#start-staff-en)
- [Who can do what](#roles-en)
- [Creating student accounts](#accounts-en)
- [Questionnaires and versions](#questionnaires-en)
- [Results and exports](#analysis-en)
- [Coding turns](#coding-en)
- [Grading short answers](#grading-en)
- [Scoring short answers](#rating-en)
- [For students](#student-en)
- [Keeping data private](#privacy-en)

## Coder · Người mã hoá

- [Signing in for the first time](#start-staff-en)
- [Who can do what](#roles-en)
- [Creating student accounts](#accounts-en)
- [Coding turns](#coding-en)
- [Keeping data private](#privacy-en)

## Rater · Người chấm

- [Signing in for the first time](#start-staff-en)
- [Who can do what](#roles-en)
- [Creating student accounts](#accounts-en)
- [Scoring short answers](#rating-en)
- [Keeping data private](#privacy-en)

## Data entry · Người nhập liệu

- [Signing in for the first time](#start-staff-en)
- [Who can do what](#roles-en)
- [Entering paper tests](#data-entry-en)
- [Keeping data private](#privacy-en)

## Teacher · Giáo viên

- [Signing in for the first time](#start-staff-en)
- [Who can do what](#roles-en)
- [Grading short answers](#grading-en)
- [For teachers](#teacher-en)
- [For students](#student-en)
- [Keeping data private](#privacy-en)

## Student · Học sinh

- [For students](#student-en)

---

<a id="start-staff-en"></a>
## Signing in for the first time

*For: Principal investigator, Research team, Coder, Rater, Data entry, Teacher*

1. Open the invitation email and press the link. The site opens so you can set a password (at least 10 characters).
2. Install an authenticator app on your phone (Google Authenticator, Microsoft Authenticator …). Scan the QR code on the screen and type the 6-digit code.
3. From then on: open the site, add #/staff to the end of the address, and type your email, password and 6-digit code.

If the link in the email was already used or has expired, type your email and press **Forgot or set password** to get a new one. If you change phones, ask the principal investigator to reset your second sign-in step.

Never type a student's name in any field. Every action is recorded in the audit log.

### Đăng nhập lần đầu

1. Mở email mời và bấm vào liên kết. Trang web mở ra để bạn đặt mật khẩu (ít nhất 10 ký tự).
2. Cài một ứng dụng xác thực trên điện thoại (Google Authenticator, Microsoft Authenticator…). Quét mã QR trên màn hình rồi nhập mã 6 số.
3. Từ lần sau: mở trang web, thêm #/staff vào cuối địa chỉ, nhập email, mật khẩu và mã 6 số.

Nếu liên kết trong email đã được dùng hoặc hết hạn, nhập email rồi bấm **Quên / đặt mật khẩu** để nhận liên kết mới. Nếu bạn đổi điện thoại, nhờ nghiên cứu viên chính đặt lại bước xác thực thứ hai.

Không bao giờ ghi tên học sinh ở bất kỳ ô nào. Mọi thao tác đều được ghi vào nhật ký.

---

<a id="roles-en"></a>
## Who can do what

*For: Principal investigator, Research team, Coder, Rater, Data entry, Teacher*

- **Principal investigator:** everything, including giving roles, managing questionnaires and their versions, opening sessions and exporting data.
- **Research team:** sees all research data, creates student accounts and exports data; does not change content.
- **Coder:** codes the turns assigned to them and creates student accounts.
- **Rater:** scores the short answers assigned to them and creates student accounts.
- **Data entry:** types in paper tests for the classes assigned to them.
- **Teacher:** opens and closes sessions for their own classes, and sees the proctor screen and class reports. Teachers do not create student accounts and never see individual answers.
- **Student:** only does the work, with the code on their slip and the session PIN.

### Ai được làm gì

- **Nghiên cứu viên chính:** mọi việc, gồm cấp vai trò, quản lý phiếu khảo sát và phiên bản, mở phiên, xuất dữ liệu.
- **Nhóm nghiên cứu:** xem mọi dữ liệu nghiên cứu, tạo tài khoản học sinh, xuất dữ liệu; không sửa nội dung.
- **Người mã hoá:** mã hoá lượt hỏi được giao, tạo tài khoản học sinh.
- **Người chấm:** chấm câu tự luận được giao, tạo tài khoản học sinh.
- **Người nhập liệu:** nhập bài kiểm tra giấy của các lớp được giao.
- **Giáo viên:** mở/đóng phiên của lớp mình, xem màn hình giám sát và báo cáo lớp. Giáo viên không tạo tài khoản học sinh và không thấy câu trả lời của từng em.
- **Học sinh:** chỉ làm bài bằng mã trên phiếu và mã PIN của phiên.

---

<a id="accounts-en"></a>
## Creating student accounts

*For: Principal investigator, Research team, Coder, Rater*

Open **Student accounts** and choose the class.

- **Number them for me:** type how many accounts you need and the prefix (usually S). The app takes the next free numbers, for example S0031 to S0060.
- **Use IDs I choose:** paste a list of IDs, one per line (for example S0101). Each ID can be used once. If an ID already has an account or is in the wrong form, no accounts are created and the page names the IDs to fix.

Each account is the ID plus three random characters (S0101-K7Q), so nobody can guess another student's code. After creating them, press **Download the list (CSV)** to keep a copy, or **Print code slips** to print slips to hand out. The list that matches names to codes is kept on paper only, offline.

Coders and raters see only the code, class and status, never consent forms or answers.

### Tạo tài khoản học sinh

Mở **Tài khoản học sinh** và chọn lớp.

- **Đánh số tự động:** nhập số tài khoản cần tạo và chữ đầu mã (thường là S). Hệ thống lấy các số tiếp theo còn trống, ví dụ S0031 đến S0060.
- **Dùng mã số tôi chọn:** dán danh sách mã số, mỗi dòng một mã (ví dụ S0101). Mỗi mã số chỉ dùng được một lần; nếu một mã đã có tài khoản hoặc sai dạng, không tài khoản nào được tạo và trang báo mã nào cần sửa.

Mỗi tài khoản là mã số cộng ba ký tự ngẫu nhiên (S0101-K7Q), để không ai đoán được mã của bạn khác. Sau khi tạo, bấm **Tải danh sách (CSV)** để lưu, hoặc **In phiếu mã** để in phiếu phát tận tay. Danh sách ghép tên với mã chỉ giữ trên giấy, ngoại tuyến.

Người mã hoá và người chấm chỉ thấy mã, lớp và trạng thái; không thấy phiếu đồng ý hay câu trả lời.

---

<a id="questionnaires-en"></a>
## Questionnaires and versions

*For: Principal investigator, Research team*

Open **Instruments and codebook**.

1. **Upload a questionnaire:** download the sample codebook file, fill in the questions (item code, part, Likert scale, scale labels …) and upload it. docs/CODEBOOK.md explains every column.
2. **Make a new version:** choose the earlier version, give a new ID (for example Q-MAIN-v2) and a version label, and press **Make draft**. The new version copies every question; earlier answers stay with the earlier version.
3. **Add questions:** press **Add** for one question, or upload a codebook file with the version's ID to add many at once (matching codes are updated).
4. **Delete questions:** press **Delete** on a row, or tick several rows and press **Delete selected**. Questions that already have answers cannot be deleted; make a new version without them instead.
5. **Status:** draft while you write it, active when a session uses it, retired when it is no longer used. **Lock** a version before data collection so nobody can change its questions.
6. **Delete a version:** only possible when it has no answers and no session uses it.

Only the principal investigator can make changes; the research team can look.

### Phiếu khảo sát và phiên bản

Mở **Công cụ và bộ mã**.

1. **Tải phiếu lên:** tải tệp bộ mã mẫu, điền câu hỏi (mã câu, phần, thang Likert, nhãn thang…), rồi tải lên. Xem docs/CODEBOOK.md để biết từng cột.
2. **Tạo phiên bản mới:** chọn phiên bản cũ, đặt ID mới (ví dụ Q-MAIN-v2) và nhãn phiên bản, bấm **Tạo bản nháp**. Bản mới chép toàn bộ câu hỏi; câu trả lời cũ vẫn gắn với phiên bản cũ.
3. **Thêm câu:** bấm **Thêm** để thêm một câu, hoặc tải tệp bộ mã với ID của phiên bản để thêm nhiều câu một lúc (câu trùng mã được cập nhật).
4. **Xoá câu:** bấm **Xoá** ở một dòng, hoặc đánh dấu nhiều dòng rồi bấm **Xoá các dòng đã chọn**. Câu đã có câu trả lời thì không xoá được; hãy tạo phiên bản mới không có câu đó.
5. **Trạng thái:** nháp khi đang soạn, đang dùng (active) khi gắn vào phiên, ngừng dùng (retired) khi thôi dùng. **Khoá** một phiên bản trước khi thu dữ liệu để không ai sửa được câu hỏi.
6. **Xoá phiên bản:** chỉ được khi phiên bản chưa có câu trả lời và chưa gắn vào phiên nào.

Chỉ nghiên cứu viên chính sửa được; nhóm nghiên cứu xem.

---

<a id="study-setup-en"></a>
## Preparing a round

*For: Principal investigator*

1. **Waves, rounds, schools, classes:** create the wave, round, schools and classes. Link each class to its teacher with the teacher code.
2. **Users and roles** (Admin): invite people in Supabase, then give each one a role and their classes.
3. **Student accounts:** create accounts and print the code slips; tick consent from the paper forms.
4. **Content:** enter passages, questions and task forms for each language and text type.
5. **Tutor settings:** choose the model provider, run the evaluation bank, then **freeze** the tutor version before the main sessions.
6. **Sessions:** create a session for each class and round; the teacher opens it and reads the PIN to the class.
7. Before exporting, check the **Round matching** report for missing or duplicate codes.

### Chuẩn bị một đợt khảo sát

1. **Đợt, vòng, trường, lớp:** tạo đợt (wave), vòng (round), trường và lớp. Gắn giáo viên vào lớp bằng mã giáo viên.
2. **Người dùng và vai trò** (Quản trị): mời người dùng trong Supabase, rồi cấp vai trò và lớp phụ trách.
3. **Tài khoản học sinh:** tạo tài khoản và in phiếu mã; đánh dấu đồng ý theo phiếu giấy.
4. **Nội dung:** nhập văn bản, câu hỏi và đề cho từng ngôn ngữ và loại văn bản.
5. **Quản lý prompt:** chọn nhà cung cấp mô hình, chạy bộ đánh giá, rồi **đóng băng** phiên bản trợ lý trước buổi chính.
6. **Mở/đóng phiên:** tạo phiên cho từng lớp và vòng; giáo viên mở phiên và đọc mã PIN cho lớp.
7. Trước khi xuất dữ liệu, xem **Ghép mã giữa các vòng** để chắc không có mã thiếu hoặc trùng.

---

<a id="analysis-en"></a>
## Results and exports

*For: Principal investigator, Research team*

- **Results:** each student's results; pick a **Round** and a **Class** from the drop-down lists. Press **Log** to replay the chat, including blocked and regenerated replies.
- **Export the ticked rows:** tick students one by one, or press **Select all** / **Deselect all**, then **Export Excel (.xlsx)** or **Export CSV**. Every export is recorded.
- **Indicators:** log indicators (time, number of turns, copies from the chat …).
- **Exports:** download CSV files with one row per student, one row per turn, or every tutor try. Withdrawn students and students without full consent are left out. Every export is recorded.
- **Class reports:** class-level figures for teachers; small groups are hidden.

### Xem kết quả và xuất dữ liệu

- **Xem kết quả:** kết quả từng học sinh; chọn **Vòng** và **Lớp** trong danh sách thả xuống. Bấm **Log** để xem lại cuộc trò chuyện, kể cả các lần trả lời bị chặn và tạo lại.
- **Xuất các dòng đã chọn:** đánh dấu từng học sinh, hoặc bấm **Chọn tất cả** / **Bỏ chọn tất cả**, rồi bấm **Xuất Excel (.xlsx)** hoặc **Xuất CSV**. Mỗi lần xuất được ghi nhật ký.
- **Chỉ số:** chỉ số nhật ký (thời gian, số lượt hỏi, sao chép từ khung trò chuyện…).
- **Xuất dữ liệu:** tải CSV một dòng mỗi học sinh, một dòng mỗi lượt hỏi, hoặc mọi lần thử của trợ lý. Học sinh đã rút hoặc chưa đủ đồng ý không có trong dữ liệu xuất. Mỗi lần xuất được ghi nhật ký.
- **Báo cáo lớp:** số liệu cấp lớp cho giáo viên; nhóm nhỏ bị ẩn.

---

<a id="coding-en"></a>
## Coding turns

*For: Coder, Principal investigator, Research team*

Open **Coding workbench**. Each screen is one student turn, with the two turns before it, the question being worked on and the tutor's reply. Choose a code using the definitions beside it, add a note if needed, and save. You do not see student codes, classes or scores, so your coding stays blind. When all your turns are done, the page says so.

### Mã hoá lượt hỏi

Mở **Mã hoá lượt hỏi**. Mỗi màn hình là một lượt hỏi của học sinh, kèm hai lượt trước, câu hỏi đang làm và câu trả lời của trợ lý. Chọn mã theo định nghĩa ở cột bên, thêm ghi chú nếu cần, rồi lưu. Bạn không thấy mã học sinh, lớp hay điểm, để việc mã hoá không bị ảnh hưởng. Khi hết lượt được giao, trang báo đã xong.

---

<a id="grading-en"></a>
## Grading short answers

*For: Principal investigator, Research team, Teacher*

Open **Grade short answers**. Use **Round**, **Class** or **Question** to filter, and tick **Ungraded only** to see only answers without a score.

1. Read the student's answer, and open **Rubric and model answer** if you need them.
2. Pick a score (in half points, up to the maximum) and press **Save grade**.
3. To change it, pick another score and save again; **Clear grade** removes it.

A grade saved here is the final score and shows at once on the **Results** page. Teachers see only their own classes, and student codes only. Every grade is recorded in the audit log. If the team also uses blinded raters, their scores feed the agreement figures and do not replace a grade saved here.

### Chấm câu trả lời ngắn

Mở **Chấm câu trả lời ngắn**. Chọn **Vòng**, **Lớp** hoặc **Câu hỏi** để lọc; đánh dấu **Chỉ câu chưa chấm** để chỉ thấy câu còn trống điểm.

1. Đọc câu trả lời của học sinh, mở **Hướng dẫn chấm và đáp án mẫu** nếu cần.
2. Chọn điểm (theo nửa điểm, đến điểm tối đa) rồi bấm **Lưu điểm**.
3. Muốn sửa, chọn điểm khác và lưu lại; **Xoá điểm** để bỏ điểm.

Điểm lưu ở đây là điểm cuối cùng và hiện ngay ở trang **Xem kết quả**. Giáo viên chỉ thấy lớp của mình và chỉ thấy mã học sinh. Mọi lần chấm được ghi nhật ký. Nếu nhóm nghiên cứu dùng thêm người chấm độc lập, điểm của họ dùng để tính độ đồng thuận và không thay điểm đã chấm ở đây.

---

<a id="rating-en"></a>
## Scoring short answers

*For: Rater, Principal investigator, Research team*

Open **Short-answer rating**. Each answer appears with its question and rubric. Score it against the rubric and save. You do not know whose answer it is or which group it comes from. Some answers are scored by two raters to check agreement; the principal investigator sees the agreement figures.

### Chấm câu tự luận

Mở **Chấm câu tự luận**. Mỗi câu trả lời hiện kèm câu hỏi và thang chấm. Chấm theo thang chấm rồi lưu. Bạn không biết câu trả lời của ai và từ nhóm nào. Một phần câu trả lời được hai người chấm để tính độ đồng thuận; nghiên cứu viên chính xem kết quả ở mục độ đồng thuận.

---

<a id="data-entry-en"></a>
## Entering paper tests

*For: Data entry, Principal investigator*

Open **Paper test entry**, choose the class, and choose **First entry** or **Second entry (check)**. Type the code on the paper and each answer exactly as written, including blank answers. A second person does the second entry; any differences appear under **Double-entry mismatches** to check against the paper.

### Nhập bài kiểm tra giấy

Mở **Nhập bài kiểm tra giấy**, chọn lớp và chọn **Lần nhập đầu** hoặc **Lần nhập thứ hai (kiểm tra)**. Nhập mã trên bài và câu trả lời của từng câu đúng như trên giấy, kể cả câu bỏ trống. Lần nhập thứ hai do người khác làm; các chỗ khác nhau hiện ở mục **Lệch giữa hai lần nhập** để đối chiếu với bài giấy.

---

<a id="teacher-en"></a>
## For teachers

*For: Teacher, Principal investigator*

1. Open **Proctor screen** and choose your class's session.
2. Press **Open session** and write the PIN on the board.
3. Students type the code on their slip and the PIN. The proctor screen shows how many are working and how many have submitted, never their answers.
4. If a computer freezes, the student signs in again with the same code; their work is saved.
5. Note any incident (network or power loss …) under **Incident note**.
6. When time is up, press **Close session**. Students who have not submitted are signed out.

Read the **Lesson scripts** before the lesson. Do not help students answer the reading questions.

### Hướng dẫn cho giáo viên

1. Mở **Giám sát lớp** và chọn phiên của lớp bạn.
2. Bấm **Mở phiên**, rồi viết mã PIN lên bảng.
3. Học sinh nhập mã trên phiếu và mã PIN. Màn hình giám sát cho biết bao nhiêu em đang làm và đã nộp, không hiện câu trả lời.
4. Nếu máy của em nào bị treo, em chỉ cần đăng nhập lại bằng cùng mã; bài đã lưu.
5. Ghi lại sự cố (mất mạng, mất điện…) ở mục **Ghi chú sự cố**.
6. Hết giờ, bấm **Đóng phiên**. Em nào chưa nộp sẽ bị đăng xuất.

Đọc **Kịch bản tiết học** trước buổi học. Không giúp học sinh trả lời câu hỏi đọc hiểu.

---

<a id="student-en"></a>
## For students

*For: Student, Teacher, Principal investigator, Research team*

1. Type **your code** (on your code slip) and the **PIN** your teacher writes on the board, then press **Start**.
2. The first time, you can make a backup code (the first letter of your mother's given name and the last digit of your house number) so your code can be found if you lose the slip.
3. **Questionnaire:** there are no right or wrong answers. Answer honestly. Teachers never see your individual answers.
4. **Part 1:** read the text and answer the questions. You can ask the reading tutor in the panel beside it. The tutor gives hints, not answers. You may copy text from the chat.
5. **Part 2:** you work on your own, without the tutor.
6. Your work saves by itself. If the computer freezes, sign in again with the same code.

Never type your name, phone number or address anywhere, including the chat. Keep your code slip for every session.

### Hướng dẫn cho học sinh

1. Nhập **mã của em** (trên phiếu mã) và **mã PIN** thầy cô viết trên bảng, rồi bấm **Vào bài**.
2. Lần đầu, em có thể tạo mã dự phòng (chữ cái đầu tên mẹ và chữ số cuối số nhà) để tìm lại mã nếu mất phiếu.
3. **Phiếu khảo sát:** không có câu trả lời đúng hay sai. Trả lời thật lòng. Thầy cô không thấy câu trả lời của từng em.
4. **Phần 1:** đọc văn bản và trả lời câu hỏi. Em có thể hỏi trợ lý đọc ở khung bên cạnh. Trợ lý gợi ý chứ không cho đáp án. Em được sao chép chữ từ khung trò chuyện.
5. **Phần 2:** em tự làm, không có trợ lý.
6. Bài tự lưu. Nếu máy bị treo, đăng nhập lại bằng cùng mã.

Không ghi tên, số điện thoại hay địa chỉ ở bất kỳ đâu, kể cả trong khung trò chuyện. Giữ phiếu mã cho tất cả các buổi.

---

<a id="privacy-en"></a>
## Keeping data private

*For: Principal investigator, Research team, Coder, Rater, Data entry, Teacher*

- Use student codes only, never names. The list matching names to codes stays on paper.
- Do not take screenshots or send data outside the research team.
- Keep exported files only where the research team agreed, and delete temporary copies after use.
- When you leave the team, tell the principal investigator so your account can be turned off.

### Giữ dữ liệu riêng tư

- Chỉ dùng mã học sinh, không dùng tên. Danh sách ghép tên với mã chỉ giữ trên giấy.
- Không chụp màn hình hay gửi dữ liệu ra ngoài nhóm nghiên cứu.
- Tệp xuất chỉ lưu ở nơi nhóm nghiên cứu đã thống nhất, và xoá bản tạm sau khi dùng.
- Khi rời nhóm, báo nghiên cứu viên chính để tắt tài khoản.

---
