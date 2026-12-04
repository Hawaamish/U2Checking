-- Run in the Supabase SQL editor for the Page Review Tracker project.
begin;

alter table public.items add column if not exists created_by text;

create or replace function public.set_tracker_item_creator()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := lower(auth.jwt() ->> 'email');
  else
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

drop trigger if exists set_tracker_item_creator on public.items;
create trigger set_tracker_item_creator
  before insert or update of created_by on public.items
  for each row execute function public.set_tracker_item_creator();

create or replace function public.authorize_tracker_item_edit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  actor text := lower(auth.jwt() ->> 'email');
  actor_is_admin boolean;
begin
  if auth.jwt() ->> 'role' = 'service_role' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;

  if actor is null or not exists (
    select 1 from public.members m where lower(m.email) = actor
  ) then
    raise exception 'Only tracker members can edit checklist points';
  end if;

  select exists (
    select 1 from public.members m where lower(m.email) = actor and m.role = 'admin'
  ) into actor_is_admin;

  if tg_op = 'DELETE' then
    if actor_is_admin or (old.created_by is not null and lower(old.created_by) = actor) then
      return old;
    end if;
    raise exception 'Only the point creator or a tracker admin can remove this point';
  end if;

  if new.text is distinct from old.text or new.created_by is distinct from old.created_by then
    if actor_is_admin or (old.created_by is not null and lower(old.created_by) = actor) then
      return new;
    end if;
    raise exception 'Only the point creator or a tracker admin can edit point text';
  end if;

  if new.done is distinct from old.done or new.done_by is distinct from old.done_by or new.done_at is distinct from old.done_at then
    if new.done and (lower(coalesce(new.done_by, '')) <> actor or new.done_at is null) then
      raise exception 'Checked points must record the checking member';
    end if;
    if not new.done and (new.done_by is not null or new.done_at is not null) then
      raise exception 'Unchecked points cannot retain check metadata';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists authorize_tracker_item_edit on public.items;
create trigger authorize_tracker_item_edit
  before update of text, done, done_by, done_at, created_by or delete on public.items
  for each row execute function public.authorize_tracker_item_edit();

commit;
