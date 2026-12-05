-- Força: tipus de sessió, lloc, material i vídeo propi.
-- Enganxa tot aquest fitxer a l'editor SQL de Supabase i prem Run.
-- No toca les files que ja hi ha. Els exercicis antics segueixen sent de l'entrenador (shared = false).

alter table public.exercises add column if not exists shared boolean not null default false;

drop policy if exists exercises_select on public.exercises;
create policy exercises_select on public.exercises
  for select to authenticated
  using (trainer_id = public.current_trainer_id() or shared = true);

drop policy if exists exercises_write on public.exercises;
create policy exercises_write on public.exercises
  for all to authenticated
  using (
    public.is_trainer()
    and trainer_id = auth.uid()
    and (shared = false or public.is_admin())
  )
  with check (
    public.is_trainer()
    and trainer_id = auth.uid()
    and (shared = false or public.is_admin())
  );

create table if not exists public.session_types (
  id text primary key,
  trainer_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  payload jsonb not null
);

create table if not exists public.exercise_video_overrides (
  id text primary key,
  trainer_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  payload jsonb not null
);

create table if not exists public.client_equipment (
  id text primary key,
  trainer_id uuid not null references public.profiles (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  payload jsonb not null
);

create index if not exists session_types_trainer_idx on public.session_types (trainer_id);
create index if not exists exercise_video_overrides_trainer_idx on public.exercise_video_overrides (trainer_id);
create index if not exists client_equipment_client_idx on public.client_equipment (client_id);

alter table public.session_types enable row level security;
alter table public.exercise_video_overrides enable row level security;
alter table public.client_equipment enable row level security;

drop policy if exists session_types_select on public.session_types;
create policy session_types_select on public.session_types
  for select to authenticated
  using (trainer_id = public.current_trainer_id());

drop policy if exists session_types_write on public.session_types;
create policy session_types_write on public.session_types
  for all to authenticated
  using (public.is_trainer() and trainer_id = auth.uid())
  with check (public.is_trainer() and trainer_id = auth.uid());

drop policy if exists exercise_video_overrides_select on public.exercise_video_overrides;
create policy exercise_video_overrides_select on public.exercise_video_overrides
  for select to authenticated
  using (trainer_id = public.current_trainer_id());

drop policy if exists exercise_video_overrides_write on public.exercise_video_overrides;
create policy exercise_video_overrides_write on public.exercise_video_overrides
  for all to authenticated
  using (public.is_trainer() and trainer_id = auth.uid())
  with check (public.is_trainer() and trainer_id = auth.uid());

drop policy if exists client_equipment_select on public.client_equipment;
create policy client_equipment_select on public.client_equipment
  for select to authenticated
  using (trainer_id = auth.uid() or client_id = auth.uid() or public.is_admin());

drop policy if exists client_equipment_write on public.client_equipment;
create policy client_equipment_write on public.client_equipment
  for all to authenticated
  using (
    public.is_admin()
    or (public.is_trainer() and trainer_id = auth.uid())
    or (client_id = auth.uid() and trainer_id = public.current_trainer_id())
  )
  with check (
    public.is_admin()
    or (public.is_trainer() and trainer_id = auth.uid())
    or (client_id = auth.uid() and trainer_id = public.current_trainer_id())
  );

drop trigger if exists session_types_touch on public.session_types;
create trigger session_types_touch before insert or update on public.session_types
  for each row execute procedure public.touch_row();

drop trigger if exists exercise_video_overrides_touch on public.exercise_video_overrides;
create trigger exercise_video_overrides_touch before insert or update on public.exercise_video_overrides
  for each row execute procedure public.touch_row();

drop trigger if exists client_equipment_touch on public.client_equipment;
create trigger client_equipment_touch before insert or update on public.client_equipment
  for each row execute procedure public.touch_row();

revoke all on public.session_types from anon;
revoke all on public.exercise_video_overrides from anon;
revoke all on public.client_equipment from anon;

grant select, insert, update, delete on public.session_types to authenticated;
grant select, insert, update, delete on public.exercise_video_overrides to authenticated;
grant select, insert, update, delete on public.client_equipment to authenticated;
