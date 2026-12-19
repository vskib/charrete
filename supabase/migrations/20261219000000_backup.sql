-- Cloud backup of the text data. Photos and coordinates are never sent.
-- Every row belongs to one user; row-level security hides everyone else's.

create table public.project (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  name text not null,
  subject text not null,
  "locationLabel" text,
  "createdAt" bigint not null,
  primary key (user_id, id)
);

create table public.submission (
  user_id uuid not null default auth.uid(),
  id uuid not null,
  "projectId" uuid not null,
  title text not null,
  "dueAt" bigint not null,
  "printLeadHours" integer not null check ("printLeadHours" >= 0),
  "completedAt" bigint,
  primary key (user_id, id),
  foreign key (user_id, "projectId") references public.project (user_id, id) on delete cascade
);

create table public.plate (
  user_id uuid not null default auth.uid(),
  id uuid not null,
  "submissionId" uuid not null,
  name text not null,
  "sheetSize" text not null,
  scale text not null,
  type text not null,
  status text not null,
  position integer not null,
  primary key (user_id, id),
  foreign key (user_id, "submissionId") references public.submission (user_id, id) on delete cascade
);

create table public.checklist_item (
  user_id uuid not null default auth.uid(),
  id uuid not null,
  "plateId" uuid not null,
  label text not null,
  done boolean not null,
  position integer not null,
  primary key (user_id, id),
  foreign key (user_id, "plateId") references public.plate (user_id, id) on delete cascade
);

create table public.cloud_state (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision integer not null
);

create table public.backup_history (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  revision integer not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, revision)
);

do $$
declare t text;
begin
  foreach t in array array['project', 'submission', 'plate', 'checklist_item', 'cloud_state', 'backup_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy own_rows on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Replaces the caller's cloud copy in one transaction, if it has not moved since base_revision.
create function public.push_snapshot(base_revision integer, payload jsonb)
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

  insert into public.checklist_item (id, "plateId", label, done, position)
  select * from jsonb_to_recordset(payload -> 'checklistItems')
    as x(id uuid, "plateId" uuid, label text, done boolean, position integer);

  update public.cloud_state s set revision = next_revision where s.user_id = auth.uid();
  insert into public.backup_history (revision, payload) values (next_revision, payload);
  delete from public.backup_history h where h.user_id = auth.uid() and h.revision <= next_revision - 5;
  return next_revision;
end $$;

create function public.delete_my_backups()
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.project where user_id = auth.uid();
  delete from public.backup_history where user_id = auth.uid();
  delete from public.cloud_state where user_id = auth.uid();
$$;

revoke all on function public.push_snapshot(integer, jsonb) from public, anon;
revoke all on function public.delete_my_backups() from public, anon;
grant execute on function public.push_snapshot(integer, jsonb) to authenticated;
grant execute on function public.delete_my_backups() to authenticated;
