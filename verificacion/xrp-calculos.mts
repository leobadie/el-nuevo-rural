/*
 * Verifica la lectura del reporte "Ventas Diarias" de XRP y cómo cuentan los días en Rentabilidad
 * (SPEC-xrp-ventas-diarias.md, requisitos 1 a 4, 6 y 9).
 *
 * Los archivos de prueba (verificacion/fixtures/ventas-diarias-*.xls) son reportes reales de XRP
 * con la empresa, el usuario y los importes cambiados.
 *
 * Uso: npm run verificar:xrp-calculos
 */
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const ts = require(path.join(process.cwd(), "node_modules", "typescript")) as typeof import("typescript");
const fs = require("node:fs") as typeof import("node:fs");

function cargar<T>(...partes: string[]): T {
  const fuente = fs.readFileSync(path.join(process.cwd(), ...partes), "utf8");
  const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modulo = { exports: {} as T };
  new Function("exports", "module", "require", js)(modulo.exports, modulo, require);
  return modulo.exports;
}
const vd = cargar<typeof import("../src/lib/ingresos-egresos/xrp-ventas-diarias.ts")>("src", "lib", "ingresos-egresos", "xrp-ventas-diarias.ts");
const rent = cargar<typeof import("../src/lib/rentabilidad/resultado.ts")>("src", "lib", "rentabilidad", "resultado.ts");
const { esReporteVentasDiarias, parseVentasDiariasXRP } = vd;
const { CONFIG_DEFAULT, estadoVentas, ponderados, resultadoMes } = rent;

