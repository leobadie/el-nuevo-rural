/*
 * Estado de resultados del mes (SPEC-rentabilidad.md): cuánto gana el negocio, sin IVA.
 *
 * Ventas de XRP → ventas netas → − costo de mercadería por margen de rubro → ganancia bruta →
 * − sueldos − gastos fijos − otros gastos + otros ingresos → ganancia del negocio.
 *
 * Sin React ni Supabase y sin imports de valores, para probarlo suelto
 * (`npm run verificar:rentabilidad-calculos`). El costo de personal llega ya calculado.
 */

export interface Rubro {
  nombre: string;
  /** % de la venta total que es de este rubro (todos suman 100). */
  participacion: number;
  /** Alícuota de IVA en %: 10.5 o 21. */
  iva: number;
  /** Margen sobre la venta neta, en % (0 a <100). */
  margen: number;
}

export interface ConfigRentabilidad {
  rubros: Rubro[];
  /** Palabras que marcan un "Retiro de Caja" como retiro del dueño, separadas por coma. */
  palabrasDueno: string;
}

export const CONFIG_DEFAULT: ConfigRentabilidad = {
  rubros: [
    { nombre: "Carnicería", participacion: 30, iva: 10.5, margen: 28 },
    { nombre: "Pollería", participacion: 10, iva: 10.5, margen: 25 },
    { nombre: "Fiambrería y lácteos", participacion: 15, iva: 21, margen: 30 },
    { nombre: "Almacén, bebidas y limpieza", participacion: 40, iva: 21, margen: 22 },
    { nombre: "Verdulería y panadería", participacion: 5, iva: 21, margen: 35 },
  ],
  palabrasDueno: "LEO BADIE",
};

/** Lo mínimo de un movimiento que hace falta acá. */
export interface MovRent {
  fecha: string;
  categoria: string | null;
  descripcion: string | null;
  ingreso: number | string | null;
  egreso: number | string | null;
  gasto_fijo_id?: string | null;
}

export interface VentaRent {
  fecha: string;
  venta_total: number | string | null;
  /** 'periodo' = total de fecha a hasta (reporte Ventas Diarias de XRP). Sin tipo = un día. */
  tipo?: "dia" | "periodo" | null;
  hasta?: string | null;
  venta_neta?: number | string | null;
  costo_neto?: number | string | null;
}

export type EstadoVenta = "usada" | "dentro-de-periodo" | "periodo-superpuesto";

const esPeriodo = (v: VentaRent) => v.tipo === "periodo" && !!v.hasta && v.hasta >= v.fecha;

/** Último día que cubre una venta ("AAAA-MM-DD"). */
export function hastaVenta(v: VentaRent): string {
  return esPeriodo(v) ? (v.hasta as string) : v.fecha;
}

/**
 * Qué ventas cuentan, sin contar dos veces el mismo día (SPEC-xrp-ventas-diarias 6 y 7).
 * Un período tapa los días sueltos que caen adentro. Si dos períodos se superponen, cuenta el más
 * largo (y a igual largo, el que empieza antes). Devuelve un estado por venta, en el mismo orden.
 */
export function estadoVentas<V extends VentaRent>(ventas: V[]): EstadoVenta[] {
  const estados: EstadoVenta[] = ventas.map(() => "usada");
  const largo = (v: VentaRent) => Date.parse(hastaVenta(v)) - Date.parse(v.fecha);
  const periodos = ventas
    .map((v, i) => ({ v, i }))
    .filter(({ v }) => esPeriodo(v))
    .sort((a, b) => largo(b.v) - largo(a.v) || (a.v.fecha < b.v.fecha ? -1 : a.v.fecha > b.v.fecha ? 1 : 0));
  const aceptados: VentaRent[] = [];
  for (const { v, i } of periodos) {
    const choca = aceptados.some((a) => v.fecha <= hastaVenta(a) && a.fecha <= hastaVenta(v));
    if (choca) estados[i] = "periodo-superpuesto";
    else aceptados.push(v);
  }
  ventas.forEach((v, i) => {
    if (esPeriodo(v)) return;
    if (aceptados.some((a) => a.fecha <= v.fecha && v.fecha <= hastaVenta(a))) estados[i] = "dentro-de-periodo";
  });
  return estados;
}

