begin;

alter table public.follow_up_documents
  add column if not exists parent_meeting_scheduled_at timestamptz;

alter table public.follow_up_documents
  add column if not exists parent_meeting_parent_informed boolean not null default false;

alter table public.follow_up_documents
  add column if not exists parent_meeting_accepted boolean not null default false;

alter table public.follow_up_documents
  add column if not exists parent_meeting_summary text;

alter table public.follow_up_documents
  add column if not exists parent_meeting_teacher_acknowledged_at timestamptz;

create index if not exists follow_up_documents_parent_meeting_teacher_idx
  on public.follow_up_documents (teacher_id, parent_meeting_scheduled_at)
  where parent_meeting_accepted = true
    and parent_meeting_scheduled_at is not null;

comment on column public.follow_up_documents.parent_meeting_scheduled_at is
  'Scheduled date and time for an optional parent meeting attached to this follow-up.';

comment on column public.follow_up_documents.parent_meeting_parent_informed is
  'Whether the parent has been informed about the proposed meeting.';

comment on column public.follow_up_documents.parent_meeting_accepted is
  'Whether the parent has accepted the proposed meeting.';

comment on column public.follow_up_documents.parent_meeting_summary is
  'Admin-entered summary of the parent meeting after it takes place.';

comment on column public.follow_up_documents.parent_meeting_teacher_acknowledged_at is
  'When the assigned teacher acknowledged the parent-meeting dashboard card.';

commit;
