-- Demo data for trying the app. Everything here is a placeholder: the
-- passages were written for testing only and are NOT study materials, and
-- the demo codes belong to no real student. Delete the demo school before
-- the pilot (Admin > Remove demo data), or skip this file.

insert into public.schools (school_code, type, setting, province)
values ('DEMO', 'public', 'urban', 'Demo') on conflict do nothing;
insert into public.teachers (teacher_code, school_code) values ('TDEMO', 'DEMO') on conflict do nothing;
insert into public.classes (class_code, school_code, wave_id, teacher_code)
values ('DEMO-11A1', 'DEMO', 'PILOT', 'TDEMO') on conflict do nothing;

insert into public.participants (student_code, class_code, first_wave, parental_consent, student_assent)
values ('D0001-DEM', 'DEMO-11A1', 'PILOT', true, true),
       ('D0002-DEM', 'DEMO-11A1', 'PILOT', true, true),
       ('D0003-DEM', 'DEMO-11A1', 'PILOT', true, true)
on conflict do nothing;

insert into public.passages (passage_id, title, language, genre, text_type, body, is_placeholder, permission_note) values
('DEMO-VI-LIT', 'Chiếc đèn dầu (văn bản mẫu)', 'vi', 'literary', 'short story',
$t$Nhà bà ngoại có một chiếc đèn dầu cũ đặt trên bàn thờ. Từ khi làng có điện, cả nhà ai cũng bảo cất nó đi cho gọn. Bà chỉ cười: "Điện sáng thật, nhưng đèn này đã thắp cho mẹ con học bài suốt những năm khó khăn."

Mùa hè năm ấy, một trận bão làm cả làng mất điện ba đêm liền. Bà lau chiếc đèn, châm dầu, rồi đặt nó giữa nhà. Ánh lửa nhỏ run run mà ấm áp. Lần đầu tiên tôi thấy mẹ ngồi im lặng thật lâu bên ánh đèn, như đang trò chuyện với chính tuổi thơ của mình.$t$,
true, 'Written for testing. Not a study passage.'),
('DEMO-VI-INF', 'Thói quen đọc của học sinh (văn bản mẫu)', 'vi', 'informational', 'expository',
$t$Đọc sách đều đặn giúp học sinh mở rộng vốn từ và rèn khả năng tập trung. Một số trường đã dành mười lăm phút đầu buổi học để cả lớp cùng đọc một cuốn sách tự chọn.

Tuy nhiên, thói quen đọc không hình thành sau vài ngày. Các chuyên gia giáo dục cho rằng điều quan trọng là học sinh được chọn cuốn sách mình thích, và được trò chuyện về điều mình đã đọc thay vì chỉ làm bài kiểm tra.$t$,
true, 'Written for testing. Not a study passage.'),
('DEMO-EN-LIT', 'The weather notebook (sample)', 'en', 'literary', 'short story',
$t$Every evening my uncle wrote one line in a small blue notebook before he lit the lamp at the end of the pier. The family laughed at him: who would ever read a notebook about the weather? Years later the town rebuilt the harbour and needed to know how high the winter waves had reached. Nobody had measured them, except my uncle. He simply handed over the notebook.$t$,
true, 'Written for testing. Not a study passage.'),
('DEMO-EN-INF', 'Libraries after dark (sample)', 'en', 'informational', 'expository',
$t$Some city libraries now stay open until midnight. Librarians say that evening visitors are often students who share a small flat with their family and need a quiet place to work.

Late opening costs money, mainly for staff and heating. To keep costs down, several libraries use volunteers in the evening and close the upper floors, so that only the main reading room stays open.$t$,
true, 'Written for testing. Not a study passage.')
on conflict do nothing;

