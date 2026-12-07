-- Ventas XRP: acepta el reporte "Ventas Diarias" de un día o de un período. Ver SPEC-xrp-ventas-diarias.md.
--
-- tipo = 'dia'     → la venta de un día (como hasta ahora). hasta queda vacío.
-- tipo = 'periodo' → el total de varios días, de fecha a hasta, dentro del mismo mes.
-- venta_neta y costo_neto vienen del reporte Ventas Diarias (la rendición no los trae).
--
-- No borra ni cambia ningún dato: los registros que ya están quedan como 'dia'.
-- El único pasa de (fecha) a (fecha, tipo), para que el día 1 y el período que empieza el 1 convivan.

alter table public.ventas_xrp add column if not exists tipo text not null default 'dia';
alter table public.ventas_xrp add column if not exists hasta date;
alter table public.ventas_xrp add column if not exists venta_neta numeric(14, 2);
alter table public.ventas_xrp add column if not exists costo_neto numeric(14, 2);

-- Saca el único viejo sobre fecha sola, se llame como se llame.
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.ventas_xrp'::regclass
      and c.contype = 'u'
      and c.conkey = array[(select attnum from pg_attribute
                            where attrelid = 'public.ventas_xrp'::regclass and attname = 'fecha')]::smallint[]
  loop
    execute format('alter table public.ventas_xrp drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.ventas_xrp drop constraint if exists ventas_xrp_fecha_tipo_key;
alter table public.ventas_xrp add constraint ventas_xrp_fecha_tipo_key unique (fecha, tipo);

-- Cada condición tiene su "is not null": un CHECK que da NULL deja pasar la fila.
alter table public.ventas_xrp drop constraint if exists ventas_xrp_tipo_hasta_check;
alter table public.ventas_xrp add constraint ventas_xrp_tipo_hasta_check check (
  (tipo = 'dia' and hasta is null)
  or (
    tipo = 'periodo'
    and hasta is not null
    and hasta >= fecha
    and date_trunc('month', hasta) = date_trunc('month', fecha)
  )
);
