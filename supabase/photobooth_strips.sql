-- Run in Supabase SQL editor. Create a public storage bucket named `photobooth-strips` (public read)
-- with policies allowing anonymous INSERT for new PNG uploads.

create table if not exists public.photobooth_strips (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  template_id text,
  template_name text,
  layout text,
  shot_count smallint,
  caption text,
  film_filter text,
  date_stamp text,
  created_at timestamptz not null default now()
);

alter table public.photobooth_strips enable row level security;

create policy "Anyone can read strips"
  on public.photobooth_strips for select
  using (true);

create policy "Anyone can insert strips"
  on public.photobooth_strips for insert
  with check (true);