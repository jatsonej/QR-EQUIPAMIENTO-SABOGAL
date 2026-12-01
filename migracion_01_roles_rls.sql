-- =====================================================
-- MIGRACIÓN 01 · Roles, columnas y RLS  (NO borra tablas ni datos)
-- Ejecutar UNA vez en Supabase > SQL Editor.
-- ANTES: revisa tus columnas reales con:
--   select table_name, column_name from information_schema.columns
--   where table_schema='public' and table_name in ('equipos','mantenimientos','importaciones') order by 1,ordinal_position;
-- Si ya tienes una columna equivalente con otro nombre (p.ej. "tipo_mant"),
-- cámbiala en el objeto ENT de app.js en vez de duplicarla aquí.
-- =====================================================

-- 1) Columnas que usa la app (solo se crean si faltan)
alter table public.equipos add column if not exists tipo text;
alter table public.equipos add column if not exists ubicacion text;
alter table public.equipos add column if not exists observaciones text;

alter table public.mantenimientos add column if not exists tipo_mantenimiento text;
alter table public.mantenimientos add column if not exists estado_otm text;
alter table public.mantenimientos add column if not exists fecha_inicio date;
alter table public.mantenimientos add column if not exists fecha_fin date;
alter table public.mantenimientos add column if not exists actividades text;
alter table public.mantenimientos add column if not exists ejecutor text;
alter table public.mantenimientos add column if not exists costo numeric(12,2);
alter table public.mantenimientos add column if not exists observaciones text;

alter table public.importaciones add column if not exists fecha timestamptz default now();
alter table public.importaciones add column if not exists tipo text;
alter table public.importaciones add column if not exists archivo text;
alter table public.importaciones add column if not exists usuario text;
alter table public.importaciones add column if not exists total int;
alter table public.importaciones add column if not exists correctos int;
alter table public.importaciones add column if not exists observados int;
alter table public.importaciones add column if not exists rechazados int;

-- 2) Claves únicas (si hay duplicados, se omiten y te avisa; corrígelos y repite)
do $$ begin
  create unique index if not exists ux_equipos_codigo on public.equipos(codigo_patrimonial);
exception when others then raise notice 'No se creó índice único en equipos: %', sqlerrm; end $$;
do $$ begin
  create unique index if not exists ux_mant_otm on public.mantenimientos(numero_otm);
exception when others then raise notice 'No se creó índice único en mantenimientos: %', sqlerrm; end $$;

-- 3) Perfiles de usuario (rol admin / consulta)
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  rol text not null default 'consulta' check (rol in ('admin','consulta')),
  creado timestamptz default now()
);

-- Los usuarios que ya existen entran como "consulta"
insert into public.perfiles (id, email)
select id, email from auth.users on conflict (id) do nothing;

-- Los nuevos usuarios reciben "consulta" automáticamente
create or replace function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
drop trigger if exists trg_crear_perfil on auth.users;
create trigger trg_crear_perfil after insert on auth.users
  for each row execute function public.crear_perfil();

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and rol = 'admin');
$$;

-- 4) RLS: se reemplazan SOLO las políticas de estas tablas (los datos no se tocan)
do $$ declare p record; begin
  for p in select policyname, tablename from pg_policies
           where schemaname='public' and tablename in ('equipos','mantenimientos','importaciones','perfiles')
  loop execute format('drop policy %I on public.%I', p.policyname, p.tablename); end loop;
end $$;

alter table public.equipos enable row level security;
alter table public.mantenimientos enable row level security;
alter table public.importaciones enable row level security;
alter table public.perfiles enable row level security;

-- Lectura: cualquier usuario con sesión. Escritura: solo administradores.
create policy equipos_sel on public.equipos for select to authenticated using (true);
create policy equipos_ins on public.equipos for insert to authenticated with check (public.es_admin());
create policy equipos_upd on public.equipos for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy equipos_del on public.equipos for delete to authenticated using (public.es_admin());

create policy mant_sel on public.mantenimientos for select to authenticated using (true);
create policy mant_ins on public.mantenimientos for insert to authenticated with check (public.es_admin());
create policy mant_upd on public.mantenimientos for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy mant_del on public.mantenimientos for delete to authenticated using (public.es_admin());

create policy imp_sel on public.importaciones for select to authenticated using (public.es_admin());
create policy imp_ins on public.importaciones for insert to authenticated with check (public.es_admin());

create policy perf_sel on public.perfiles for select to authenticated using (id = auth.uid() or public.es_admin());

-- 5) El rol anónimo no debe tener acceso
revoke all on public.equipos, public.mantenimientos, public.importaciones, public.perfiles from anon;

-- 6) Hazte administrador (cambia el correo por el tuyo y ejecuta)
-- update public.perfiles set rol = 'admin' where email = 'TU_CORREO@essalud.gob.pe';