export interface GastoFijoRent {
  id: string;
  descripcion: string;
  categoria: string;
  monto: number | string;
  activo: boolean;
}

export type ClaseEgreso = "gasto" | "mercaderia" | "caja" | "sueldo" | "adelanto" | "dueno";

export const NOMBRE_CLASE: Record<ClaseEgreso, string> = {
  gasto: "Gasto",
  mercaderia: "Mercadería (ya en el costo)",
  caja: "Movimiento de caja",
  sueldo: "Sueldo (sale de Empleados)",
  adelanto: "Adelanto (ya en el sueldo)",
  dueno: "Retiro del dueño",
};

const num = (v: number | string | null | undefined): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Mayúsculas sin acentos ni espacios de más, para comparar textos cargados a mano. */
export function normalizar(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

const CATS_MERCADERIA = ["PAGO A PROVEEDOR", "PANADERIA", "BEBIDAS", "VERDULERIA / CARNICERIA", "ARCOR"];
const CATS_CAJA = ["CAMBIO", "CIERRE DE CAJA", "RETIRO ADMIN", "VENTA / CAJA", "COBRO A CLIENTE"];

/** Cómo cuenta un egreso de Movimientos (SPEC 4). */
export function clasificarEgreso(
  m: Pick<MovRent, "categoria" | "descripcion">,
  palabrasDueno: string,
): { clase: ClaseEgreso; sinAclarar: boolean } {
  const cat = normalizar(m.categoria);
  if (CATS_MERCADERIA.includes(cat)) return { clase: "mercaderia", sinAclarar: false };
  if (CATS_CAJA.includes(cat)) return { clase: "caja", sinAclarar: false };
  if (cat === "SUELDOS") return { clase: "sueldo", sinAclarar: false };
  if (cat === "RETIRO DE CAJA") {
    const d = normalizar(m.descripcion);
    const palabras = palabrasDueno
      .split(",")
      .map(normalizar)
      .filter((p) => p.length > 0);
    if (palabras.some((p) => d.includes(p))) return { clase: "dueno", sinAclarar: false };
    if (d.includes("ADELANTO")) return { clase: "adelanto", sinAclarar: false };
    if (d === "RETIRO" || d.startsWith("RETIRO DE CAJA")) return { clase: "gasto", sinAclarar: true };
    if (/^RETIRO \S/.test(d)) return { clase: "adelanto", sinAclarar: false };
    return { clase: "gasto", sinAclarar: false };
  }
  return { clase: "gasto", sinAclarar: false };
}

/** null si los rubros sirven; si no, qué está mal (SPEC 2). */
export function problemaRubros(rubros: Rubro[]): string | null {
  if (rubros.length === 0) return "Cargá al menos un rubro.";
  for (const r of rubros) {
    if (!r.nombre.trim()) return "Cada rubro necesita un nombre.";
    if (!Number.isFinite(r.participacion) || r.participacion < 0) return `El % de venta de ${r.nombre} no es válido.`;
    if (!Number.isFinite(r.margen) || r.margen < 0 || r.margen >= 100) return `El margen de ${r.nombre} tiene que ir de 0 a menos de 100.`;
    if (!Number.isFinite(r.iva) || r.iva < 0 || r.iva > 50) return `El IVA de ${r.nombre} no es válido.`;
  }
  const suma = rubros.reduce((s, r) => s + r.participacion, 0);
  const dif = Math.round((100 - suma) * 100) / 100;
  if (Math.abs(dif) > 0.001) {
    return dif > 0
      ? `Los % de venta suman ${fmtNum(suma)}: falta repartir ${fmtNum(dif)}.`
      : `Los % de venta suman ${fmtNum(suma)}: sobran ${fmtNum(-dif)}.`;
  }
  return null;
}

function fmtNum(n: number): string {
  return (Math.round(n * 100) / 100).toLocaleString("es-AR", { maximumFractionDigits: 2 });
}

/**
 * De $1 de venta con IVA: cuánto es venta neta (factorNeto) y cuánto ganancia bruta (factorBruta).
 * margen = ganancia bruta ÷ venta neta (ponderado); iva = IVA promedio sobre la venta neta.
 */
export function ponderados(rubros: Rubro[]): { factorNeto: number; factorBruta: number; margen: number; iva: number } {
  const total = rubros.reduce((s, r) => s + r.participacion, 0);
  if (total <= 0) return { factorNeto: 0, factorBruta: 0, margen: 0, iva: 0 };
  let factorNeto = 0;
  let factorBruta = 0;
  for (const r of rubros) {
    const p = r.participacion / total;
    const neto = p / (1 + r.iva / 100);
    factorNeto += neto;
    factorBruta += neto * (r.margen / 100);
  }
  return {
    factorNeto,
    factorBruta,
    margen: factorNeto > 0 ? factorBruta / factorNeto : 0,
    iva: factorNeto > 0 ? 1 / factorNeto - 1 : 0,
  };
}

export function claveMes(anio: number, mes: number): string {
  return `${anio}-${String(mes).padStart(2, "0")}`;
}

export function diasDelMes(anio: number, mes: number): number {
  return new Date(anio, mes, 0).getDate();
}

/** Días del mes ya pasados, contando hoy (hoy en "AAAA-MM-DD", hora local). */
export function diasTranscurridos(anio: number, mes: number, hoy: string): number {
  const clave = claveMes(anio, mes);
  const claveHoy = hoy.slice(0, 7);
  if (clave < claveHoy) return diasDelMes(anio, mes);
  if (clave > claveHoy) return 0;
  return Number(hoy.slice(8, 10));
}

export interface LineaEgreso {
  fecha: string;
  descripcion: string;
  categoria: string;
  monto: number;
  clase: ClaseEgreso;
  sinAclarar: boolean;
}

export interface LineaFijo {
  descripcion: string;
  categoria: string;
  monto: number;
  /** "sumado": no había movimiento y se suma el monto del gasto fijo; "movimiento": ya está cargado. */
  como: "sumado" | "movimiento";
}

export interface ResultadoMes {
  clave: string;
  ventasBrutas: number;
  ivaVentas: number;
  ventasNetas: number;
  costoMercaderia: number;
  gananciaBruta: number;
  /** % de ganancia bruta sobre ventas netas. */
  margenBruto: number;
  sueldos: number;
  gastosFijos: number;
  otrosGastos: number;
  otrosIngresos: number;
  ganancia: number;
  /** % de ganancia sobre ventas netas (0 sin ventas). */
  margenNeto: number;
  retirosDueno: number;
  adelantos: number;
  diasConVenta: number;
  diasTranscurridos: number;
  diasFaltantes: number[];
  sinVentas: boolean;
  /**
   * Lo que informa XRP como costo de las ventas que lo traen (reporte Ventas Diarias). Es un dato
   * aparte: no entra en la cuenta. null si ninguna venta del mes trae costo.
   */
  costoXRP: { costo: number; ventasNetas: number; margen: number } | null;
  /**
   * Si faltan días de venta (mes en curso o días sin cargar): el mes completo con el promedio
   * diario de lo cargado, y los mismos gastos. null si están todos los días o no hay ventas.
   */
  proyeccion: { ventasBrutas: number; ventasNetas: number; ganancia: number; margenNeto: number } | null;
  /** Venta con IVA del mes que hace falta para no perder. null si el margen es 0. */
  equilibrioMensual: number | null;
  equilibrioDiario: number | null;
  egresos: LineaEgreso[];
  fijos: LineaFijo[];
  /** Para el gráfico: cada concepto que se restó, de mayor a menor. */
  gastosPorConcepto: { concepto: string; total: number }[];
}

export interface EntradaMes {
  anio: number;
  mes: number;
  movimientos: MovRent[];
  ventas: VentaRent[];
  gastosFijos: GastoFijoRent[];
  costoPersonal: number;
  config: ConfigRentabilidad;
  /** "AAAA-MM-DD" en hora local. */
  hoy: string;
}

/* Los montos salen con todos los decimales: se redondean una sola vez, al mostrarlos. Redondear
 * acá a centavos y después a pesos corre $1 cuando el valor cae en ,50. */

export function resultadoMes(e: EntradaMes): ResultadoMes {
  const clave = claveMes(e.anio, e.mes);
  const movsMes = e.movimientos.filter((m) => m.fecha?.startsWith(clave));
  const estados = estadoVentas(e.ventas);
  const ventasMes = e.ventas.filter((v, i) => estados[i] === "usada" && v.fecha?.startsWith(clave));

  // Ventas (SPEC 1 y 2). Si la venta trae la neta real (reporte Ventas Diarias), se usa esa; si
  // no, se estima el IVA con los rubros. La ganancia bruta es siempre neta × margen ponderado.
  const ventasBrutas = ventasMes.reduce((s, v) => s + num(v.venta_total), 0);
  const pond = ponderados(e.config.rubros);
  const netaDe = (v: VentaRent) =>
    v.venta_neta !== null && v.venta_neta !== undefined && v.venta_neta !== "" ? num(v.venta_neta) : num(v.venta_total) * pond.factorNeto;
  const ventasNetas = ventasMes.reduce((s, v) => s + netaDe(v), 0);
  const gananciaBruta = ventasNetas * pond.margen;
  const costoMercaderia = ventasNetas - gananciaBruta;

  const conCosto = ventasMes.filter((v) => v.costo_neto !== null && v.costo_neto !== undefined && v.costo_neto !== "");
  const netaConCosto = conCosto.reduce((s, v) => s + netaDe(v), 0);
  const costoInformado = conCosto.reduce((s, v) => s + num(v.costo_neto), 0);
  const costoXRP =
    conCosto.length > 0 && netaConCosto > 0
      ? { costo: costoInformado, ventasNetas: netaConCosto, margen: ((netaConCosto - costoInformado) / netaConCosto) * 100 }
      : null;

  // Días con ventas (SPEC 3). Un período cubre todos sus días.
  const transcurridos = diasTranscurridos(e.anio, e.mes, e.hoy);
  const diasCon = new Set<number>();
  for (const v of ventasMes) {
    if (num(v.venta_total) === 0) continue;
    const desde = Number(v.fecha.slice(8, 10));
    const fin = hastaVenta(v);
    const hasta = fin.startsWith(clave) ? Number(fin.slice(8, 10)) : diasDelMes(e.anio, e.mes);
    for (let d = desde; d <= hasta; d++) diasCon.add(d);
  }
  const diasFaltantes: number[] = [];
  for (let d = 1; d <= transcurridos; d++) if (!diasCon.has(d)) diasFaltantes.push(d);

  // Egresos de Movimientos (SPEC 4)
  const egresos: LineaEgreso[] = movsMes
    .filter((m) => num(m.egreso) > 0)
    .map((m) => {
      const c = clasificarEgreso(m, e.config.palabrasDueno);
      return {
        fecha: m.fecha,
        descripcion: m.descripcion ?? "",
        categoria: m.categoria ?? "",
        monto: num(m.egreso),
        clase: c.clase,
        sinAclarar: c.sinAclarar,
      };
    })
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const sumaClase = (c: ClaseEgreso) => egresos.filter((l) => l.clase === c).reduce((s, l) => s + l.monto, 0);
  const otrosGastos = sumaClase("gasto");
  const retirosDueno = sumaClase("dueno");
  const adelantos = sumaClase("adelanto");

  const otrosIngresos = movsMes
    .filter((m) => normalizar(m.categoria) === "OTRO INGRESO")
    .reduce((s, m) => s + num(m.ingreso), 0);

  // Gastos fijos (SPEC 5)
  const fijos: LineaFijo[] = e.gastosFijos
    .filter((f) => f.activo)
    .map((f) => {
      const desc = normalizar(f.descripcion);
      const cat = normalizar(f.categoria);
      const cargado = movsMes.some(
        (m) =>
          num(m.egreso) > 0 &&
          ((m.gasto_fijo_id && m.gasto_fijo_id === f.id) ||
            (normalizar(m.categoria) === cat && desc.length > 0 && normalizar(m.descripcion).includes(desc))),
      );
      return { descripcion: f.descripcion, categoria: f.categoria, monto: num(f.monto), como: cargado ? "movimiento" : "sumado" };
    });
  const gastosFijos = fijos.filter((f) => f.como === "sumado").reduce((s, f) => s + f.monto, 0);

  const sueldos = e.costoPersonal;
  const ganancia = gananciaBruta - sueldos - gastosFijos - otrosGastos + otrosIngresos;
  const sinVentas = ventasBrutas === 0;

  // Proyección del mes completo (SPEC 3)
  const totalDias = diasDelMes(e.anio, e.mes);
  let proyeccion: ResultadoMes["proyeccion"] = null;
  if (!sinVentas && diasCon.size > 0 && diasCon.size < totalDias) {
    const vb = (ventasBrutas / diasCon.size) * totalDias;
    const vn = (ventasNetas / diasCon.size) * totalDias;
    const g = vn * pond.margen - sueldos - gastosFijos - otrosGastos + otrosIngresos;
    proyeccion = { ventasBrutas: vb, ventasNetas: vn, ganancia: g, margenNeto: vn > 0 ? (g / vn) * 100 : 0 };
  }

  // Punto de equilibrio (SPEC 7)
  const costos = sueldos + gastosFijos + otrosGastos - otrosIngresos;
  const equilibrioMensual = pond.factorBruta > 0 ? Math.max(0, costos) / pond.factorBruta : null;
  const equilibrioDiario = equilibrioMensual === null ? null : equilibrioMensual / diasDelMes(e.anio, e.mes);

  // Para el gráfico
  const conceptos: Record<string, number> = {};
  if (sueldos > 0) conceptos["Sueldos"] = sueldos;
  for (const f of fijos) if (f.como === "sumado" && f.monto > 0) conceptos[f.descripcion] = (conceptos[f.descripcion] || 0) + f.monto;
  for (const l of egresos) if (l.clase === "gasto") {
    const k = l.categoria || "Sin categoría";
    conceptos[k] = (conceptos[k] || 0) + l.monto;
  }
  const gastosPorConcepto = Object.entries(conceptos)
    .map(([concepto, total]) => ({ concepto, total: total }))
    .sort((a, b) => b.total - a.total);

  return {
    clave,
    ventasBrutas: ventasBrutas,
    ivaVentas: ventasBrutas - ventasNetas,
    ventasNetas: ventasNetas,
    costoMercaderia: costoMercaderia,
    gananciaBruta: gananciaBruta,
    margenBruto: pond.margen * 100,
    sueldos: sueldos,
    gastosFijos: gastosFijos,
    otrosGastos: otrosGastos,
    otrosIngresos: otrosIngresos,
    ganancia: ganancia,
    margenNeto: ventasNetas > 0 ? (ganancia / ventasNetas) * 100 : 0,
    retirosDueno: retirosDueno,
    adelantos: adelantos,
    diasConVenta: diasCon.size,
    diasTranscurridos: transcurridos,
    diasFaltantes,
    sinVentas,
    costoXRP,
    proyeccion,
    equilibrioMensual: equilibrioMensual === null ? null : equilibrioMensual,
    equilibrioDiario: equilibrioDiario === null ? null : equilibrioDiario,
    egresos,
    fijos,
    gastosPorConcepto,
  };
}

/** Meses desde el del corte (o el primer dato) hasta el de hoy, de más viejo a más nuevo (SPEC 9). */
export function mesesParaEvolucion(desde: string | null, hoy: string): { anio: number; mes: number }[] {
  if (!desde) return [];
  let anio = Number(desde.slice(0, 4));
  let mes = Number(desde.slice(5, 7));
  const fin = hoy.slice(0, 7);
  const out: { anio: number; mes: number }[] = [];
  while (claveMes(anio, mes) <= fin && out.length < 120) {
    out.push({ anio, mes });
    mes++;
    if (mes > 12) {
      mes = 1;
      anio++;
    }
  }
  return out;
}

/** La configuración guardada, o la de entrada si falta o vino rota. */
export function configDesdeFila(fila: { rubros?: unknown; palabras_dueno?: unknown } | null | undefined): ConfigRentabilidad {
  if (!fila) return CONFIG_DEFAULT;
  const rubros = Array.isArray(fila.rubros)
    ? (fila.rubros as Record<string, unknown>[]).map((r) => ({
        nombre: String(r.nombre ?? ""),
        participacion: Number(r.participacion),
        iva: Number(r.iva),
        margen: Number(r.margen),
      }))
    : CONFIG_DEFAULT.rubros;
  const palabrasDueno = typeof fila.palabras_dueno === "string" ? fila.palabras_dueno : CONFIG_DEFAULT.palabrasDueno;
  const config = { rubros, palabrasDueno };
  return problemaRubros(config.rubros) ? { ...config, rubros: CONFIG_DEFAULT.rubros } : config;
}
