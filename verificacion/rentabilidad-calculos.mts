/*
 * Verifica las cuentas de Rentabilidad (SPEC-rentabilidad.md, puntos 1 a 7 y 9).
 *
 * Uso: npm run verificar:rentabilidad-calculos
 */
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const ts = require(path.join(process.cwd(), "node_modules", "typescript")) as typeof import("typescript");
const fs = require("node:fs") as typeof import("node:fs");

const fuente = fs.readFileSync(path.join(process.cwd(), "src", "lib", "rentabilidad", "resultado.ts"), "utf8");
const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const modulo = { exports: {} as typeof import("../src/lib/rentabilidad/resultado.ts") };
new Function("exports", "module", "require", js)(modulo.exports, modulo, require);
const {
  CONFIG_DEFAULT, clasificarEgreso, configDesdeFila, diasTranscurridos, mesesParaEvolucion, ponderados, problemaRubros, resultadoMes,
} = modulo.exports;

let fallos = 0;
function ok(cond: boolean, desc: string, detalle: unknown = "") {
  const d = detalle === "" ? "" : `  → ${typeof detalle === "string" ? detalle : JSON.stringify(detalle)}`;
  console.log(`${cond ? "PASS" : "FAIL"}  ${desc}${d}`);
  if (!cond) fallos++;
}
const cerca = (a: number | null, b: number, tol = 0.01) => a !== null && Math.abs(a - b) <= tol;

console.log("=== Margen por rubro (SPEC 2) ===");
const uno = [{ nombre: "Todo", participacion: 100, iva: 21, margen: 25 }];
const p1 = ponderados(uno);
ok(cerca(p1.factorNeto, 1 / 1.21, 1e-9) && cerca(p1.margen, 0.25, 1e-9) && cerca(p1.iva, 0.21, 1e-9), "Un rubro 21% y 25%: neto = venta ÷ 1,21; margen 25%; IVA 21%", p1);
const dos = [
  { nombre: "Carne", participacion: 50, iva: 10.5, margen: 30 },
  { nombre: "Almacén", participacion: 50, iva: 21, margen: 20 },
];
const p2 = ponderados(dos);
const netoC = 0.5 / 1.105, netoA = 0.5 / 1.21;
ok(cerca(p2.factorNeto, netoC + netoA, 1e-9) && cerca(p2.margen, (netoC * 0.3 + netoA * 0.2) / (netoC + netoA), 1e-9), "Dos rubros: el margen se pondera por venta neta de cada uno", p2);
ok(problemaRubros(CONFIG_DEFAULT.rubros) === null, "Los rubros de entrada suman 100 y son válidos");
const pd = ponderados(CONFIG_DEFAULT.rubros);
ok(pd.margen > 0.24 && pd.margen < 0.28, "…y dan un margen promedio razonable para un súper (24-28%)", `${(pd.margen * 100).toFixed(2)}%`);
ok((problemaRubros([{ ...uno[0], participacion: 90 }]) ?? "").includes("falta repartir 10"), "Si suman 90 dice que falta repartir 10", problemaRubros([{ ...uno[0], participacion: 90 }]));
ok((problemaRubros([{ ...uno[0], participacion: 110 }]) ?? "").includes("sobran 10"), "Si suman 110 dice que sobran 10");
ok(problemaRubros([{ ...uno[0], margen: 100 }]) !== null && problemaRubros([{ ...uno[0], margen: -1 }]) !== null, "Margen de 100 o negativo no");
ok(problemaRubros([{ ...uno[0], nombre: " " }]) !== null && problemaRubros([]) !== null, "Sin nombre o sin rubros no");

console.log("\n=== Clasificación de egresos (SPEC 4) ===");
const pal = "LEO BADIE";
const cl = (categoria: string | null, descripcion: string) => clasificarEgreso({ categoria, descripcion }, pal);
ok(cl("Retiro de Caja", "RETIRO LEO BADIE").clase === "dueno", "RETIRO LEO BADIE → retiro del dueño");
ok(cl("Retiro de Caja", "retiro leo  badie").clase === "dueno", "…aunque esté en minúsculas o con doble espacio");
ok(cl("Retiro de Caja", "FABIO ADELANTO").clase === "adelanto" && cl("Retiro de Caja", "ADELANTO ROSA").clase === "adelanto", "…ADELANTO → adelanto (ya en el sueldo)");
ok(cl("Retiro de Caja", "RETIRO MELY").clase === "adelanto", "RETIRO MELY → adelanto");
const sinAcl = cl("Retiro de Caja", "RETIRO DE CAJA");
ok(sinAcl.clase === "gasto" && sinAcl.sinAclarar, "RETIRO DE CAJA sin nombre → gasto, marcado sin aclarar", sinAcl);
ok(cl("Retiro de Caja", "COMBUSTIBLE").clase === "gasto" && !cl("Retiro de Caja", "COMBUSTIBLE").sinAclarar, "COMBUSTIBLE → gasto");
ok(["Pago a Proveedor", "Panadería", "Panaderia", "Bebidas", "Verdulería / Carnicería", "Arcor"].every((c) => cl(c, "x").clase === "mercaderia"), "Pago a Proveedor, Panadería, Bebidas, Verdulería, Arcor → mercadería");
ok(["CAMBIO", "Cierre de caja", "RETIRO ADMIN", "Venta / Caja", "Cobro a Cliente"].every((c) => cl(c, "x").clase === "caja"), "CAMBIO, Cierre de caja, RETIRO ADMIN… → caja");
ok(cl("Sueldos", "x").clase === "sueldo", "Sueldos → sueldo");
ok(cl("Seguro", "SANCOR").clase === "gasto" && cl(null, "algo").clase === "gasto" && cl("Gastos Varios", "RETIRO LEO BADIE").clase === "gasto", "Seguro, sin categoría y Gastos Varios → gasto");
ok(clasificarEgreso({ categoria: "Retiro de Caja", descripcion: "RETIRO JUAN" }, "JUAN, PEDRO").clase === "dueno", "Las palabras del dueño se configuran (varias, con coma)");