insert into public.test_items (item_id, passage_id, form, number, type, cognitive_level, stem, options, answer_key, rubric, model_answer, max_score) values
-- Vietnamese, part 1 (with the tutor)
('DEMO-VI-LIT-1', 'DEMO-VI-LIT', 'task_part1', 1, 'mc', 'recognizing', 'Vì sao cả nhà muốn cất chiếc đèn dầu đi?',
 '[{"key":"A","text":"Vì đèn đã hỏng"},{"key":"B","text":"Vì làng đã có điện"},{"key":"C","text":"Vì bà muốn thế"},{"key":"D","text":"Vì đèn hết dầu"}]', 'B', null, null, 1),
('DEMO-VI-LIT-2', 'DEMO-VI-LIT', 'task_part1', 2, 'mc', 'understanding', 'Hình ảnh "ánh lửa nhỏ run run mà ấm áp" gợi cảm xúc nào rõ nhất?',
 '[{"key":"A","text":"Sợ hãi"},{"key":"B","text":"Bình yên và gắn bó"},{"key":"C","text":"Buồn chán"},{"key":"D","text":"Tức giận"}]', 'B', null, null, 1),
('DEMO-VI-LIT-3', 'DEMO-VI-LIT', 'task_part1', 3, 'sa', 'applying_evaluating', 'Theo em, chiếc đèn dầu có ý nghĩa gì với bà và mẹ? Dẫn một chi tiết trong văn bản.',
 null, null, '2 = nêu được đèn gắn với ký ức, sự hy sinh/những năm khó khăn và dẫn chi tiết (thắp cho mẹ học bài, mẹ ngồi lặng bên đèn); 1 = cách hiểu hợp lý nhưng không có chi tiết; 0 = sai hoặc bỏ trống.',
 'Chiếc đèn gắn với ký ức những năm khó khăn, khi nó thắp sáng cho mẹ học bài, nên nó là kỷ niệm quý giá của gia đình.', 2),
-- Vietnamese, part 2 (alone)
('DEMO-VI-INF-1', 'DEMO-VI-INF', 'task_part2', 1, 'mc', 'recognizing', 'Theo văn bản, một số trường dành bao nhiêu phút đầu buổi để đọc sách?',
 '[{"key":"A","text":"Năm phút"},{"key":"B","text":"Mười phút"},{"key":"C","text":"Mười lăm phút"},{"key":"D","text":"Ba mươi phút"}]', 'C', null, null, 1),
('DEMO-VI-INF-2', 'DEMO-VI-INF', 'task_part2', 2, 'mc', 'understanding', 'Ý chính của đoạn thứ hai là gì?',
 '[{"key":"A","text":"Đọc sách giúp tăng vốn từ"},{"key":"B","text":"Thói quen đọc cần thời gian và sự tự chọn"},{"key":"C","text":"Học sinh không thích đọc"},{"key":"D","text":"Kiểm tra giúp học sinh đọc nhiều hơn"}]', 'B', null, null, 1),
('DEMO-VI-INF-3', 'DEMO-VI-INF', 'task_part2', 3, 'sa', 'applying_evaluating', 'Em có đồng ý rằng trò chuyện về sách tốt hơn làm bài kiểm tra không? Vì sao?',
 null, null, '2 = nêu quan điểm rõ ràng và lý giải dựa vào văn bản; 1 = có quan điểm nhưng lý giải chung chung; 0 = không trả lời.',
 'Trò chuyện về sách giúp học sinh hứng thú và hiểu sâu hơn, như văn bản nói thói quen đọc cần được nuôi dưỡng.', 2),
-- English, part 1 (with the tutor)
('DEMO-EN-LIT-1', 'DEMO-EN-LIT', 'task_part1', 1, 'mc', 'recognizing', 'Why did the family laugh at the uncle?',
 '[{"key":"A","text":"His notebook was full of jokes."},{"key":"B","text":"They thought nobody would read notes about the weather."},{"key":"C","text":"He forgot to light the lamp."},{"key":"D","text":"The notebook was very old."}]', 'B', null, null, 1),
