-- Which design the public pages wear (landing, sign-in, legal, guides, About and
-- the account email pages), chosen for every visitor at once on /admin/design.
-- It starts on the new one; `current` is the design the site had before it.
--
-- One row, holding choices about the site itself and nothing about a person: no
-- export, no agreement trigger, no row cap. Who changed it is in the audit log.

create table public.site_settings (
  -- Always true, so a second row has no key to take.
  id boolean primary key default true constraint site_settings_one_row check (id),
  public_design text not null default 'new' constraint site_settings_public_design check (public_design in ('current', 'new')),
  updated_at timestamptz not null default now()
);
insert into public.site_settings default values;

alter table public.site_settings enable row level security;
revoke all on table public.site_settings from public, anon, authenticated, service_role;
-- Anyone who opens the site can see which design it wears, so signed-out
-- visitors may read it. Only the server writes, through Prisma's owner connection.
grant select (public_design) on public.site_settings to anon, authenticated;

create policy "Everyone reads the site's design" on public.site_settings
  for select to anon, authenticated
  using (true);

comment on table public.site_settings is
  'One row of site-wide choices an admin makes. Everyone may read public_design; only the server writes.';
