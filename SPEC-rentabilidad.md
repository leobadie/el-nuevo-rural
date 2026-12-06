# Rentabilidad: cuánto gana el negocio

Pedido del usuario (06/12/2026): "dejar funcional la solapa de rentabilidad para saber qué
ganancia deja el negocio", mirado como lo haría un profesional.

## Por qué la solapa actual no sirve

- **Ventas:** toma las rendiciones de XRP, pero solo están las de septiembre, y quedan antes del
  corte del 27/09. De octubre en adelante la venta da $0.
- **Gastos:** resta todos los egresos de Movimientos. Eso incluye cosas que no son gasto: los
  pagos a proveedores (que pueden ser de boletas viejas), el CAMBIO que se les da a las cajas,
  los retiros del dueño y los adelantos a empleados. Los adelantos ya están en el sueldo, así que
  se restan dos veces.
- **Gastos fijos:** el alquiler ($775.000) y la luz ($1.400.000) no se cargan en Movimientos, así
  que nunca se restan.
- Resultado: en noviembre muestra una pérdida de decenas de millones que no es real.

## Criterios elegidos por el usuario (06/12/2026)

- **Ventas:** salen de las rendiciones de XRP. El usuario va a cargar las de octubre a diciembre
  y desde ahora las carga todos los días.
- **Costo de la mercadería:** se calcula con el margen por rubro (venta × margen), no con las
  boletas ni con los pagos.
- **Retiro de Caja:** se separa por tipo. Los retiros del dueño no son gasto, los adelantos ya
  están en el sueldo y los gastos chicos sí se restan.

## Requisitos (verificables)

1. **Estado de resultados del mes**, todo sin IVA. Es el criterio de un Responsable Inscripto: el
   IVA no es ganancia, es plata de AFIP.
   - Ventas con IVA (suma de `venta_total` de XRP del mes)
   - − IVA incluido en las ventas
   - = **Ventas netas**
   - − Costo de la mercadería (estimado con el margen de cada rubro)
   - = **Ganancia bruta** (y su % sobre las ventas netas)
   - − Sueldos (lo que calcula Empleados para ese mes)
   - − Gastos fijos (alquiler, luz, etc.)
   - − Otros gastos (egresos de Movimientos que sí son gasto, ver punto 4)
   - \+ Otros ingresos (categoría "Otro Ingreso")
   - = **Ganancia del negocio** (y su % sobre las ventas netas). Si es negativa, dice "Pérdida".
2. **Margen por rubro**, configurable. Cada rubro tiene nombre, % de la venta total, alícuota de
   IVA (10,5 o 21) y margen sobre la venta neta. Por cada rubro: venta neta = venta × % ÷ (1 + IVA)
   y ganancia bruta = venta neta × margen. Se muestra el margen promedio ponderado.
   - Los % de venta tienen que sumar 100. Si no suman, no se guarda y dice cuánto falta o sobra.
   - El margen va de 0 a menos de 100.
   - Valores de entrada, para que el usuario los ajuste: Carnicería 10,5% · 30% de la venta ·
     margen 28%. Pollería 10,5% · 10% · 25%. Fiambrería y lácteos 21% · 15% · 30%. Almacén,
     bebidas y limpieza 21% · 40% · 22%. Verdulería y panadería 21% · 5% · 35%.
3. **Ventas incompletas.** Muestra cuántos días del mes tienen ventas cargadas, contra los días
   transcurridos (si es el mes en curso, hasta hoy en hora local). Si faltan días, avisa cuáles.
   Si el mes no tiene ninguna venta, no inventa una pérdida: dice "Faltan cargar las ventas de
   este mes" y manda a Ventas XRP. Si faltan días (por ejemplo, el mes en curso), proyecta el mes
   completo con el promedio diario de lo cargado y los mismos gastos, porque los sueldos y los
   fijos son del mes entero. Sin la proyección, a principio de mes siempre daría pérdida.
   (Agregado durante la implementación, 06/12/2026.)
