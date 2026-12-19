-- Phase 2: text site notes join the backup. No photos, voice, sketches or coordinates.

alter table public.checklist_item add column "systemKey" text;

create table public.site_entry (
  user_id uuid not null default auth.uid(),
  id uuid not null,
  "projectId" uuid not null,
  type text not null check (type = 'TEXT'),
  tags jsonb not null,
  note text not null,
  "createdAt" bigint not null,
  primary key (user_id, id),
  foreign key (user_id, "projectId") references public.project (user_id, id) on delete cascade
);

alter table public.site_entry enable row level security;
create policy own_rows on public.site_entry for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.site_entry from anon;
grant select, insert, update, delete on public.site_entry to authenticated;

create or replace function public.push_snapshot(base_revision integer, payload jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_revision integer;
  next_revision integer;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if pg_column_size(payload) > 5 * 1024 * 1024 then
    raise exception 'backup_too_large';
  end if;

  insert into public.cloud_state (user_id, revision) values (auth.uid(), 0) on conflict (user_id) do nothing;
  select s.revision into current_revision from public.cloud_state s where s.user_id = auth.uid() for update;
  if current_revision is distinct from base_revision then
    raise exception 'stale_revision';
  end if;
  next_revision := current_revision + 1;

  delete from public.project p where p.user_id = auth.uid(); -- children cascade

  insert into public.project (id, name, subject, "locationLabel", "createdAt")
  select * from jsonb_to_recordset(payload -> 'projects')
    as x(id uuid, name text, subject text, "locationLabel" text, "createdAt" bigint);

  insert into public.submission (id, "projectId", title, "dueAt", "printLeadHours", "completedAt")
  select * from jsonb_to_recordset(payload -> 'submissions')
    as x(id uuid, "projectId" uuid, title text, "dueAt" bigint, "printLeadHours" integer, "completedAt" bigint);

  insert into public.plate (id, "submissionId", name, "sheetSize", scale, type, status, position)
  select * from jsonb_to_recordset(payload -> 'plates')
    as x(id uuid, "submissionId" uuid, name text, "sheetSize" text, scale text, type text, status text, position integer);

  insert into public.checklist_item (id, "plateId", label, done, position, "systemKey")
  select * from jsonb_to_recordset(payload -> 'checklistItems')
    as x(id uuid, "plateId" uuid, label text, done boolean, position integer, "systemKey" text);

  insert into public.site_entry (id, "projectId", type, tags, note, "createdAt")
  select * from jsonb_to_recordset(coalesce(payload -> 'siteEntries', '[]'::jsonb))
    as x(id uuid, "projectId" uuid, type text, tags jsonb, note text, "createdAt" bigint);

  update public.cloud_state s set revision = next_revision where s.user_id = auth.uid();
  insert into public.backup_history (revision, payload) values (next_revision, payload);
  delete from public.backup_history h where h.user_id = auth.uid() and h.revision <= next_revision - 5;
  return next_revision;
end $$;