('DEMO-EN-LIT-2', 'DEMO-EN-LIT', 'task_part1', 2, 'sa', 'understanding', 'Why did the notebook become important in the end? Use one detail from the text to support your answer.',
 null, null, '2 = explains that the notes were the only record of the wave heights the town needed and cites the harbour rebuilding; 1 = plausible idea without textual support; 0 = inaccurate or no answer.',
 'It was the only record of how high the winter waves had reached, which the town needed when it rebuilt the harbour.', 2),
-- English, part 2 (alone)
('DEMO-EN-INF-1', 'DEMO-EN-INF', 'task_part2', 1, 'mc', 'recognizing', 'Who are many evening visitors, according to librarians?',
 '[{"key":"A","text":"Tourists"},{"key":"B","text":"Retired people"},{"key":"C","text":"Students who need a quiet place"},{"key":"D","text":"Library volunteers"}]', 'C', null, null, 1),
('DEMO-EN-INF-2', 'DEMO-EN-INF', 'task_part2', 2, 'sa', 'understanding', 'How do some libraries keep the cost of late opening down? Give one way from the text.',
 null, null, '2 = names volunteers or closing the upper floors, in own words; 1 = vague or partly correct; 0 = incorrect or blank.',
 'They use volunteers in the evening and close the upper floors so only the main reading room stays open.', 2)
on conflict do nothing;

update public.test_items set parallel_item_id = 'DEMO-VI-INF-1' where item_id = 'DEMO-VI-LIT-1';
update public.test_items set parallel_item_id = 'DEMO-VI-INF-2' where item_id = 'DEMO-VI-LIT-2';
update public.test_items set parallel_item_id = 'DEMO-VI-INF-3' where item_id = 'DEMO-VI-LIT-3';
update public.test_items set parallel_item_id = 'DEMO-EN-INF-1' where item_id = 'DEMO-EN-LIT-1';
update public.test_items set parallel_item_id = 'DEMO-EN-INF-2' where item_id = 'DEMO-EN-LIT-2';

insert into public.task_forms (form_id, language, part1_passage_id, part2_passage_id, part1_minutes, part2_minutes, counterbalance_label) values
('DEMO-VI', 'vi', 'DEMO-VI-LIT', 'DEMO-VI-INF', 30, 15, 'Demo'),
('DEMO-EN', 'en', 'DEMO-EN-LIT', 'DEMO-EN-INF', 30, 15, 'Demo')
on conflict do nothing;

insert into public.sessions (class_code, round_id, kind, instrument_id, teacher_can_open)
select 'DEMO-11A1', 'PILOT-Q', 'questionnaire', 'Q-SAMPLE', true
where not exists (select 1 from public.sessions where class_code = 'DEMO-11A1' and round_id = 'PILOT-Q');

insert into public.sessions (class_code, round_id, kind, form_id, config_id, teacher_can_open)
select 'DEMO-11A1', 'PILOT-TASK', 'task', 'DEMO-VI', config_id, true
from public.tutor_configs where name = 'tutor-vi' and version = 1
and not exists (select 1 from public.sessions where class_code = 'DEMO-11A1' and round_id = 'PILOT-TASK');

-- PI helper: remove all demo records in one go.
create or replace function public.remove_demo_data() returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not app_private.is_pi() then raise exception 'not allowed'; end if;
  delete from public.sessions where class_code = 'DEMO-11A1';
  delete from public.participants where class_code = 'DEMO-11A1';
  delete from public.class_history where class_code = 'DEMO-11A1';
  delete from public.task_forms where form_id like 'DEMO-%';
  delete from public.test_items where item_id like 'DEMO-%';
  delete from public.passages where passage_id like 'DEMO-%';
  delete from public.classes where class_code = 'DEMO-11A1';
  delete from public.teachers where teacher_code = 'TDEMO';
  delete from public.schools where school_code = 'DEMO';
end $$;
revoke execute on function public.remove_demo_data() from anon, public;
grant execute on function public.remove_demo_data() to authenticated;