console.log("\n=== Estado de resultados (SPEC 1, 5, 6, 7) ===");
const config = { rubros: uno, palabrasDueno: pal };
const movs = [
  { fecha: "2026-11-03", categoria: "Pago a Proveedor", descripcion: "Pago a X", ingreso: null, egreso: 999000 },
  { fecha: "2026-11-04", categoria: "Servicios (luz, agua, gas)", descripcion: "LUZ EPEC", ingreso: null, egreso: 30000 },
  { fecha: "2026-11-05", categoria: "Seguro", descripcion: "SANCOR", ingreso: null, egreso: "10000" },
  { fecha: "2026-11-06", categoria: "Retiro de Caja", descripcion: "RETIRO LEO BADIE", ingreso: null, egreso: 70000 },
  { fecha: "2026-11-06", categoria: "Retiro de Caja", descripcion: "ADELANTO ROSA", ingreso: null, egreso: 20000 },
  { fecha: "2026-11-07", categoria: "CAMBIO", descripcion: "CAMBIO", ingreso: null, egreso: 15000 },
  { fecha: "2026-11-07", categoria: "Cierre de caja", descripcion: "RENDICION", ingreso: 400000, egreso: null },
  { fecha: "2026-11-08", categoria: "Otro Ingreso", descripcion: "Alquiler cartel", ingreso: 5000, egreso: null },
  { fecha: "2026-10-30", categoria: "Seguro", descripcion: "OTRO MES", ingreso: null, egreso: 777 },
];
const ventas = [
  { fecha: "2026-11-01", venta_total: 1210000 },
  { fecha: "2026-11-02", venta_total: "1210000" },
  { fecha: "2026-10-15", venta_total: 99999 },
];
const fijos = [
  { id: "a", descripcion: "ALQUILER", categoria: "Alquiler", monto: 50000, activo: true },
  { id: "l", descripcion: "LUZ", categoria: "Servicios (luz, agua, gas)", monto: 1400000, activo: true },
  { id: "x", descripcion: "VIEJO", categoria: "Alquiler", monto: 9999, activo: false },
];
const r = resultadoMes({ anio: 2026, mes: 11, movimientos: movs, ventas, gastosFijos: fijos, costoPersonal: 100000, config, hoy: "2026-12-06" });
ok(cerca(r.ventasBrutas, 2420000) && cerca(r.ventasNetas, 2000000) && cerca(r.ivaVentas, 420000), "Ventas $2.420.000 con IVA → $2.000.000 netas, $420.000 de IVA (solo el mes)", r);
ok(cerca(r.gananciaBruta, 500000) && cerca(r.costoMercaderia, 1500000) && cerca(r.margenBruto, 25), "Ganancia bruta 25% = $500.000; costo de mercadería $1.500.000");
ok(r.otrosGastos === 40000, "Otros gastos: luz cargada $30.000 + seguro $10.000 (no proveedor, cambio, adelanto ni dueño)", r.otrosGastos);
ok(r.fijos.find((f) => f.descripcion === "LUZ")?.como === "movimiento" && r.fijos.find((f) => f.descripcion === "ALQUILER")?.como === "sumado", "La luz ya tiene movimiento (no se suma el fijo); el alquiler se suma", r.fijos);
ok(r.gastosFijos === 50000 && !r.fijos.some((f) => f.descripcion === "VIEJO"), "Gastos fijos: solo el alquiler $50.000 (el inactivo no cuenta)");
ok(r.otrosIngresos === 5000 && r.sueldos === 100000, "Otros ingresos $5.000 (el Cierre de caja no es venta); sueldos $100.000");
ok(cerca(r.ganancia, 315000) && cerca(r.margenNeto, 15.75), "Ganancia: 500.000 − 100.000 − 50.000 − 40.000 + 5.000 = $315.000 (15,75%)", `${r.ganancia} ${r.margenNeto}`);
ok(r.retirosDueno === 70000 && r.adelantos === 20000, "Retiros del dueño $70.000 y adelantos $20.000 se informan aparte");
ok(cerca(r.equilibrioMensual, 185000 * 1.21 / 0.25) && cerca(r.equilibrioDiario, (185000 * 1.21 / 0.25) / 30), "Equilibrio: (100+50+40−5 mil) ÷ 25% × 1,21 = $895.400 por mes, ÷ 30 por día", `${r.equilibrioMensual} ${r.equilibrioDiario}`);
ok(r.diasConVenta === 2 && r.diasTranscurridos === 30 && r.diasFaltantes.length === 28 && r.diasFaltantes[0] === 3, "Noviembre ya pasó: 2 días con venta de 30, faltan del 3 al 30", r.diasFaltantes.slice(0, 3));
const pr = r.proyeccion;
ok(pr !== null && cerca(pr.ventasBrutas, 1210000 * 30) && cerca(pr.ventasNetas, 30000000) && cerca(pr.ganancia, 30000000 * 0.25 - 185000) && cerca(pr.margenNeto, ((7500000 - 185000) / 30000000) * 100), "Faltan días: proyección con el promedio diario × 30 = $36.300.000 y ganancia 7.500.000 − 185.000", pr);
const completo = resultadoMes({ anio: 2026, mes: 11, movimientos: [], ventas: Array.from({ length: 30 }, (_, i) => ({ fecha: `2026-11-${String(i + 1).padStart(2, "0")}`, venta_total: 1000 })), gastosFijos: [], costoPersonal: 0, config, hoy: "2026-12-06" });
ok(completo.proyeccion === null && completo.diasFaltantes.length === 0, "Con los 30 días cargados no hay proyección");
ok(r.egresos.length === 6 && r.egresos.every((l, i, a) => i === 0 || a[i - 1].fecha <= l.fecha), "El detalle tiene los 6 egresos del mes, ordenados por fecha");
ok(r.gastosPorConcepto[0].concepto === "Sueldos" && r.gastosPorConcepto.some((g) => g.concepto === "ALQUILER"), "El gráfico arranca por Sueldos e incluye el alquiler", r.gastosPorConcepto);
const vacio = resultadoMes({ anio: 2026, mes: 12, movimientos: [], ventas: [], gastosFijos: fijos, costoPersonal: 0, config, hoy: "2026-12-06" });
ok(vacio.sinVentas && vacio.diasTranscurridos === 6 && vacio.diasFaltantes.length === 6, "Diciembre sin ventas al 6/12: sinVentas, faltan los 6 días", vacio);
ok(problemaRubros([{ nombre: "x", participacion: 100, iva: 21, margen: 0 }]) === null && resultadoMes({ anio: 2026, mes: 11, movimientos: [], ventas, gastosFijos: [], costoPersonal: 1, config: { rubros: [{ nombre: "x", participacion: 100, iva: 21, margen: 0 }], palabrasDueno: "" }, hoy: "2026-12-06" }).equilibrioMensual === null, "Con margen 0 no hay punto de equilibrio (null), no un infinito");