4. **Clasificación de los egresos de Movimientos:**
   - *Mercadería, que ya está en el costo por margen:* Pago a Proveedor, Panadería, Bebidas,
     Verdulería / Carnicería, Arcor. No se restan.
   - *Movimiento de caja, que no es gasto:* CAMBIO, Cierre de caja, RETIRO ADMIN, Venta / Caja,
     Cobro a Cliente. No se restan.
   - *Sueldos:* no se restan, porque el sueldo sale de Empleados.
   - *Retiro de Caja:*
     - Si la descripción contiene alguna de las "palabras del dueño" (de entrada "LEO BADIE";
       configurable, separadas por coma), es **retiro del dueño**: no se resta.
     - Si contiene "ADELANTO", o empieza con "RETIRO " seguido de un nombre (por ejemplo "RETIRO
       MELY"), es **adelanto a empleado**: no se resta, porque ya está en el sueldo.
     - "RETIRO DE CAJA" sin nombre, o cualquier otra cosa (COMBUSTIBLE, BIDON DE AGUA), es **gasto**
       y se resta. Los que no tienen nombre se marcan "sin aclarar".
   - *Todo lo demás con egreso* (Seguro, Gastos Varios, Impuestos, Descartables, Mantenimiento,
     etc., y los que no tienen categoría) es **gasto** y se resta.
5. **Gastos fijos.** Cada gasto fijo activo se resta todos los meses por su monto, salvo que ese
   mes ya haya un movimiento con ese `gasto_fijo_id` o con su misma categoría y descripción. En
   ese caso se usa el movimiento, para no contarlo dos veces.
6. **Retiros del dueño.** Se muestran aparte, debajo del resultado: "Retiraste $X; la ganancia del
   mes fue $Y; quedan $Y − X en el negocio" (o "retiraste $Z más de lo que ganó"). Se aclara que el
   sueldo del dueño que está en Empleados ya se restó como Sueldos.
7. **Punto de equilibrio.** La venta mensual con IVA que hace falta para no perder es: (sueldos +
   fijos + otros gastos − otros ingresos) ÷ margen ponderado, con el IVA ponderado sumado. También
   se muestra por día (÷ días del mes).
8. **Detalle auditable.** Una pestaña "Detalle" lista cada egreso del mes con cómo se clasificó
   (gasto, mercadería, caja, sueldo, adelanto, retiro del dueño) y cada gasto fijo con si se sumó
   o se usó el movimiento. Así se puede revisar cada número.
9. **Evolución.** Una tabla por mes, desde el mes del corte hasta el actual, con ventas netas,
   ganancia bruta, gastos, ganancia, % y retiros del dueño. Un mes sin ventas se muestra como "sin
   ventas" y no como pérdida.
10. **Guardado.** La configuración (rubros y palabras del dueño) se guarda en la tabla
    `config_rentabilidad` (migración `039_rentabilidad_config.sql`, que el usuario pega en
    Supabase; solo admin puede leerla y escribirla). Si la tabla no existe todavía, la solapa
    funciona con los valores de entrada y avisa que para guardar falta aplicar la migración.
11. Solo admin, igual que hoy. Se mantiene el corte de registros (`aplicarCorte`).
12. Se ve bien en el celular (375 px) sin que la página se desborde para el costado.

## Supuestos (míos)

- Sin variación de stock: lo que se vende en el mes se valúa a costo por margen. Es el método
  estándar cuando no hay inventario valorizado.
- Los gastos (fijos y de Movimientos) se toman con IVA, sin descontar el crédito fiscal. Es
  conservador: puede achicar un poco la ganancia, nunca agrandarla.
- No se suman cargas sociales al sueldo, porque Empleados no las calcula. Si los empleados están
  registrados, el costo real es mayor (se avisa en pantalla).
- Ingresos Brutos y otros impuestos solo cuentan si están cargados como egreso en "Impuestos". Si
  ahí se cargan pagos de IVA, hay que sacarlos, porque el IVA ya se excluyó.

## Fuera de alcance

- Margen por producto o venta por rubro real: XRP solo trae el total del día.
- Usar las boletas de proveedores como costo.
- Reclasificar movimientos uno por uno desde la pantalla. La clasificación es por reglas y se
  revisa en el Detalle.

## Verificación

- `npm run verificar:rentabilidad-calculos`: las cuentas puras (requisitos 1 a 7 y 9).
- `npm run verificar:rentabilidad`: navegador real sobre el banco `/login/preview-rentabilidad`
  con datos de prueba, en desktop y en celular, con capturas.
