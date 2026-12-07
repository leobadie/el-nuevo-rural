/* Lectura del reporte "Ventas Diarias" de XRP (SPEC-xrp-ventas-diarias.md, requisitos 1 a 4).
 *
 * Es XML de Excel. Se lee con expresiones regulares y no con DOMParser para que también corra en
 * Node, en las pruebas. Sin imports de valores. */

import type { RendicionXRP } from "./xrp";

type Registro = { fecha: string; tipo?: string | null; hasta?: string | null };

const tipoDe = (v: Registro): "dia" | "periodo" => (v.tipo === "periodo" ? "periodo" : "dia");
/** "01/12/2026", o "01/11 al 30/11/2026" si es un período. */
export function rangoXRP(v: Registro): string {
  const [y, m, d] = v.fecha.split("-");
  if (tipoDe(v) !== "periodo" || !v.hasta) return `${d}/${m}/${y}`;
  const [hy, hm, hd] = v.hasta.split("-");
  return `${d}/${m} al ${hd}/${hm}/${hy}`;
}

/** Un registro se identifica por (fecha, tipo): el día 1 y el período que empieza el 1 conviven. */
export const claveXRP = (v: Registro) => `${v.fecha}|${tipoDe(v)}`;

/**
 * Qué hace la importación con lo que ya está cargado (SPEC-xrp-ventas-diarias 7 y 10).
 * - rendiciones: van sin las columnas nuevas, para que se sigan importando aunque falte la 040.
 * - reportes: Ventas Diarias, con tipo y hasta.
 * - reemplazados: los cargados con la misma (fecha, tipo).
 * - superpuestos: períodos viejos que se cruzan con un período nuevo; se borran después de guardar.
 * Los días sueltos que caen dentro de un período nuevo no se tocan: el período los tapa en las cuentas.
 */
export function planImportacionXRP<E extends Registro & { id: string }>(existentes: E[], preview: RendicionXRP[]) {
  const nuevas = new Set(preview.map(claveXRP));
  const periodosNuevos = preview.filter((p) => tipoDe(p) === "periodo");
  const reemplazados = existentes.filter((v) => nuevas.has(claveXRP(v)));
  const superpuestos = existentes.filter(
    (v) =>
      tipoDe(v) === "periodo" &&
      !nuevas.has(claveXRP(v)) &&
      periodosNuevos.some((p) => p.fecha <= (v.hasta ?? v.fecha) && v.fecha <= (p.hasta ?? p.fecha)),
  );
  const rendiciones = preview.filter((p) => !p.tipo);
  const reportes = preview.filter((p) => p.tipo).map((p) => ({ ...p, tipo: tipoDe(p), hasta: tipoDe(p) === "periodo" ? (p.hasta ?? null) : null }));
  return { nuevas, reemplazados, superpuestos, rendiciones, reportes };
}

/** ¿El texto es un reporte "Ventas Diarias" (y no una rendición)? */
export function esReporteVentasDiarias(texto: string): boolean {
  return /Ventas Diarias/i.test(texto) && /Vta\.\s*Bruta/i.test(texto) && /Desde:/i.test(texto);
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function textoCelda(xml: string): string {
  return xml
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => ENTIDADES[n] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

/** XRP también exporta el mismo reporte como HTML con extensión .xls (tablas anidadas, encabezado
 * con <th> sueltos). Cada tabla, cuerpo o fila corta una fila; cada <td>/<th> es una celda. */
function filasHTML(html: string): string[][] {
  return html
    .replace(/<\/?(table|tbody|thead|tr)\b[^>]*>/gi, "\u0001")
    .split("\u0001")
    .map((seg) =>
      seg
        .split(/<t[dh]\b[^>]*>/i)
        .slice(1)
        .map((c) => textoCelda(c.replace(/<\/t[dh]>[\s\S]*$/i, ""))),
    )
    .filter((f) => f.some((c) => c !== ""));
}

function filas(xml: string): string[][] {
  if (!/<Row\b/i.test(xml)) return filasHTML(xml);
  const out: string[][] = [];
  for (const row of xml.matchAll(/<Row\b[^>]*>([\s\S]*?)<\/Row>/gi)) {
    const celdas: string[] = [];
    for (const cell of row[1].matchAll(/<Cell\b([^>]*)>([\s\S]*?)<\/Cell>|<Cell\b([^>]*)\/>/gi)) {
      const attrs = cell[1] ?? cell[3] ?? "";
      const idx = attrs.match(/ss:Index="(\d+)"/i);
      if (idx) while (celdas.length < Number(idx[1]) - 1) celdas.push("");
      celdas.push(cell[2] !== undefined ? textoCelda(cell[2]) : "");
    }
    out.push(celdas);
  }
  return out;
}

/** "29,793,029.34" → 29793029.34 (XRP usa coma de miles y punto decimal). */
function importe(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

const iso = (d: string, m: string, y: string) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;

const normal = (s: string) => s.toLowerCase().replace(/\s+/g, "");

export function parseVentasDiariasXRP(xml: string): RendicionXRP {
  const tabla = filas(xml);

  let empresa: string | null = null;
  let desde = "";
  let hasta = "";
  for (const f of tabla) {
    const c0 = f[0] ?? "";
    if (/^Empresa:/i.test(c0)) empresa = c0.replace(/^Empresa:/i, "").trim() || null;
    if (/^Desde:/i.test(c0)) {
      const texto = f.join(" ");
      const m = texto.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*al\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
      if (m) {
        desde = iso(m[1], m[2], m[3]);
        hasta = iso(m[4], m[5], m[6]);
      }
    }
  }
  if (!desde || !hasta) throw new Error("No se encontró el período (Desde … al …) en el reporte.");
  if (hasta < desde) throw new Error("El período del reporte está al revés.");
  if (desde.slice(0, 7) !== hasta.slice(0, 7)) {
    throw new Error(`El reporte abarca más de un mes (${desde} al ${hasta}). Exportá un mes por vez.`);
  }

  const encabezado = tabla.find((f) => f.some((c) => normal(c) === "vta.bruta"));
  if (!encabezado) throw new Error("No se encontró la columna Vta.Bruta en el reporte.");
  const col = (nombre: string) => encabezado.findIndex((c) => normal(c) === nombre);
  const iBruta = col("vta.bruta");
  const iNeta = col("vta.neta");
  const iCosto = col("costoneto");

  const totales = tabla.find((f) => /^Totales/i.test(f[0] ?? ""));
  if (!totales) throw new Error("No se encontró la fila Totales en el reporte.");
  const bruta = importe(totales[iBruta]);
  if (bruta === null) throw new Error("No se pudo leer la venta bruta de la fila Totales.");

  const unDia = desde === hasta;
  return {
    fecha: desde,
    empresa,
    venta_total: bruta,
    cobro_total: null,
    venta_por_medio: {},
    cobro_por_medio: {},
    tipo: unDia ? "dia" : "periodo",
    hasta: unDia ? null : hasta,
    venta_neta: iNeta >= 0 ? importe(totales[iNeta]) : null,
    costo_neto: iCosto >= 0 ? importe(totales[iCosto]) : null,
  };
}
