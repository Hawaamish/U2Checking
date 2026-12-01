-- Run in the Supabase SQL editor for the Page Review Tracker project.
begin;

create or replace function public.reorder_tracker_items(
  p_page_id text, p_expected text[], p_ordered text[]
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_order text[];
  updated_count integer;
begin
  if not exists (
    select 1 from public.members m where lower(m.email) = lower(auth.jwt() ->> 'email')
  ) then
    raise exception 'Only tracker members can reorder points';
  end if;

  perform 1 from public.pages where id::text = p_page_id for update;
  if not found then
    raise exception 'The page no longer exists';
  end if;
  perform 1 from public.items where page_id::text = p_page_id order by id for update;
  select coalesce(array_agg(id::text order by sort_order nulls last, id), array[]::text[])
    into current_order from public.items where page_id::text = p_page_id;
  if p_expected is null or p_ordered is null or current_order is distinct from p_expected then
    raise exception 'The checklist changed. Please try reordering again';
  end if;
  if cardinality(p_ordered) <> cardinality(current_order)
     or (select count(distinct value) from unnest(p_ordered) as value) <> cardinality(current_order)
     or exists (select 1 from unnest(p_ordered) as value where value is null or not (value = any(current_order))) then
    raise exception 'Invalid checklist order';
  end if;
  update public.items i set sort_order = ordered.position
    from unnest(p_ordered) with ordinality as ordered(id, position)
    where i.page_id::text = p_page_id and i.id::text = ordered.id;
  get diagnostics updated_count = row_count;
  if updated_count <> cardinality(current_order) then
    raise exception 'The checklist changed. Please try reordering again';
  end if;
  return true;
end;
$$;
revoke all on function public.reorder_tracker_items(text, text[], text[]) from public, anon, authenticated;
grant execute on function public.reorder_tracker_items(text, text[], text[]) to authenticated;

commit;
