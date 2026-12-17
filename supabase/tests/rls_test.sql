\set ON_ERROR_STOP 1
grant all on all tables in schema public to authenticated;
grant all on storage.objects to authenticated;
grant execute on all functions in schema public to authenticated;
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','a@x.bg','{"full_name":"Ana"}'),
 ('00000000-0000-0000-0000-00000000000b','b@x.bg','{}'),
 ('00000000-0000-0000-0000-00000000000c','c@x.bg','{}');
select count(*) = 3 as profiles_created from profiles;

create function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('role','authenticated',false); end $$;
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAILED: %', label; end if; raise notice 'ok: %', label; end $$;

-- A creates a list, item, recipe
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
-- insert … returning (what the app's .insert().select() does) must see the new row
do $$ declare v uuid; begin
  insert into lists (name) values ('Tmp') returning id into v;
  insert into recipes (title) values ('Tmp') returning id into v;
  raise notice 'ok: new list and recipe are returned to their owner';
end $$;
delete from lists where name = 'Tmp'; delete from recipes where title = 'Tmp';
insert into lists (id, name) values ('10000000-0000-0000-0000-000000000001','Weekly shop');
insert into list_items (list_id, name, normalized_name) values ('10000000-0000-0000-0000-000000000001','Milk','milk');
insert into recipes (id, title) values ('20000000-0000-0000-0000-000000000001','Banitsa');
insert into invites (token, resource_type, resource_id, role) values ('tok-list','list','10000000-0000-0000-0000-000000000001','editor');
insert into invites (token, resource_type, resource_id, role) values ('tok-recipe','recipe','20000000-0000-0000-0000-000000000001','viewer');

-- B sees nothing yet, cannot invite to A's list, cannot insert items
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from lists) = 0, 'B cannot see A list');
select pg_temp.check((select count(*) from recipes) = 0, 'B cannot see A recipe');
do $$ begin
  insert into invites (resource_type, resource_id) values ('list','10000000-0000-0000-0000-000000000001');
  raise exception 'FAILED: B created invite';
exception when insufficient_privilege then raise notice 'ok: B cannot create invite for A list'; end $$;
do $$ begin
  insert into list_items (list_id, name, normalized_name) values ('10000000-0000-0000-0000-000000000001','x','x');
  raise exception 'FAILED: B inserted item';
exception when insufficient_privilege then raise notice 'ok: B cannot add items'; end $$;
select pg_temp.check((select name from invite_preview('tok-list')) = 'Weekly shop', 'invite preview shows name');
select pg_temp.check((select invited_by from invite_preview('tok-list')) = 'Ana', 'invite preview shows inviter');

-- B joins via invite
select * from accept_invite('tok-list');
select * from accept_invite('tok-recipe');
select pg_temp.check((select count(*) from lists) = 1, 'B sees list after joining');
select pg_temp.check((select count(*) from list_items) = 1, 'B sees items');
insert into list_items (list_id, name, normalized_name) values ('10000000-0000-0000-0000-000000000001','Eggs','egg');
update list_items set checked = true where name = 'Milk';
select pg_temp.check((select count(*) from list_items where checked) = 1, 'B (editor) can check items');
select pg_temp.check((select count(*) from resource_members('list','10000000-0000-0000-0000-000000000001')) = 2, 'members listed');
select pg_temp.check((select count(*) from recipes) = 1, 'B sees shared recipe');
update recipes set title = 'hacked' where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check((select title from recipes) = 'Banitsa', 'B (viewer) cannot edit recipe');
delete from lists;
select pg_temp.check((select count(*) from lists) = 1, 'B cannot delete A list');

-- C sees nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from lists) = 0, 'C cannot see list');
select pg_temp.check((select count(*) from list_items) = 0, 'C cannot see items');
select pg_temp.check((select count(*) from memberships) = 0, 'C cannot see memberships');
select pg_temp.check((select count(*) from resource_members('list','10000000-0000-0000-0000-000000000001')) = 0, 'C cannot list members');
select pg_temp.check((select count(*) from shop_links) = 0 and (select count(*) from oauth_clients) = 0, 'no token tables visible');

-- Storage: B can read photo of shared recipe, C cannot; imports folder is private
reset role;
insert into storage.objects (bucket_id, name, owner) values
  ('recipe-photos','20000000-0000-0000-0000-000000000001/a.jpg','00000000-0000-0000-0000-00000000000a'),
  ('recipe-photos','imports/00000000-0000-0000-0000-00000000000a/x.jpg','00000000-0000-0000-0000-00000000000a');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from storage.objects) = 1, 'B sees shared recipe photo only');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from storage.objects) = 0, 'C sees no photos');

-- B leaves the list
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
delete from memberships where resource_type = 'list' and user_id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select count(*) from lists) = 0, 'B can leave');

-- API tokens: created via RPC, hashed, private to their owner
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table tok as select * from create_api_token('Claude');
reset role;
select pg_temp.check((select token from tok) ~ '^cm_[0-9a-f]{48}$', 'token has cm_ prefix');
select pg_temp.check((select count(*) from api_tokens where token_hash = encode(sha256(convert_to((select token from tok), 'UTF8')), 'hex')) = 1, 'only the hash is stored');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from api_tokens) = 0, 'B cannot see A tokens');
delete from api_tokens;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from api_tokens) = 1, 'B cannot revoke A tokens');
do $$ begin
  insert into api_tokens (name, token_hash, token_hint) values ('x', 'y', 'z');
  raise exception 'FAILED: direct token insert';
exception when insufficient_privilege then raise notice 'ok: tokens only via RPC'; end $$;
delete from api_tokens;
select pg_temp.check((select count(*) from api_tokens) = 0, 'A can revoke own token');

-- A deletes account; everything cascades
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select delete_account();
reset role;
select pg_temp.check((select count(*) from lists) = 0 and (select count(*) from recipes) = 0 and (select count(*) from auth.users) = 2, 'account deletion cascades');
