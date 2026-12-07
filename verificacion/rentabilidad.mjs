/*
 * Verificación en navegador real de Rentabilidad (SPEC-rentabilidad.md) sobre el banco
 * /login/preview-rentabilidad (datos de ejemplo, hoy = 06/12/2026, sin Supabase).
 *
 * Los números esperados salen de la fórmula del SPEC aplicada a los datos del banco, no de lo que
 * muestra la pantalla.
 *
 * Uso:
 *   1) npm run dev              (en otra terminal)
 *   2) npm run verificar:rentabilidad
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const URL_BASE = process.env.URL_BASE || "http://localhost:3000";
const URL = `${URL_BASE}/login/preview-rentabilidad`;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "capturas");
const NAVEGADORES = [
  process.env.NAVEGADOR,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

// Los factores de los rubros de entrada, de la misma fuente que usa la app.
const require = createRequire(import.meta.url);
const ts = require(path.join(process.cwd(), "node_modules", "typescript"));
const fuente = fs.readFileSync(path.join(process.cwd(), "src", "lib", "rentabilidad", "resultado.ts"), "utf8");
const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const modulo = { exports: {} };
new Function("exports", "module", "require", js)(modulo.exports, modulo, require);
const { CONFIG_DEFAULT, ponderados } = modulo.exports;

const plata = (n) => (Math.round(n) < 0 ? "−$" + Math.round(-n).toLocaleString("es-AR") : "$" + Math.round(n).toLocaleString("es-AR"));

const results = [];
const check = (id, desc, ok, detail) => results.push({ id, desc, ok: !!ok, detail: detail === undefined ? "" : String(detail) });

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: NAVEGADORES.find((p) => fs.existsSync(p)), headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errores.push(m.text()));

  const t = (sel, p = page) => p.locator(`[data-test="${sel}"]`);
  const texto = async (sel, p = page) => (await t(sel, p).first().innerText()).replace(/\s+/g, " ").trim();
  const pausa = (ms = 200, p = page) => p.waitForTimeout(ms);
  const captura = (p, nombre) => p.screenshot({ path: path.join(OUT, nombre), fullPage: true, caret: "initial" });
  const abrir = async (p, url) => {
    await p.goto(url, { waitUntil: "domcontentloaded" });
    await p.waitForSelector('[data-test="tab-resultado"]');
    await pausa(800, p);
  };

  const pd = ponderados(CONFIG_DEFAULT.rubros);
  const SUELDOS = 900000 + 1200000;

  await abrir(page, URL);

  // ---------- Diciembre: mes en curso, 5 de 6 días ----------
  const vbDic = 5 * 2420000;
  check("R1a", "Diciembre: ventas con IVA $12.100.000", (await texto("er-ventas-brutas")) === plata(vbDic), await texto("er-ventas-brutas"));
  check("R1b", "…ventas netas = ventas × factor neto de los rubros", (await texto("er-ventas-netas")) === plata(vbDic * pd.factorNeto), `${await texto("er-ventas-netas")} vs ${plata(vbDic * pd.factorNeto)}`);
  check("R1c", "…ganancia bruta = ventas × factor bruto", (await texto("er-bruta")) === plata(vbDic * pd.factorBruta), await texto("er-bruta"));
  check("R3a", "Avisa 5 de 6 días y que falta el 6", (await texto("aviso-dias-faltantes")).includes("5 de 6 días") && (await texto("aviso-dias-faltantes")).includes("Faltan los días 6."), await texto("aviso-dias-faltantes"));
  const fijosDic = 775000 + 1400000 + 40000 + 35000;
  const proyDic = (vbDic / 5) * 31 * pd.factorBruta - SUELDOS - fijosDic - 6000;
  check("R3b", "Mes en curso: el KPI muestra la ganancia proyectada a 31 días", (await texto("kpi-ganancia")).includes("PROYECTADA") && (await texto("kpi-ganancia-valor")) === plata(proyDic), `${await texto("kpi-ganancia")} vs ${plata(proyDic)}`);
  check("R3c", "…y explica la proyección", (await texto("proyeccion-ganancia")) === plata(proyDic), await texto("nota-proyeccion"));
  check("R5a", "Diciembre sin luz cargada: suma los 4 gastos fijos", (await texto("er-fijos")) === plata(fijosDic), await texto("er-fijos"));
  const eqDic = (SUELDOS + fijosDic + 6000) / pd.factorBruta;
  check("R7a", "Punto de equilibrio mensual y diario", (await texto("equilibrio-mensual")) === plata(eqDic) && (await texto("equilibrio-diario")) === plata(eqDic / 31), `${await texto("equilibrio-mensual")} ${await texto("equilibrio-diario")}`);
  await captura(page, "rentabilidad-desktop-diciembre.png");

  // ---------- Noviembre: faltan 3 días, retiros, luz cargada ----------
  await t("mes-anterior").click();
  await pausa();
  const vbNov = 27 * 2420000;
  const otrosNov = 130500 + 20000 + 200000 + 10000 + 1350000;
  const fijosNov = 775000 + 40000 + 35000;
  const ganNov = vbNov * pd.factorBruta - SUELDOS - fijosNov - otrosNov;
  check("R3d", "Noviembre: faltan los días 10, 11 y 12", (await texto("aviso-dias-faltantes")).includes("27 de 30 días") && (await texto("aviso-dias-faltantes")).includes("10, 11, 12"), await texto("aviso-dias-faltantes"));
  check("R4a", "Otros gastos: seguro, combustible, retiro sin aclarar, afilado y luz (no proveedor, bebidas, cambio, adelantos ni dueño)", (await texto("er-otros")) === plata(otrosNov), `${await texto("er-otros")} vs ${plata(otrosNov)}`);
  check("R5b", "La luz ya está en Movimientos: no se suma el fijo de $1.400.000", (await texto("er-fijos")) === plata(fijosNov), await texto("er-fijos"));
  check("R1d", "Sueldos de Empleados $2.100.000", (await texto("er-sueldos")) === plata(SUELDOS), await texto("er-sueldos"));
  check("R1e", "Ganancia de noviembre con lo cargado", (await texto("er-ganancia")) === plata(ganNov), `${await texto("er-ganancia")} vs ${plata(ganNov)}`);
  check("R6a", "Retiros del dueño $300.000, aparte y con lo que queda", (await texto("retiros-dueno")) === "$300.000" && (await texto("retiros")).includes(plata(ganNov - 300000)), await texto("retiros"));
  check("R6b", "…aclara que los adelantos ya están en el sueldo", (await texto("retiros")).includes("adelantos a empleados ($300.000)"), await texto("retiros"));

  // Detalle de noviembre
  await t("tab-detalle").click();
  await pausa();
  check("R8a", "Detalle: retiro del dueño $300.000 (1)", (await texto("filtro-dueno")).includes("$300.000 (1)"), await texto("filtro-dueno"));
  check("R8b", "…mercadería: proveedor + bebidas $8.250.000 (2)", (await texto("filtro-mercaderia")).includes("$8.250.000 (2)"), await texto("filtro-mercaderia"));
  check("R8c", "…avisa el RETIRO DE CAJA sin aclarar", (await t("aviso-sin-aclarar").count()) === 1);
  check("R8d", "…la luz figura como ya cargada en Movimientos", (await texto("tabla-fijos")).includes("Ya está en Movimientos"), "");
  await t("filtro-gasto").click();
  await pausa();
  const filasGasto = await t("tabla-detalle").locator("tbody tr").count();
  check("R8e", "…filtrar por Gasto deja los 5 gastos", filasGasto === 5, filasGasto);
  await captura(page, "rentabilidad-desktop-detalle.png");

  // ---------- Octubre: completo ----------
  await t("tab-resultado").click();
  await t("mes-anterior").click();
  await pausa();
  const vbOct = 31 * 2420000;
  const ganOct = vbOct * pd.factorBruta - SUELDOS - (775000 + 1400000 + 40000 + 35000) - 130500;
  check("R3e", "Octubre completo: dice que están los 31 días y no proyecta", (await t("aviso-dias-completos").count()) === 1 && (await t("nota-proyeccion").count()) === 0, "");
  check("R1f", "Ganancia de octubre", (await texto("kpi-ganancia-valor")) === plata(ganOct) && (await texto("er-ganancia")) === plata(ganOct), `${await texto("kpi-ganancia-valor")} vs ${plata(ganOct)}`);

  // ---------- Septiembre: sin ventas ----------
  await t("mes-anterior").click();
  await pausa();
  check("R3f", "Septiembre sin ventas: no inventa una pérdida", (await t("aviso-sin-ventas").count()) === 1 && (await texto("kpi-ganancia-valor")) === "Sin ventas", await texto("kpi-ganancia"));

  // ---------- Evolución ----------
  await t("tab-evolucion").click();
  await pausa(600);
  check("R9a", "Evolución desde el corte: septiembre a diciembre", (await t("evo-2026-09").count()) === 1 && (await t("evo-2026-12").count()) === 1 && (await t("evo-2026-08").count()) === 0, "");
  check("R9b", "…septiembre 'sin ventas', octubre con su ganancia", (await texto("evo-2026-09-ganancia")) === "sin ventas" && (await texto("evo-2026-10-ganancia")) === plata(ganOct), `${await texto("evo-2026-09-ganancia")} | ${await texto("evo-2026-10-ganancia")}`);
  check("R9c", "…noviembre muestra lo cargado y lo proyectado", (await texto("evo-2026-11-ganancia")).includes(plata(ganNov)) && (await texto("evo-2026-11-ganancia")).includes("proyectado"), await texto("evo-2026-11-ganancia"));
  await captura(page, "rentabilidad-desktop-evolucion.png");

  // ---------- Márgenes ----------
  await t("tab-margenes").click();
  await pausa();
  check("R2a", "Márgenes: suman 100% y muestra el promedio", (await texto("suma-participacion")) === "Suman 100%" && (await texto("margen-ponderado")).includes(`${(pd.margen * 100).toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`), await texto("margen-ponderado"));
  await t("rubro-0-participacion").fill("20");
  await pausa();
  await t("guardar-margenes").click();
  await pausa(400);
  check("R2b", "Si suman 90 no guarda y dice cuánto falta", (await texto("suma-participacion")) === "Suman 90%" && (await texto("estado-margenes")).includes("falta repartir 10"), await texto("estado-margenes"));
  await t("rubro-0-participacion").fill("30");
  await t("rubro-3-margen").fill("30");
  await pausa();
  await t("guardar-margenes").click();
  await pausa(600);
  check("R10a", "Guarda (con la tabla aplicada)", (await texto("estado-margenes")).startsWith("Guardado"), await texto("estado-margenes"));
  const nuevos = CONFIG_DEFAULT.rubros.map((r, i) => (i === 3 ? { ...r, margen: 30 } : r));
  const pn = ponderados(nuevos);
  await captura(page, "rentabilidad-desktop-margenes.png");
  await t("tab-resultado").click();
  await pausa();
  // Sigue en septiembre: volver a octubre
  await t("mes-siguiente").click();
  await pausa();
  check("R2c", "Con el margen nuevo cambia la ganancia bruta de octubre", (await texto("er-bruta")) === plata(vbOct * pn.factorBruta), `${await texto("er-bruta")} vs ${plata(vbOct * pn.factorBruta)}`);

  // ---------- Sin migración y guardado fallido ----------
  const p2 = await ctx.newPage();
  p2.on("pageerror", (e) => errores.push(String(e)));
  await abrir(p2, `${URL}?sin-tabla=1`);
  await t("tab-margenes", p2).click();
  await pausa(200, p2);
  check("R10b", "Sin la migración 039: lo avisa y el botón dice 'Aplicar sin guardar'", (await t("aviso-migracion", p2).count()) === 1 && (await texto("guardar-margenes", p2)) === "Aplicar sin guardar", await texto("guardar-margenes", p2));
  await t("guardar-margenes", p2).click();
  await pausa(300, p2);
  check("R10c", "…aplicar avisa que se pierde al recargar", (await texto("estado-margenes", p2)).includes("se pierde al recargar"), await texto("estado-margenes", p2));
  await abrir(p2, `${URL}?falla-guardado=1`);
  await t("tab-margenes", p2).click();
  await t("guardar-margenes", p2).click();
  await pausa(500, p2);
  check("R10d", "Si el guardado falla muestra el error", (await texto("estado-margenes", p2)).includes("No se pudo guardar"), await texto("estado-margenes", p2));
  // ---------- Noviembre como período del reporte Ventas Diarias (SPEC-xrp-ventas-diarias 9) ----------
  await abrir(p2, `${URL}?con-periodo=1`);
  await t("mes-anterior", p2).click();
  await pausa(300, p2);
  check("RX1", "Período de noviembre: tapa los días sueltos y cubre el mes (sin aviso de días faltantes)", (await t("aviso-dias-faltantes", p2).count()) === 0, "");
  check("RX2", "…muestra el costo de XRP aparte con su margen (50,0%)", (await t("nota-costo-xrp", p2).count()) === 1 && (await texto("margen-xrp", p2)) === "50,0%", (await t("nota-costo-xrp", p2).count()) ? await texto("nota-costo-xrp", p2) : "sin nota");
  await captura(p2, "rentabilidad-desktop-periodo-xrp.png");
  await p2.close();

  // ---------- Celular ----------
  const movil = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pm = await movil.newPage();
  pm.on("pageerror", (e) => errores.push(String(e)));
  await abrir(pm, URL);
  const anchos = {};
  for (const tab of ["resultado", "evolucion", "margenes", "detalle"]) {
    await t(`tab-${tab}`, pm).click();
    await pausa(500, pm);
    anchos[tab] = await pm.evaluate(() => document.documentElement.scrollWidth);
    await captura(pm, `rentabilidad-movil-${tab}.png`);
  }
  check("R12a", "Celular 375 px: ninguna pestaña desborda la página", Object.values(anchos).every((w) => w <= 375), JSON.stringify(anchos));
  await movil.close();

  check("R0", "Sin errores en la consola", errores.length === 0, errores.slice(0, 3).join(" | "));

  let fallos = 0;
  for (const r of results) {
    console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.id}  ${r.desc}${r.detail ? `  → ${r.detail}` : ""}`);
    if (!r.ok) fallos++;
  }
  console.log(`\nCapturas en ${OUT}`);
  console.log(fallos === 0 ? `TODO OK (${results.length} checks)` : `${fallos} FALLA(S) de ${results.length}`);
  // El cierre del navegador puede tardar minutos en Windows: los resultados ya están impresos.
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
  process.exit(fallos === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
