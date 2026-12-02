-- Run in the Supabase SQL editor for the Page Review Tracker project.
begin;

-- Each member draws in one fixed, admin-assignable color instead of picking a
-- pen color per stroke, so a member's annotations are always identifiable.
alter table public.members add column if not exists color text not null default 'blue';
alter table public.members drop constraint if exists members_color_check;
alter table public.members add constraint members_color_check
  check (color in ('red','orange','amber','green','teal','blue','indigo','purple','pink','slate'));

create table if not exists public.tracker_page_annotations (
  page_id text primary key,
  image_path text not null,
  revision integer not null check (revision > 0),
  strokes jsonb not null check (jsonb_typeof(strokes) = 'array')
);

-- Existing shared annotations have no recorded author; keep them as a read-only layer.
alter table public.tracker_page_annotations add column if not exists owner text not null default '';
alter table public.tracker_page_annotations alter column owner drop default;
alter table public.tracker_page_annotations drop constraint if exists tracker_page_annotations_pkey;
alter table public.tracker_page_annotations add primary key (page_id, owner);

alter table public.tracker_page_annotations enable row level security;
revoke all on public.tracker_page_annotations from public, anon, authenticated;
grant select on public.tracker_page_annotations to authenticated;

drop policy if exists "Members read page annotations" on public.tracker_page_annotations;
create policy "Members read page annotations" on public.tracker_page_annotations
  for select to authenticated
  using (exists (
    select 1 from public.members m where lower(m.email) = lower(auth.jwt() ->> 'email')
  ));

-- Old clients must not overwrite the migrated, authorless layer.
drop function if exists public.save_tracker_page_annotations(text, text, integer, jsonb);

create or replace function public.save_tracker_annotation_layer(
  p_page_id text, p_image_path text, p_revision integer, p_strokes jsonb
)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_path text;
  current_revision integer;
  layer_owner text := lower(auth.jwt() ->> 'email');
  stroke jsonb;
  point jsonb;
  coordinate jsonb;
begin
  if not exists (
    select 1 from public.members m where lower(m.email) = layer_owner
  ) then
    raise exception 'Only tracker members can save annotations';
  end if;
  if p_strokes is null or jsonb_typeof(p_strokes) <> 'array'
     or octet_length(p_strokes::text) > 1048576 then
    raise exception 'Annotations must be an array smaller than 1 MB';
  end if;
  -- New strokes omit style fields; retain optional legacy fields already
  -- stored so editing an existing layer does not discard its original styling.
  for stroke in select value from jsonb_array_elements(p_strokes) loop
    if jsonb_typeof(stroke) <> 'object'
       or coalesce(jsonb_typeof(stroke->'points'), '') <> 'array' then
      raise exception 'Invalid annotation stroke';
    end if;
    if jsonb_array_length(stroke->'points') = 0 then
      raise exception 'Annotation strokes must contain points';
    end if;
    for point in select value from jsonb_array_elements(stroke->'points') loop
      if jsonb_typeof(point) <> 'array' then
        raise exception 'Invalid annotation point';
      end if;
      if jsonb_array_length(point) <> 2 then
        raise exception 'Invalid annotation point';
      end if;
      for coordinate in select value from jsonb_array_elements(point) loop
        if jsonb_typeof(coordinate) <> 'number' then
          raise exception 'Invalid annotation coordinate';
        end if;
        if (coordinate::text)::numeric < 0 or (coordinate::text)::numeric > 10000
           or trunc((coordinate::text)::numeric) <> (coordinate::text)::numeric then
          raise exception 'Invalid annotation coordinate';
        end if;
      end loop;
    end loop;
  end loop;
  select image_path into current_path from public.pages where id::text = p_page_id for update;
  if not found or current_path is distinct from p_image_path then
    raise exception 'The page image has changed or the page was deleted';
  end if;
  select revision into current_revision from public.tracker_page_annotations
    where page_id = p_page_id and owner = layer_owner for update;
  current_revision := coalesce(current_revision, 0);
  if p_revision is distinct from current_revision then
    raise exception 'Your annotation layer changed elsewhere. Discard your work and reopen the editor';
  end if;
  insert into public.tracker_page_annotations (page_id, owner, image_path, revision, strokes)
  values (p_page_id, layer_owner, p_image_path, current_revision + 1, p_strokes)
  on conflict (page_id, owner) do update
    set image_path = excluded.image_path, revision = excluded.revision, strokes = excluded.strokes;
  return current_revision + 1;
end;
$$;
revoke all on function public.save_tracker_annotation_layer(text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.save_tracker_annotation_layer(text, text, integer, jsonb) to authenticated;

create or replace function public.delete_tracker_annotation_layer(
  p_page_id text, p_image_path text, p_owner text, p_revision integer
)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  actor text := lower(auth.jwt() ->> 'email');
  current_path text;
  next_revision integer;
begin
  if not exists (
    select 1 from public.members m
    where lower(m.email) = actor and (p_owner = actor or m.role = 'admin')
  ) then
    raise exception 'Only the layer owner or a tracker admin can delete annotations';
  end if;
  select image_path into current_path from public.pages where id::text = p_page_id for update;
  if not found or current_path is distinct from p_image_path then
    raise exception 'The page image has changed or the page was deleted';
  end if;
  -- Keep the revision so an editor opened before deletion cannot restore stale strokes.
  update public.tracker_page_annotations set strokes = '[]'::jsonb, revision = revision + 1
  where page_id = p_page_id and owner = p_owner and image_path = p_image_path
    and revision = p_revision and jsonb_array_length(strokes) > 0
  returning revision into next_revision;
  if next_revision is null then
    raise exception 'The annotation layer changed or was already deleted. Reopen the layer manager';
  end if;
  return next_revision;
end;
$$;
revoke all on function public.delete_tracker_annotation_layer(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.delete_tracker_annotation_layer(text, text, text, integer) to authenticated;

create or replace function public.tracker_delete_page_annotations()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  delete from public.tracker_page_annotations where page_id = old.id::text;
  return old;
end;
$$;
revoke all on function public.tracker_delete_page_annotations() from public, anon, authenticated;
drop trigger if exists tracker_delete_page_annotations on public.pages;
create trigger tracker_delete_page_annotations
  after delete on public.pages
  for each row execute function public.tracker_delete_page_annotations();

commit;