let fallos = 0;
function ok(cond: boolean, desc: string, detalle: unknown = "") {
  const d = detalle === "" ? "" : `  → ${typeof detalle === "string" ? detalle : JSON.stringify(detalle)}`;
  console.log(`${cond ? "PASS" : "FAIL"}  ${desc}${d}`);
  if (!cond) fallos++;
}
const cerca = (a: number | null | undefined, b: number, tol = 0.01) => a !== null && a !== undefined && Math.abs(a - b) <= tol;
const leer = (nombre: string) => fs.readFileSync(path.join(process.cwd(), "verificacion", "fixtures", nombre), "latin1");
function error(fn: () => unknown): string {
  try {
    fn();
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

console.log("=== Lectura del reporte (requisitos 1 a 4) ===");
const dia = leer("ventas-diarias-dia.xls");
const mes = leer("ventas-diarias-mes.xls");
ok(esReporteVentasDiarias(dia) && esReporteVentasDiarias(mes), "Reconoce el reporte Ventas Diarias");
const rendicion = `<?xml version="1.0"?><Workbook><Worksheet><Table><Row><Cell><Data>Empresa: X</Data></Cell></Row><Row><Cell><Data>Fecha: 05/12/2026</Data></Cell></Row><Row><Cell><Data>Subtotal Operación Venta</Data></Cell><Cell><Data>1,000.00</Data></Cell></Row></Table></Worksheet></Workbook>`;
ok(!esReporteVentasDiarias(rendicion), "La rendición diaria no se confunde con Ventas Diarias");

const rDia = parseVentasDiariasXRP(dia);
ok(rDia.fecha === "2026-12-01" && rDia.tipo === "dia" && rDia.hasta === null, "Un día: fecha 01/12, tipo día, sin hasta", { fecha: rDia.fecha, tipo: rDia.tipo, hasta: rDia.hasta });
ok(rDia.venta_total === 2340000 && rDia.venta_neta === 2000000 && rDia.costo_neto === 1000000, "Un día: bruta, neta y costo de la fila Totales", rDia);
ok(rDia.empresa === "EMPRESA DE PRUEBA", "Lee la empresa", rDia.empresa);

const rMes = parseVentasDiariasXRP(mes);
ok(rMes.fecha === "2026-11-01" && rMes.tipo === "periodo" && rMes.hasta === "2026-11-30", "Un mes: período del 01/11 al 30/11", { fecha: rMes.fecha, hasta: rMes.hasta });
ok(rMes.venta_total === 70200000 && rMes.venta_neta === 60000000 && rMes.costo_neto === 30000000, "Un mes: importes con coma de miles", rMes);

const html = leer("ventas-diarias-html.xls");
const rHtml = esReporteVentasDiarias(html) ? parseVentasDiariasXRP(html) : null;
ok(
  rHtml?.fecha === "2026-12-03" && rHtml.tipo === "dia" && rHtml.venta_total === 1150000 && rHtml.venta_neta === 1000000 && rHtml.costo_neto === 500000,
  "El mismo reporte exportado como HTML (.xls viejo) también se lee",
  rHtml,
);

const eDos = error(() => parseVentasDiariasXRP(leer("ventas-diarias-dos-meses.xls")));
ok(/más de un mes/.test(eDos), "Un rango de dos meses se rechaza", eDos);
const eSinTotales = error(() => parseVentasDiariasXRP(mes.replace(/Totales: /g, "Otra cosa")));
ok(/Totales/.test(eSinTotales), "Sin fila Totales avisa", eSinTotales);
const eSinDesde = error(() => parseVentasDiariasXRP(mes.replace(/Desde:/g, "Algo:")));
ok(/período/.test(eSinDesde), "Sin período avisa", eSinDesde);

// Los reportes reales del usuario, si están en Descargas (no se suben al repo).
const descargas = path.join(process.env.USERPROFILE ?? "", "Downloads");
const reales = fs.existsSync(descargas) ? fs.readdirSync(descargas).filter((f) => /^Ventas_Diarias.*\.xls$/i.test(f)) : [];
let leidos = 0;
for (const f of reales) {
  const texto = fs.readFileSync(path.join(descargas, f), "latin1");
  if (!esReporteVentasDiarias(texto)) continue;
  const e = error(() => parseVentasDiariasXRP(texto));
  if (e) ok(false, `Reporte real ${f}`, e);
  else leidos++;
}
if (reales.length > 0) ok(leidos > 0, `Lee los reportes reales de Descargas (${leidos} de ${reales.length})`);

console.log("\n=== Sin dobles conteos (requisito 6) ===");
const ventas = [
  { fecha: "2026-11-01", venta_total: 70200000, tipo: "periodo" as const, hasta: "2026-11-30", venta_neta: 60000000, costo_neto: 30000000 },
  { fecha: "2026-11-10", venta_total: 999, tipo: "dia" as const }, // tapado por el período
  { fecha: "2026-11-15", venta_total: 5, tipo: "periodo" as const, hasta: "2026-11-20" }, // se superpone
  { fecha: "2026-12-01", venta_total: 2340000, tipo: "dia" as const, hasta: null, venta_neta: 2000000, costo_neto: 1000000 },
  { fecha: "2026-12-02", venta_total: 1000000 }, // fila vieja, sin tipo
];
const est = estadoVentas(ventas);
ok(est.join(",") === "usada,dentro-de-periodo,periodo-superpuesto,usada,usada", "Período tapa días; el período corto superpuesto no cuenta", est);
ok(estadoVentas([{ fecha: "2026-11-01", venta_total: 1, tipo: "periodo", hasta: "2026-11-30" }, { fecha: "2026-11-01", venta_total: 1, tipo: "dia" }]).join(",") === "usada,dentro-de-periodo", "El día 1 y el período que empieza el 1 conviven; cuenta el período");

console.log("\n=== Reemplazos al importar (requisito 7) ===");
const { planImportacionXRP, rangoXRP } = vd;
const cargadas = [
  { id: "a", fecha: "2026-12-01", tipo: "dia" },
  { id: "b", fecha: "2026-12-01", tipo: "periodo", hasta: "2026-12-06" },
  { id: "c", fecha: "2026-11-15", tipo: "periodo", hasta: "2026-11-30" },
  { id: "d", fecha: "2026-11-20", tipo: null }, // fila vieja: es un día
];
const rend = { fecha: "2026-12-01", empresa: null, venta_total: 1, cobro_total: 1, venta_por_medio: {}, cobro_por_medio: {} };
const p1 = planImportacionXRP(cargadas, [rend]);
ok(p1.reemplazados.map((v) => v.id).join() === "a" && p1.superpuestos.length === 0 && p1.rendiciones.length === 1 && p1.reportes.length === 0, "Rendición del 01/12: reemplaza solo el día 01/12, no el período", p1.reemplazados);
ok(!("tipo" in p1.rendiciones[0]), "La rendición va sin columnas nuevas (anda sin la migración 040)");
const p2 = planImportacionXRP(cargadas, [{ ...rend, cobro_total: null, tipo: "periodo", hasta: "2026-12-15" }]);
ok(p2.reemplazados.map((v) => v.id).join() === "b" && p2.superpuestos.length === 0, "Período 01/12–15/12: reemplaza el 01/12–06/12 (misma fecha), no toca el día 01/12");
const p3 = planImportacionXRP(cargadas, [{ ...rend, fecha: "2026-11-01", tipo: "periodo", hasta: "2026-11-30" }]);
ok(p3.reemplazados.length === 0 && p3.superpuestos.map((v) => v.id).join() === "c", "Período 01/11–30/11: saca el 15/11–30/11 superpuesto; el día 20/11 queda", p3.superpuestos);
ok(p3.reportes[0].tipo === "periodo" && p3.reportes[0].hasta === "2026-11-30", "El reporte va con tipo y hasta");
const p4 = planImportacionXRP(cargadas, [{ ...rend, fecha: "2026-12-07", tipo: "dia", hasta: null }]);
ok(p4.reemplazados.length === 0 && p4.superpuestos.length === 0 && p4.reportes[0].hasta === null, "Un día nuevo no reemplaza nada");
ok(rangoXRP({ fecha: "2026-11-01", tipo: "periodo", hasta: "2026-11-30" }) === "01/11 al 30/11/2026" && rangoXRP({ fecha: "2026-12-01" }) === "01/12/2026", "Rango para mostrar");

console.log("\n=== Rentabilidad con períodos (requisito 9) ===");
const base = { movimientos: [], gastosFijos: [], costoPersonal: 0, config: CONFIG_DEFAULT, hoy: "2026-12-06" };
const pond = ponderados(CONFIG_DEFAULT.rubros);
const nov = resultadoMes({ ...base, anio: 2026, mes: 11, ventas });
ok(nov.ventasBrutas === 70200000, "Noviembre suma solo el período (no el día tapado ni el superpuesto)", nov.ventasBrutas);
ok(nov.ventasNetas === 60000000, "Usa la venta neta real del reporte, no la estimada", nov.ventasNetas);
ok(cerca(nov.gananciaBruta, 60000000 * pond.margen), "Ganancia bruta = neta real × margen ponderado", nov.gananciaBruta);
ok(nov.diasConVenta === 30 && nov.diasFaltantes.length === 0 && nov.proyeccion === null, "El período cubre los 30 días: sin faltantes ni proyección", { dias: nov.diasConVenta, faltan: nov.diasFaltantes });
ok(cerca(nov.costoXRP?.costo, 30000000) && cerca(nov.costoXRP?.margen, 50), "Muestra el costo de XRP aparte (margen 50%)", nov.costoXRP);
ok(cerca(nov.costoMercaderia, 60000000 * (1 - pond.margen)), "El costo de XRP no entra en la cuenta", nov.costoMercaderia);

const dic = resultadoMes({ ...base, anio: 2026, mes: 12, ventas });
const netaEstimada = 1000000 * pond.factorNeto;
ok(cerca(dic.ventasNetas, 2000000 + netaEstimada), "Diciembre: neta real del día 1 + neta estimada del día 2 (fila vieja)", dic.ventasNetas);
ok(dic.diasConVenta === 2 && dic.diasFaltantes.join(",") === "3,4,5,6", "Diciembre: 2 días cargados, faltan del 3 al 6", dic.diasFaltantes);
ok(cerca(dic.proyeccion?.ventasNetas, ((2000000 + netaEstimada) / 2) * 31), "La proyección usa el promedio de la neta por día", dic.proyeccion);
ok(cerca(dic.costoXRP?.costo, 1000000) && cerca(dic.costoXRP?.ventasNetas, 2000000), "Costo XRP solo de las ventas que lo traen", dic.costoXRP);

const parcial = resultadoMes({ ...base, anio: 2026, mes: 12, ventas: [{ fecha: "2026-12-01", venta_total: 6000000, tipo: "periodo", hasta: "2026-12-03" }] });
ok(parcial.diasConVenta === 3 && parcial.diasFaltantes.join(",") === "4,5,6" && parcial.proyeccion !== null, "Período del 01/12 al 03/12 a mitad de mes: 3 días, proyecta", parcial.diasFaltantes);
ok(parcial.costoXRP === null && cerca(parcial.ventasNetas, 6000000 * pond.factorNeto), "Sin neta ni costo: estima con los rubros y no muestra costo XRP");

const viejo = resultadoMes({ ...base, anio: 2026, mes: 12, ventas: [{ fecha: "2026-12-01", venta_total: 1000000 }] });
ok(cerca(viejo.ventasNetas, 1000000 * pond.factorNeto) && cerca(viejo.gananciaBruta, 1000000 * pond.factorBruta), "Filas viejas (rendición): igual que antes");

console.log(`\n${fallos === 0 ? "TODO OK" : `${fallos} FALLA(S)`}`);
process.exit(fallos === 0 ? 0 : 1);
