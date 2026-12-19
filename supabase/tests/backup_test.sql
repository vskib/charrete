begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@example.test');

create temp table sample (payload jsonb);
insert into sample values ('{
  "projects": [{"id":"11111111-1111-4111-8111-111111111111","name":"Studio","subject":"","locationLabel":null,"createdAt":1}],
  "submissions": [{"id":"22222222-2222-4222-8222-222222222222","projectId":"11111111-1111-4111-8111-111111111111","title":"Midterm","dueAt":5,"printLeadHours":2,"completedAt":null}],
  "plates": [], "checklistItems": [],
  "siteEntries": [{"id":"33333333-3333-4333-8333-333333333333","projectId":"11111111-1111-4111-8111-111111111111","type":"TEXT","tags":["noise"],"note":"loud","createdAt":1}]
}');
grant select on sample to authenticated, anon;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

select is((select public.push_snapshot(0, payload) from sample), 1, 'first backup is revision 1');
select is((select count(*)::int from public.submission), 1, 'rows are stored');
select is((select count(*)::int from public.site_entry), 1, 'site notes are stored');
select throws_ok($$ select public.push_snapshot(0, payload) from sample $$, 'stale_revision', 'a stale device is refused');
select throws_ok(
  $$ select public.push_snapshot(1, jsonb_set(payload, '{submissions,0,projectId}', '"99999999-9999-4999-8999-999999999999"')) from sample $$,
  '23503', null, 'a broken backup is refused');
select is((select count(*)::int from public.submission), 1, 'and leaves the old copy in place');

set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';
select is((select count(*)::int from public.project), 0, 'another user sees no projects');
select is((select count(*)::int from public.backup_history), 0, 'another user sees no history');
select is((select count(*)::int from public.site_entry), 0, 'another user sees no site notes');
select throws_ok(
  $$ insert into public.project (user_id, id, name, subject, "createdAt") values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', gen_random_uuid(), 'x', '', 0) $$,
  '42501', null, 'another user cannot write as someone else');

set local role anon;
select throws_ok($$ select * from public.project $$, '42501', null, 'signed-out callers get nothing');

select * from finish();
rollback;
