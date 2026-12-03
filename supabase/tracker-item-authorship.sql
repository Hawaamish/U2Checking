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

commit;