console.log("\n=== Días y meses (SPEC 3, 9) ===");
ok(diasTranscurridos(2026, 12, "2026-12-06") === 6 && diasTranscurridos(2027, 1, "2026-12-06") === 0 && diasTranscurridos(2026, 2, "2026-12-06") === 28, "Mes en curso hasta hoy, futuro 0, pasado completo");
const meses = mesesParaEvolucion("2026-09-27T03:00:00+00:00", "2026-12-06");
ok(meses.length === 4 && meses[0].mes === 9 && meses[3].mes === 12, "Desde el corte (sep) hasta diciembre: 4 meses", meses);
ok(mesesParaEvolucion("2026-11-15", "2027-02-01").map((m) => `${m.anio}-${m.mes}`).join(",") === "2026-11,2026-12,2027-1,2027-2", "Cruza el cambio de año");
ok(mesesParaEvolucion(null, "2026-12-06").length === 0, "Sin punto de partida no hay meses");

console.log("\n=== Configuración guardada (SPEC 10) ===");
ok(configDesdeFila(null) === CONFIG_DEFAULT, "Sin fila: los valores de entrada");
const guardada = configDesdeFila({ rubros: uno, palabras_dueno: "LEO" });
ok(guardada.rubros.length === 1 && guardada.palabrasDueno === "LEO", "Con fila: la guardada");
ok(configDesdeFila({ rubros: [{ nombre: "x", participacion: 50, iva: 21, margen: 20 }], palabras_dueno: "LEO" }).rubros === CONFIG_DEFAULT.rubros, "Rubros rotos (no suman 100): vuelve a los de entrada");

console.log(`\n${fallos === 0 ? "TODO OK" : `${fallos} FALLA(S)`}`);
process.exit(fallos === 0 ? 0 : 1);
