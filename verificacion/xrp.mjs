/*
 * Verificación en navegador real de la importación del reporte "Ventas Diarias" de XRP
 * (SPEC-xrp-ventas-diarias.md) sobre el banco /login/preview-xrp (base en memoria, sin Supabase).
 *
 * Sube los archivos de verificacion/fixtures por el botón de la pantalla, como lo haría el usuario.
 *
 * Uso:
 *   1) npm run dev              (en otra terminal)
 *   2) npm run verificar:xrp
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const URL_BASE = process.env.URL_BASE || "http://localhost:3000";
const URL = `${URL_BASE}/login/preview-xrp`;
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(AQUI, "capturas");
const FIX = (n) => path.join(AQUI, "fixtures", n);
const NAVEGADORES = [
  process.env.NAVEGADOR,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

const results = [];
const check = (id, desc, ok, detail) => results.push({ id, desc, ok: !!ok, detail: detail === undefined ? "" : String(detail) });
const plata = (n) => "$" + Math.round(n).toLocaleString("es-AR");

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
  const pausa = (ms = 300, p = page) => p.waitForTimeout(ms);
  const captura = (p, nombre) => p.screenshot({ path: path.join(OUT, nombre), fullPage: true, caret: "initial" });
  const subir = async (archivos, p = page) => {
    await p.locator('input[type="file"]').setInputFiles(archivos);
    await pausa(600, p);
  };
  const estados = async (p = page) =>
    p.locator('[data-test="fila-xrp"]').evaluateAll((filas) => filas.map((f) => `${f.querySelector("td").innerText.split("\n")[0].trim()}:${f.dataset.estado}`));
  const rent = async (clave, campo, p = page) => texto(`rent-${clave}`, p).then(async () => (await t(`rent-${clave}`, p).locator(`[data-test="${campo}"]`).innerText()).trim());

  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-test="total-ventas"]');
  await pausa(800);

  // Estado inicial: rendiciones viejas del 10/11, 11/11 y 02/12.
  check("X0", "Arranca con 3 días y $4.000.000", (await texto("dias-cargados")) === "3" && (await texto("total-ventas")) === plata(4000000), `${await texto("dias-cargados")} / ${await texto("total-ventas")}`);

  // 1 y 5: un archivo de un mes, uno de un día (XML), uno de un día (HTML) y uno que abarca dos meses.
  await subir([FIX("ventas-diarias-mes.xls"), FIX("ventas-diarias-dia.xls"), FIX("ventas-diarias-html.xls"), FIX("ventas-diarias-dos-meses.xls")]);
  const fechas = await t("preview-fecha").allInnerTexts();
  check("X1", "Vista previa: el mes como período, y los dos días", fechas.length === 3 && /01\/11 al 30\/11\/2026/.test(fechas[0]) && /período/.test(fechas[0]) && /01\/12\/2026/.test(fechas[1]) && /03\/12\/2026/.test(fechas[2]), JSON.stringify(fechas));
  const brutas = await t("preview-bruta").allInnerTexts();
  check("X2", "Vista previa: venta con IVA de cada archivo", brutas.join("|") === [70200000, 2340000, 1150000].map((n) => `Venta con IVA: ${plata(n)}`).join("|"), brutas.join(" | "));
  const aviso = (await page.locator("text=No se pudieron procesar").count()) > 0 ? await page.locator("text=No se pudieron procesar").innerText() : "";
  check("X3", "El de dos meses se rechaza con su nombre y el motivo, y el resto sigue", /ventas-diarias-dos-meses\.xls/.test(aviso) && /más de un mes/.test(aviso), aviso);
  await captura(page, "xrp-desktop-vista-previa.png");

  await page.getByRole("button", { name: "Confirmar e importar" }).click();
  await pausa(600);
  const e1 = await estados();
  check(
    "X4",
    "Tabla: el período tapa los días 10 y 11 de noviembre (no se borran)",
    e1.includes("01/11 al 30/11/2026período:usada") || e1.some((s) => s.startsWith("01/11 al 30/11/2026") && s.endsWith(":usada")),
    e1.join(", "),
  );
  check("X5", "Los días 10/11 y 11/11 quedan marcados dentro del período", e1.filter((s) => /^1[01]\/11\/2026:dentro-de-periodo$/.test(s)).length === 2, e1.join(", "));
  const total = 70200000 + 2340000 + 1150000 + 2000000;
  check("X6", "Total de ventas sin dobles conteos", (await texto("total-ventas")) === plata(total), `${await texto("total-ventas")} (esperado ${plata(total)})`);
  check("X7", "Días cargados: 30 de noviembre + 3 de diciembre", (await texto("dias-cargados")) === "33", await texto("dias-cargados"));
  check("X8", "Rentabilidad noviembre: venta del período y 30/30 días", (await rent("2026-11", "rent-bruta")) === plata(70200000) && (await rent("2026-11", "rent-dias")) === "30/30", `${await rent("2026-11", "rent-bruta")} ${await rent("2026-11", "rent-dias")}`);
  check("X9", "Rentabilidad noviembre: usa la neta real y muestra el margen de XRP", (await rent("2026-11", "rent-neta")) === plata(60000000) && (await rent("2026-11", "rent-margen-xrp")) === "50.0%", `${await rent("2026-11", "rent-neta")} ${await rent("2026-11", "rent-margen-xrp")}`);
  check("X10", "Rentabilidad diciembre: 3 de 6 días", (await rent("2026-12", "rent-dias")) === "3/6", await rent("2026-12", "rent-dias"));
  await captura(page, "xrp-desktop-importado.png");

  // 7: volver a subir el mes pide confirmación y no duplica.
  await subir([FIX("ventas-diarias-mes.xls")]);
  await page.getByRole("button", { name: "Confirmar e importar" }).click();
  await pausa(400);
  const pide = (await page.locator("text=¿Reemplazarlos?").count()) > 0;
  check("X11", "Subir de nuevo el mismo mes pide confirmación", pide);
  if (pide) {
    await page.getByRole("button", { name: /Confirmar|Aceptar|Sí/ }).last().click();
    await pausa(500);
  }
  const periodos = (await estados()).filter((s) => s.startsWith("01/11 al"));
  check("X12", "Después de reemplazar hay un solo período de noviembre", periodos.length === 1, periodos.join(", "));
  check("X13", "El total no cambia", (await texto("total-ventas")) === plata(total), await texto("total-ventas"));

  // 6: eliminar el período hace volver a contar los días sueltos.
  const filaPeriodo = page.locator('[data-test="fila-xrp"]', { hasText: "01/11 al 30/11/2026" });
  await filaPeriodo.locator('button[title="Eliminar"]').click();
  await pausa(500);
  const e2 = await estados();
  check("X14", "Sin el período, los días 10/11 y 11/11 vuelven a contar", e2.filter((s) => /^1[01]\/11\/2026:usada$/.test(s)).length === 2, e2.join(", "));
  check("X15", "Rentabilidad noviembre vuelve a 2 días", (await rent("2026-11", "rent-dias")) === "2/30", await rent("2026-11", "rent-dias"));

  // 11: celular.
  const movil = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const pm = await movil.newPage();
  pm.on("pageerror", (e) => errores.push(String(e)));
  await pm.goto(URL, { waitUntil: "domcontentloaded" });
  await pm.waitForSelector('[data-test="total-ventas"]');
  await pausa(600, pm);
  await subir([FIX("ventas-diarias-mes.xls"), FIX("ventas-diarias-dia.xls")], pm);
  const anchoPrevia = await pm.evaluate(() => document.documentElement.scrollWidth);
  await captura(pm, "xrp-movil-vista-previa.png");
  await pm.getByRole("button", { name: "Confirmar e importar" }).click();
  await pausa(600, pm);
  const anchoTabla = await pm.evaluate(() => document.documentElement.scrollWidth);
  await captura(pm, "xrp-movil-importado.png");
  check("X16", "Celular 375 px: la página no desborda (vista previa y tabla)", anchoPrevia <= 375 && anchoTabla <= 375, `${anchoPrevia} / ${anchoTabla}`);
  await movil.close();

  check("X0b", "Sin errores en la consola", errores.length === 0, errores.slice(0, 3).join(" | "));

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
