# Importar el reporte "Ventas Diarias" de XRP

Pedido del usuario (06/12/2026): subió `Ventas_Diarias (6).xls` en Ingresos y Egresos → Ventas (XRP)
y no lo procesó. Eligió que la app acepte ese reporte "y los 2": por día y por mes.

## Qué es el reporte

XML de Excel (`.xls`) con estas filas:
- `Empresa:` …, `Desde:` `DD/MM/AAAA al DD/MM/AAAA`.
- Encabezado: `Unidad de Negocio | Costo Neto | Vta.Neta | Vta.Bruta | Rent.Neta | …`.
- `Totales:` con los importes en formato `29,793,029.34`.

Si se exporta con un solo día (Desde 01/12 al 01/12), es la venta de ese día. Con un rango, es el
total del período. La importación vieja solo entendía la "rendición" (con `Fecha:` y los subtotales
de "Operación Venta / Cobro").

## Requisitos (verificables)

1. **Se aceptan los dos reportes.** Al subir un archivo, la app reconoce si es una rendición (como hasta
   hoy) o un "Ventas Diarias", y lo procesa sin que el usuario tenga que elegir nada. Se pueden subir
   varios a la vez, mezclados.
2. **Ventas Diarias de un día** (Desde = hasta): se guarda como la venta de ese día, con venta bruta
   (`Vta.Bruta`), venta neta (`Vta.Neta`) y costo neto (`Costo Neto`) de la fila Totales.
3. **Ventas Diarias de un período** (Desde < hasta): se guarda como un solo registro que cubre esos
   días. Si el rango pasa de un mes a otro, se rechaza: "abarca más de un mes, exportá un mes por vez".
4. **Archivo que no es ninguno de los dos:** se avisa con el nombre del archivo y el motivo, y el resto se
   importa igual (como hoy).
5. **Vista previa:** muestra cada archivo con su fecha o su rango ("01/11 al 30/11"), venta bruta, venta
   neta y costo, antes de confirmar.
6. **Sin dobles conteos.** Un período tapa los días sueltos que caen adentro: en Rentabilidad y en los
   totales de la pestaña cuenta el período y los días sueltos de adentro no se suman. Los días tapados
   no se borran: se ven en la tabla marcados "dentro del período" y vuelven a contar si se elimina el
   período.
7. **Reemplazos:** subir el mismo día, o un período que empieza el mismo día, reemplaza el anterior
   previa confirmación (como hoy). Si un período nuevo se superpone con otro período ya cargado (por
   ejemplo 01/12–06/12 y después 01/12–15/12, o 15/11–30/11 y después 01/11–30/11), pide confirmación
   y reemplaza al viejo.
8. **Pestaña Ventas (XRP):** la tabla muestra el rango en los períodos, y columnas de venta neta y costo.
   "Días cargados" cuenta los días cubiertos, no las filas.
9. **Rentabilidad:**
   - Un período cubre todos sus días para el aviso de días faltantes y para la proyección.
   - Si un registro trae la venta neta real, se usa esa en vez de estimar el IVA con los rubros. La
     ganancia bruta sigue siendo venta neta × margen ponderado de los rubros.
   - Si los registros traen el costo de XRP, se muestra como dato aparte ("XRP informa un costo de $X,
     margen Y%"), sin usarlo en la cuenta, porque los costos de XRP pueden estar desactualizados.
10. **Base de datos:** migración `040_ventas_xrp_periodos.sql` (la pega el usuario en Supabase). Agrega
    `tipo` ('dia' o 'periodo'), `hasta`, `venta_neta`, `costo_neto`; cambia el único de `fecha` por
    `(fecha, tipo)`, para que el día 1 y el período que empieza el 1 puedan convivir. Los registros
    viejos quedan como 'dia'. Mientras la migración no esté, la rendición se sigue importando como
    hoy y el reporte Ventas Diarias avisa que falta aplicarla.
11. Se ve bien en el celular (375 px) sin desbordar la página.

## Fuera de alcance

- Usar el costo de XRP como costo de la mercadería.
- Venta por rubro: el reporte trae un solo total.
- Cobros y medios de pago del reporte Ventas Diarias: no los trae.

## Verificación

- `npm run verificar:xrp-calculos`: lectura del reporte (día, período, rango de dos meses, archivo
  ajeno) y cobertura de días (período tapa días, superposiciones) y su efecto en Rentabilidad.
- `npm run verificar:xrp`: navegador real sobre un banco con datos de prueba: subir archivos, vista
  previa, confirmar, tabla y totales; en desktop y celular, con capturas.
