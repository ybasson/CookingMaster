-- CookingMaster: initial schema
-- Recipes, collections, shopping lists, sharing (memberships + invite links),
-- eBag account links and remembered product choices, AI import jobs.
-- Access control is row-level security. A user sees a list, collection or
-- recipe if they own it or have a membership on it (or on the recipe's collection).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiles

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  language text not null default 'bg' check (language in ('bg', 'en')),
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Recipes

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection_id uuid references public.collections (id) on delete set null,
  title text not null,
  description text,
  servings int not null default 4 check (servings > 0),
  total_minutes int,
  oven_temp_c int,
  oven_mode text check (oven_mode in ('fan', 'conventional', 'grill', 'top_bottom', 'bottom')),
  oven_minutes int,
  source_url text,
  source_type text not null default 'manual'
    check (source_type in ('manual', 'photo', 'web', 'instagram', 'tiktok', 'text')),
  -- [{ raw, quantity, unit, name, normalized_name, section }]
  ingredients jsonb not null default '[]'::jsonb,
  -- [{ text, timer_minutes }]
  steps jsonb not null default '[]'::jsonb,
  notes text,
  tags text[] not null default '{}',
  cover_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_owner_idx on public.recipes (owner_id);
create index recipes_collection_idx on public.recipes (collection_id);

create table public.recipe_photos (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  storage_path text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index recipe_photos_recipe_idx on public.recipe_photos (recipe_id);

-- ---------------------------------------------------------------------------
-- Shopping lists

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  name text not null,
  normalized_name text not null,
  quantity numeric,
  unit text,
  aisle text not null default 'other',
  checked boolean not null default false,
  note text,
  added_by uuid default auth.uid() references auth.users (id) on delete set null,
  from_recipe_id uuid references public.recipes (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index list_items_list_idx on public.list_items (list_id);

-- ---------------------------------------------------------------------------
-- Sharing

create table public.memberships (
  resource_type text not null check (resource_type in ('list', 'collection', 'recipe')),
  resource_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (resource_type, resource_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.invites (
  token text primary key default encode(gen_random_bytes(16), 'hex'),
  resource_type text not null check (resource_type in ('list', 'collection', 'recipe')),
  resource_id uuid not null,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Shops (eBag). Tokens and OAuth state are only touched by Edge Functions
-- using the service role; RLS is on with no policies for users.

create table public.shop_links (
  user_id uuid not null references auth.users (id) on delete cascade,
  shop text not null check (shop in ('ebag')),
  access_token_enc text not null,
  refresh_token_enc text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, shop)
);

create table public.oauth_clients (
  shop text primary key,
  client_id text not null,
  client_secret text,
  redirect_uri text not null,
  created_at timestamptz not null default now()
);

create table public.oauth_states (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  shop text not null,
  code_verifier text not null,
  return_url text not null,
  created_at timestamptz not null default now()
);

create table public.product_choices (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shop text not null,
  normalized_name text not null,
  product_id text not null,
  product_name text not null,
  quantity numeric not null default 1,
  image_url text,
  price numeric,
  updated_at timestamptz not null default now(),
  primary key (user_id, shop, normalized_name)
);

-- ---------------------------------------------------------------------------
-- AI import jobs

create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('photo', 'web', 'instagram', 'tiktok', 'text')),
  input jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed')),
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index import_jobs_user_idx on public.import_jobs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at

create function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger recipes_touch before update on public.recipes for each row execute function public.touch_updated_at();
create trigger lists_touch before update on public.lists for each row execute function public.touch_updated_at();
create trigger list_items_touch before update on public.list_items for each row execute function public.touch_updated_at();
create trigger import_jobs_touch before update on public.import_jobs for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Access helpers. SECURITY DEFINER so policies can call them without
-- recursing through each other's RLS.

create function public.is_member(p_type text, p_id uuid, p_edit boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m
    where m.resource_type = p_type and m.resource_id = p_id and m.user_id = auth.uid()
      and (not p_edit or m.role = 'editor')
  );
$$;

create function public.can_access_list(p_list uuid, p_edit boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from lists l where l.id = p_list and l.owner_id = auth.uid())
      or public.is_member('list', p_list, p_edit);
$$;

create function public.can_access_collection(p_collection uuid, p_edit boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from collections c where c.id = p_collection and c.owner_id = auth.uid())
      or public.is_member('collection', p_collection, p_edit);
$$;

create function public.can_access_recipe(p_recipe uuid, p_edit boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from recipes r
    where r.id = p_recipe
      and (
        r.owner_id = auth.uid()
        or public.is_member('recipe', r.id, p_edit)
        or (r.collection_id is not null and public.can_access_collection(r.collection_id, p_edit))
      )
  );
$$;

create function public.owns_resource(p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_type
    when 'list' then exists (select 1 from lists where id = p_id and owner_id = auth.uid())
    when 'collection' then exists (select 1 from collections where id = p_id and owner_id = auth.uid())
    when 'recipe' then exists (select 1 from recipes where id = p_id and owner_id = auth.uid())
    else false
  end;
$$;

-- ---------------------------------------------------------------------------
-- RLS

alter table public.profiles enable row level security;
alter table public.collections enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_photos enable row level security;
alter table public.lists enable row level security;
alter table public.list_items enable row level security;
alter table public.memberships enable row level security;
alter table public.invites enable row level security;
alter table public.shop_links enable row level security;
alter table public.oauth_clients enable row level security;
alter table public.oauth_states enable row level security;
alter table public.product_choices enable row level security;
alter table public.import_jobs enable row level security;

-- Profiles: anyone signed in can see names/avatars (needed to show list members).
create policy "profiles readable" on public.profiles for select to authenticated using (true);
create policy "profiles own update" on public.profiles for update to authenticated using (id = auth.uid());

-- Collections
create policy "collections read" on public.collections for select to authenticated
  using (owner_id = auth.uid() or public.is_member('collection', id));
create policy "collections insert" on public.collections for insert to authenticated
  with check (owner_id = auth.uid());
create policy "collections update" on public.collections for update to authenticated
  using (owner_id = auth.uid());
create policy "collections delete" on public.collections for delete to authenticated
  using (owner_id = auth.uid());

-- Recipes
-- The owner check is inline (not only in the helper) so INSERT … RETURNING
-- works: the helper's snapshot can't see a row inserted by the same statement.
create policy "recipes read" on public.recipes for select to authenticated
  using (owner_id = auth.uid() or public.can_access_recipe(id));
create policy "recipes insert" on public.recipes for insert to authenticated
  with check (owner_id = auth.uid()
    and (collection_id is null or public.can_access_collection(collection_id, true)));
create policy "recipes update" on public.recipes for update to authenticated
  using (public.can_access_recipe(id, true))
  with check (collection_id is null or public.can_access_collection(collection_id, true) or owner_id = auth.uid());
create policy "recipes delete" on public.recipes for delete to authenticated
  using (owner_id = auth.uid());

create policy "recipe photos read" on public.recipe_photos for select to authenticated
  using (public.can_access_recipe(recipe_id));
create policy "recipe photos write" on public.recipe_photos for all to authenticated
  using (public.can_access_recipe(recipe_id, true))
  with check (public.can_access_recipe(recipe_id, true));

-- Lists
create policy "lists read" on public.lists for select to authenticated
  using (owner_id = auth.uid() or public.can_access_list(id));
create policy "lists insert" on public.lists for insert to authenticated
  with check (owner_id = auth.uid());
create policy "lists update" on public.lists for update to authenticated
  using (public.can_access_list(id, true));
create policy "lists delete" on public.lists for delete to authenticated
  using (owner_id = auth.uid());

create policy "list items read" on public.list_items for select to authenticated
  using (public.can_access_list(list_id));
create policy "list items write" on public.list_items for all to authenticated
  using (public.can_access_list(list_id, true))
  with check (public.can_access_list(list_id, true));

-- Memberships: members of a resource can see each other; owners manage them;
-- anyone can leave. Joining happens only through accept_invite().
create policy "memberships read" on public.memberships for select to authenticated
  using (
    user_id = auth.uid()
    or public.owns_resource(resource_type, resource_id)
    or public.is_member(resource_type, resource_id)
  );
create policy "memberships owner update" on public.memberships for update to authenticated
  using (public.owns_resource(resource_type, resource_id));
create policy "memberships delete" on public.memberships for delete to authenticated
  using (user_id = auth.uid() or public.owns_resource(resource_type, resource_id));

-- Invites: owners create and see them. Redeeming goes through accept_invite().
create policy "invites owner read" on public.invites for select to authenticated
  using (created_by = auth.uid());
create policy "invites owner insert" on public.invites for insert to authenticated
  with check (created_by = auth.uid() and public.owns_resource(resource_type, resource_id));
create policy "invites owner delete" on public.invites for delete to authenticated
  using (created_by = auth.uid());

create policy "product choices own" on public.product_choices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "import jobs own read" on public.import_jobs for select to authenticated
  using (user_id = auth.uid());
create policy "import jobs own insert" on public.import_jobs for insert to authenticated
  with check (user_id = auth.uid());
create policy "import jobs own delete" on public.import_jobs for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- RPCs

-- Preview an invite before joining (name of the thing and who shared it).
create function public.invite_preview(p_token text)
returns table (resource_type text, resource_id uuid, name text, invited_by text, role text, expired boolean)
language sql stable security definer set search_path = public as $$
  select i.resource_type, i.resource_id,
    case i.resource_type
      when 'list' then (select l.name from lists l where l.id = i.resource_id)
      when 'collection' then (select c.name from collections c where c.id = i.resource_id)
      when 'recipe' then (select r.title from recipes r where r.id = i.resource_id)
    end,
    (select p.display_name from profiles p where p.id = i.created_by),
    i.role,
    i.expires_at < now()
  from invites i where i.token = p_token;
$$;

create function public.accept_invite(p_token text)
returns table (resource_type text, resource_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  inv invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select * into inv from invites where token = p_token;
  if not found then
    raise exception 'invite not found';
  end if;
  if inv.expires_at < now() then
    raise exception 'invite expired';
  end if;
  if not public.owns_resource(inv.resource_type, inv.resource_id) then
    insert into memberships (resource_type, resource_id, user_id, role)
    values (inv.resource_type, inv.resource_id, auth.uid(), inv.role)
    on conflict on constraint memberships_pkey do update
      set role = case when memberships.role = 'editor' then 'editor' else excluded.role end;
  end if;
  return query select inv.resource_type, inv.resource_id;
end $$;

-- Members of a resource with their profile, for avatars and the sharing sheet.
create function public.resource_members(p_type text, p_id uuid)
returns table (user_id uuid, display_name text, avatar_url text, role text, is_owner boolean)
language sql stable security definer set search_path = public as $$
  with owner as (
    select case p_type
      when 'list' then (select owner_id from lists where id = p_id)
      when 'collection' then (select owner_id from collections where id = p_id)
      when 'recipe' then (select owner_id from recipes where id = p_id)
    end as id
  )
  select p.id, p.display_name, p.avatar_url, 'owner', true
  from owner o join profiles p on p.id = o.id
  where public.owns_resource(p_type, p_id) or public.is_member(p_type, p_id)
  union all
  select p.id, p.display_name, p.avatar_url, m.role, false
  from memberships m join profiles p on p.id = m.user_id
  where m.resource_type = p_type and m.resource_id = p_id
    and (public.owns_resource(p_type, p_id) or public.is_member(p_type, p_id));
$$;

-- Which shops the user has linked (without exposing tokens).
create function public.linked_shops()
returns table (shop text, linked_at timestamptz)
language sql stable security definer set search_path = public as $$
  select shop, created_at from shop_links where user_id = auth.uid();
$$;

create function public.unlink_shop(p_shop text)
returns void language sql security definer set search_path = public as $$
  delete from shop_links where user_id = auth.uid() and shop = p_shop;
$$;

-- App Store rule: users must be able to delete their account in the app.
create function public.delete_account()
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from storage.objects where bucket_id = 'recipe-photos' and owner = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.delete_account() from anon;
revoke execute on function public.accept_invite(text) from anon;

-- ---------------------------------------------------------------------------
-- Realtime for live shared lists and recipes

alter publication supabase_realtime add table public.lists, public.list_items, public.recipes, public.import_jobs;
alter table public.list_items replica identity full;

-- ---------------------------------------------------------------------------
-- Storage: recipe photos at recipe-photos/<recipe_id>/<file>

insert into storage.buckets (id, name, public) values ('recipe-photos', 'recipe-photos', false)
on conflict (id) do nothing;

-- Import uploads at recipe-photos/imports/<user_id>/<file>
create policy "recipe photos read" on storage.objects for select to authenticated
  using (
    bucket_id = 'recipe-photos' and (
      ((storage.foldername(name))[1] = 'imports' and (storage.foldername(name))[2] = auth.uid()::text)
      or ((storage.foldername(name))[1] <> 'imports'
          and public.can_access_recipe(((storage.foldername(name))[1])::uuid))
    )
  );
create policy "recipe photos insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'recipe-photos' and (
      ((storage.foldername(name))[1] = 'imports' and (storage.foldername(name))[2] = auth.uid()::text)
      or ((storage.foldername(name))[1] <> 'imports'
          and public.can_access_recipe(((storage.foldername(name))[1])::uuid, true))
    )
  );
create policy "recipe photos delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'recipe-photos' and (
      owner = auth.uid()
      or ((storage.foldername(name))[1] <> 'imports'
          and public.can_access_recipe(((storage.foldername(name))[1])::uuid, true))
    )
  );
