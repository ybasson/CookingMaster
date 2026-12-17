-- Personal access tokens for AI assistants and bots (the MCP server).
-- Only a SHA-256 hash is stored; the token itself is shown to the user once.

create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  token_hash text not null unique,
  token_hint text not null,
  read_only boolean not null default false,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index api_tokens_user_idx on public.api_tokens (user_id);

alter table public.api_tokens enable row level security;

-- Users can see and revoke their own tokens. Creating one goes through the
-- RPC below, so the plaintext never comes from the client.
create policy api_tokens_select on public.api_tokens for select
  using (user_id = auth.uid());
create policy api_tokens_delete on public.api_tokens for delete
  using (user_id = auth.uid());

create function public.create_api_token(p_name text, p_read_only boolean default false)
returns table (id uuid, token text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_token text;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if (select count(*) from api_tokens t where t.user_id = auth.uid()) >= 20 then
    raise exception 'too many tokens';
  end if;
  v_token := 'cm_' || encode(gen_random_bytes(24), 'hex');
  insert into api_tokens (user_id, name, token_hash, token_hint, read_only)
  values (auth.uid(), trim(p_name), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), right(v_token, 4), p_read_only)
  returning api_tokens.id into v_id;
  return query select v_id, v_token;
end $$;

revoke execute on function public.create_api_token(text, boolean) from anon, public;
grant execute on function public.create_api_token(text, boolean) to authenticated;
