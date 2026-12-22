begin;

alter table public.follow_up_entries
  add column if not exists entry_type text not null default 'note';

alter table public.follow_up_entries
  add column if not exists event_title text;

alter table public.follow_up_entries
  add column if not exists event_type text;

alter table public.follow_up_entries
  add column if not exists event_at timestamptz;

alter table public.follow_up_entries
  add column if not exists meeting_parent_names text;

alter table public.follow_up_entries
  add column if not exists meeting_teacher_id uuid references public.profiles(id);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.follow_up_entries'::regclass
      and conname = 'follow_up_entries_entry_type_check'
  ) then
    alter table public.follow_up_entries
      add constraint follow_up_entries_entry_type_check
      check (entry_type in ('note', 'event', 'past_parent_meeting'));
  end if;
end;
$$;

create index if not exists follow_up_entries_event_at_idx
  on public.follow_up_entries (follow_up_document_id, event_at);

comment on column public.follow_up_entries.entry_type is
  'Timeline entry kind: note, event, or a historical parent meeting.';

comment on column public.follow_up_entries.meeting_parent_names is
  'Parent or guardian names recorded for a historical parent meeting.';

commit;
