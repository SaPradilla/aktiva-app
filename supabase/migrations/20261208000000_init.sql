create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  policy_accepted_at timestamptz,
  created_at timestamptz default now()
);

create table public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  version int not null default 1,
  updated_at timestamptz default now()
);

create function public.create_user_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  accepted_at timestamptz := (new.raw_user_meta_data ->> 'policy_accepted_at')::timestamptz;
begin
  if accepted_at is null or not isfinite(accepted_at) then
    raise exception 'Data policy acceptance is required';
  end if;

  insert into public.profiles (id, name, policy_accepted_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    accepted_at
  );
  return new;
end;
$$;

create trigger create_user_profile
after insert on auth.users
for each row execute function public.create_user_profile();

alter table public.profiles enable row level security;
alter table public.user_data enable row level security;

grant select, insert, update, delete on public.profiles, public.user_data to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy profiles_insert on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy profiles_update on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy profiles_delete on public.profiles for delete to authenticated
  using ((select auth.uid()) = id);

create policy user_data_select on public.user_data for select to authenticated
  using ((select auth.uid()) = user_id);
create policy user_data_insert on public.user_data for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy user_data_update on public.user_data for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy user_data_delete on public.user_data for delete to authenticated
  using ((select auth.uid()) = user_id);

create function public.save_user_data(p_data jsonb, p_expected_version int) returns int
language plpgsql security invoker set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  saved_version int;
begin
  if caller is null then
    raise insufficient_privilege;
  end if;

  if p_expected_version = 0 then
    insert into public.user_data (user_id, data)
    values (caller, p_data)
    on conflict (user_id) do nothing
    returning version into saved_version;
  else
    update public.user_data
    set data = p_data, version = version + 1, updated_at = now()
    where user_id = caller and version = p_expected_version
    returning version into saved_version;
  end if;

  if saved_version is null then
    raise exception 'User data version conflict' using errcode = '40001';
  end if;
  return saved_version;
end;
$$;

revoke execute on function public.save_user_data(jsonb, int) from public, anon, service_role;
grant execute on function public.save_user_data(jsonb, int) to authenticated;
