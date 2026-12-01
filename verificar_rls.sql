-- =====================================================
-- VERIFICACIÓN DE SEGURIDAD (solo lectura, no modifica nada)
-- Ejecutar en: Supabase > SQL Editor > New query > Run
-- Pega los resultados de cada bloque para revisarlos juntos.
-- =====================================================

-- 1) ¿RLS activo en las 3 tablas?
select tablename, rowsecurity as rls_activo
from pg_tables
where schemaname = 'public'
  and tablename in ('equipos','mantenimientos','importaciones');

-- 2) Políticas existentes
select tablename, policyname, cmd as operacion, roles, qual as condicion_using, with_check
from pg_policies
where schemaname = 'public'
order by tablename, cmd;

-- 3) Permisos de tabla del rol anónimo (debería NO tener acceso útil gracias a RLS)
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('equipos','mantenimientos','importaciones')
  and grantee in ('anon','authenticated')
order by table_name, grantee, privilege_type;

-- 4) Duplicados de código patrimonial en equipos (necesario para relacionar y para importar sin duplicar)
select codigo_patrimonial, count(*) from public.equipos
group by codigo_patrimonial having count(*) > 1;

-- 5) ¿Existen restricciones únicas? (equipos.codigo_patrimonial y mantenimientos.numero_otm)
select conrelid::regclass as tabla, conname, pg_get_constraintdef(oid) as definicion
from pg_constraint
where conrelid in ('public.equipos'::regclass, 'public.mantenimientos'::regclass, 'public.importaciones'::regclass)
order by 1, 2;
