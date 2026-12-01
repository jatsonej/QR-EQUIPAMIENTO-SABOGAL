-- =====================================================================
-- MIGRACIÓN 02 (revisada) · Roles admin/consulta + RLS
-- Supabase > SQL Editor > New query > Run.   NO borra tablas ni datos.
-- NO agrega columnas: tu estructura real ya tiene todo lo que usa la app.
-- Si ya ejecutaste la "migracion_01", puedes ejecutar esta igualmente;
-- es repetible (idempotente).
-- =====================================================================

-- 1) PRE-REVISIÓN (solo lectura): políticas actuales. Guárdalas por si quieres comparar.
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname='public'
  and tablename in ('equipos','mantenimientos','importaciones') order by 1,3;

-- 2) Claves únicas que usa la importación para detectar duplicados.
--    Si ya existen duplicados, NO se crea el índice y se avisa (corrige y repite).
do $$ begin
  create unique index if not exists ux_equipos_codigo_patrimonial on public.equipos(codigo_patrimonial);
exception when others then raise notice 'Sin índice único en equipos.codigo_patrimonial: %', sqlerrm; end $$;
do $$ begin
  create unique index if not exists ux_mantenimientos_numero_otm on public.mantenimientos(numero_otm);
exception when others then raise notice 'Sin índice único en mantenimientos.numero_otm: %', sqlerrm; end $$;

-- 3) Perfiles (rol por usuario). Nuevos usuarios nacen como 'consulta'.
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  rol text not null default 'consulta' check (rol in ('admin','consulta')),
  creado timestamptz default now()
);
insert into public.perfiles (id, email) select id, email from auth.users on conflict (id) do nothing;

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
revoke all on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated;

-- 4) RLS
alter table public.equipos        enable row level security;
alter table public.mantenimientos enable row level security;
alter table public.importaciones  enable row level security;
alter table public.perfiles       enable row level security;

-- 4a) JUSTIFICACIÓN: solo se eliminan políticas de ESCRITURA (INSERT/UPDATE/DELETE/ALL)
--     ya existentes en las 3 tablas. Las permisivas se SUMAN entre sí; si quedara una
--     como "authenticated puede escribir", cualquier usuario de consulta podría editar
--     y la regla "solo administradores" no se cumpliría. Las políticas SELECT NO se tocan.
--     Cada política eliminada se imprime en "Messages" con su definición para recrearla.
do $$ declare p record; begin
  for p in select tablename, policyname, cmd, roles, qual, with_check from pg_policies
           where schemaname='public' and tablename in ('equipos','mantenimientos','importaciones')
             and cmd in ('INSERT','UPDATE','DELETE','ALL') and policyname not like 'qr\_%'
  loop
    raise notice 'ELIMINADA: %.% [%] roles=% using=% check=%', p.tablename, p.policyname, p.cmd, p.roles, p.qual, p.with_check;
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 4b) Políticas nuevas (prefijo qr_). Lectura: usuarios con sesión. Escritura: solo admin.
drop policy if exists qr_equipos_sel on public.equipos;
drop policy if exists qr_equipos_ins on public.equipos;
drop policy if exists qr_equipos_upd on public.equipos;
drop policy if exists qr_equipos_del on public.equipos;
create policy qr_equipos_sel on public.equipos for select to authenticated using (true);
create policy qr_equipos_ins on public.equipos for insert to authenticated with check (public.es_admin());
create policy qr_equipos_upd on public.equipos for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy qr_equipos_del on public.equipos for delete to authenticated using (public.es_admin());

drop policy if exists qr_mant_sel on public.mantenimientos;
drop policy if exists qr_mant_ins on public.mantenimientos;
drop policy if exists qr_mant_upd on public.mantenimientos;
drop policy if exists qr_mant_del on public.mantenimientos;
create policy qr_mant_sel on public.mantenimientos for select to authenticated using (true);
create policy qr_mant_ins on public.mantenimientos for insert to authenticated with check (public.es_admin());
create policy qr_mant_upd on public.mantenimientos for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy qr_mant_del on public.mantenimientos for delete to authenticated using (public.es_admin());

drop policy if exists qr_imp_sel on public.importaciones;
drop policy if exists qr_imp_ins on public.importaciones;
create policy qr_imp_sel on public.importaciones for select to authenticated using (public.es_admin());
create policy qr_imp_ins on public.importaciones for insert to authenticated with check (public.es_admin());

drop policy if exists qr_perfiles_sel on public.perfiles;
create policy qr_perfiles_sel on public.perfiles for select to authenticated using (id = auth.uid() or public.es_admin());

-- 5) Privilegios de tabla (RLS filtra encima). Anónimo sin acceso; perfiles no se
--    puede modificar desde la app (nadie puede auto-ascenderse a admin).
revoke all on public.equipos, public.mantenimientos, public.importaciones, public.perfiles from anon;
grant select, insert, update, delete on public.equipos, public.mantenimientos to authenticated;
grant select, insert on public.importaciones to authenticated;
grant select on public.perfiles to authenticated;
revoke insert, update, delete on public.perfiles from authenticated;

-- 6) HAZTE ADMINISTRADOR: cambia el correo (debe existir en Authentication > Users) y ejecuta SOLO esta línea.
-- update public.perfiles set rol = 'admin' where email = 'TU_CORREO@essalud.gob.pe';

-- 7) POST-REVISIÓN (solo lectura)
select tablename, policyname, cmd, roles from pg_policies
where schemaname='public' and tablename in ('equipos','mantenimientos','importaciones','perfiles') order by 1,3;
select email, rol from public.perfiles order by rol, email;
select (select count(*) from public.equipos) as equipos, (select count(*) from public.mantenimientos) as mantenimientos;
