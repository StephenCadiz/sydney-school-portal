begin;

-- Keep the Friday Exam Practice activity list aligned with the admin form.
-- Writing was added to the application options, but the original database
-- check constraint still allowed only Reading, Listening and Use of English.
alter table public.friday_exam_practice_sessions
  drop constraint if exists friday_exam_practice_sessions_activity_type_check;

alter table public.friday_exam_practice_sessions
  add constraint friday_exam_practice_sessions_activity_type_check
  check (
    activity_type = any (
      array[
        'Reading'::text,
        'Listening'::text,
        'Use of English'::text,
        'Writing'::text
      ]
    )
  );

commit;
