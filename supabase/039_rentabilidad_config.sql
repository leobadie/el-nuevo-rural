-- Configuración de Rentabilidad: margen por rubro y palabras del dueño. Ver SPEC-rentabilidad.md.
--
-- Una sola fila (id = true). Los rubros van en jsonb: [{nombre, participacion, iva, margen}].
-- Solo admin la lee y la escribe, igual que la solapa. Hasta que se aplique, la solapa usa los
-- valores de entrada y avisa que no puede guardar.
--
-- No borra ni cambia ningún dato existente. Reutiliza is_admin() (002).

create table if not exists public.config_rentabilidad (
  id boolean primary key default true check (id is true),
  rubros jsonb not null check (jsonb_typeof(rubros) = 'array' and jsonb_array_length(rubros) > 0),
  palabras_dueno text not null default '',
  actualizado_el timestamptz not null default now(),
  actualizado_por uuid references public.usuarios (id)
);

alter table public.config_rentabilidad enable row level security;

drop policy if exists "config_rentabilidad: ver (solo admin)" on public.config_rentabilidad;
create policy "config_rentabilidad: ver (solo admin)"
  on public.config_rentabilidad for select
  using (public.is_admin());

drop policy if exists "config_rentabilidad: crear (solo admin)" on public.config_rentabilidad;
create policy "config_rentabilidad: crear (solo admin)"
  on public.config_rentabilidad for insert
  with check (public.is_admin());

drop policy if exists "config_rentabilidad: editar (solo admin)" on public.config_rentabilidad;
create policy "config_rentabilidad: editar (solo admin)"
  on public.config_rentabilidad for update
  using (public.is_admin())
  with check (public.is_admin());
