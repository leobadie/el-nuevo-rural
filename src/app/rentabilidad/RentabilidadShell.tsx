"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid,
} from "recharts";
import { fmtMoney } from "@/lib/cheques/calculos";
import { hoyISO } from "@/lib/fechas";
import { aNumero } from "@/lib/precios/calculos";
import { costoPersonalDelMes } from "@/lib/rentabilidad/calculos";
import {
  NOMBRE_CLASE, mesesParaEvolucion, ponderados, problemaRubros, resultadoMes,
  type ClaseEgreso, type ConfigRentabilidad, type ResultadoMes, type Rubro,
} from "@/lib/rentabilidad/resultado";
import { PURPLE, RENT_PIE_COLORS, thStyle, tdStyle } from "@/lib/rentabilidad/estilos";
import { createClient } from "@/lib/supabase/client";
import type { Colaborador, ParametrosEmpleados, RegistroAsistencia } from "@/lib/empleados/types";
import type { GastoFijo, Movimiento, VentaXRP } from "@/lib/ingresos-egresos/types";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

const ROJO = "#922B21";
const VERDE = "#1E7B34";

const pct = (n: number) => `${n.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const numTxt = (n: number) => String(n).replace(".", ",");
/** Plata con el signo menos adelante: −$1.000 y no $-1.000. */
const plata = (n: number) => (Math.round(n) < 0 ? `−${fmtMoney(-n)}` : fmtMoney(n));

type GuardarConfig = (config: ConfigRentabilidad) => Promise<string | null>;

async function guardarEnSupabase(config: ConfigRentabilidad): Promise<string | null> {
  const supabase = createClient();
  const { error } = await supabase.from("config_rentabilidad").upsert({
    id: true,
    rubros: config.rubros,
    palabras_dueno: config.palabrasDueno,
    actualizado_el: new Date().toISOString(),
  });
  return error ? `No se pudo guardar: ${error.message}` : null;
}

interface FilaRubro {
  nombre: string;
  participacion: string;
  iva: string;
  margen: string;
}

const aFila = (r: Rubro): FilaRubro => ({ nombre: r.nombre, participacion: numTxt(r.participacion), iva: numTxt(r.iva), margen: numTxt(r.margen) });
const aRubro = (f: FilaRubro): Rubro => ({ nombre: f.nombre.trim(), participacion: aNumero(f.participacion), iva: aNumero(f.iva), margen: aNumero(f.margen) });

export default function RentabilidadShell({
  movimientos,
  ventasXRP,
  colaboradores,
  registros,
  parametros,
  gastosFijos = [],
  config: configInicial,
  guardable = false,
  guardarConfig = guardarEnSupabase,
  hoy: hoyProp,
  corteRegistros = null,
}: {
  /** Desde cuándo cuentan los registros de caja (SPEC-corte-registros.md). null = todo. */
  corteRegistros?: string | null;
  movimientos: Movimiento[];
  ventasXRP: VentaXRP[];
  colaboradores: Colaborador[];
  registros: RegistroAsistencia[];
  parametros: ParametrosEmpleados;
  gastosFijos?: GastoFijo[];
  config: ConfigRentabilidad;
  /** false si la migración 039 no está aplicada: se puede probar pero no guardar. */
  guardable?: boolean;
  /** Inyectable para el banco de pruebas. Devuelve un mensaje de error o null. */
  guardarConfig?: GuardarConfig;
  /** "AAAA-MM-DD". Inyectable para el banco de pruebas; por defecto, hoy en hora local. */
  hoy?: string;
}) {
  const hoy = hoyProp ?? hoyISO();
  const [tab, setTab] = useState("resultado");
  const [mesSel, setMesSel] = useState({ anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) });
  const [config, setConfig] = useState<ConfigRentabilidad>(configInicial);

  const calcular = useMemo(
    () => (anio: number, mes: number) =>
      resultadoMes({
        anio,
        mes,
        movimientos,
        ventas: ventasXRP,
        gastosFijos,
        costoPersonal: costoPersonalDelMes(colaboradores, registros, parametros, anio, mes),
        config,
        hoy,
      }),
    [movimientos, ventasXRP, gastosFijos, colaboradores, registros, parametros, config, hoy],
  );

  const r = useMemo(() => calcular(mesSel.anio, mesSel.mes), [calcular, mesSel]);

  const evolucion = useMemo(() => {
    const primero = [
      corteRegistros,
      ...movimientos.map((m) => m.fecha),
      ...ventasXRP.map((v) => v.fecha),
    ].filter(Boolean).sort()[0] ?? null;
    const desde = corteRegistros ?? primero;
    return mesesParaEvolucion(desde, hoy).map(({ anio, mes }) => ({
      anio,
      mes,
      label: `${MESES_CORTOS[mes - 1]} ${anio}`,
      r: calcular(anio, mes),
    }));
  }, [calcular, corteRegistros, movimientos, ventasXRP, hoy]);

  const nombreMes = `${MESES[mesSel.mes - 1]} ${mesSel.anio}`;

  return (
    <div style={{ fontFamily: "Arial, sans-serif", maxWidth: 1200, margin: "0 auto", padding: 16, color: "#1A1A2E", background: "white", minHeight: "100vh", width: "100%", boxSizing: "border-box", minWidth: 0 }}>
      <div
        style={{
          background: PURPLE,
          color: "white",
          padding: "16px 20px",
          borderRadius: 10,
          marginBottom: 16,
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ width: 46, height: 46, borderRadius: 12, flexShrink: 0, overflow: "hidden", boxShadow: "0 2px 6px rgba(0,0,0,0.25)" }}>
          <Image src="/logo.jpg" alt="Logo El Nuevo Rural" width={46} height={46} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
        <div style={{ flex: 1, minWidth: 140 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: 0.3 }}>EL NUEVO RURAL</h1>
          <p style={{ margin: "2px 0 0", fontSize: 13, opacity: 0.85 }}>Rentabilidad</p>
        </div>
        <nav style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
          {[
            ["/ingresos-egresos", "Ingresos y Egresos"],
            ["/empleados", "Empleados"],
            ["/precios", "Precios"],
            ["/", "← Volver"],
          ].map(([href, label]) => (
            <Link key={href} href={href} style={{ color: "white", fontSize: 13, fontWeight: 700, opacity: 0.9 }}>
              {label}
            </Link>
          ))}
        </nav>
      </div>

      {corteRegistros && (
        <p style={{ fontSize: 12, color: "#5D4300", background: "#FFF8E1", border: "1px solid #F3D27A", borderRadius: 8, padding: "8px 12px", margin: "0 0 14px" }} data-test="aviso-corte-rentabilidad">
          Los ingresos y egresos se cuentan desde el <strong>{new Date(corteRegistros).toLocaleDateString("es-AR")}</strong>, como
          en Ingresos y Egresos. Lo cargado antes sigue guardado.
        </p>
      )}

      <div style={{ display: "flex", gap: 2, marginBottom: 16, borderBottom: "1px solid #ddd", overflowX: "auto" }}>
        {[
          ["resultado", "Resultado del mes"],
          ["evolucion", "Evolución"],
          ["margenes", "Márgenes"],
          ["detalle", "Detalle"],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            data-test={`tab-${key}`}
            style={{
              border: "none",
              background: "transparent",
              padding: "10px 12px",
              fontSize: 13,
              fontWeight: 700,
              whiteSpace: "nowrap",
              color: tab === key ? PURPLE : "#888",
              borderBottom: tab === key ? `2px solid ${PURPLE}` : "2px solid transparent",
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {(tab === "resultado" || tab === "detalle") && (
        <SelectorMes mesSel={mesSel} onChange={setMesSel} hoy={hoy} />
      )}

      {tab === "resultado" && <ResultadoVista r={r} nombreMes={nombreMes} />}
      {tab === "evolucion" && <EvolucionVista filas={evolucion} />}
      {tab === "margenes" && (
        <MargenesVista
          config={config}
          guardable={guardable}
          onAplicar={async (c) => {
            if (guardable) {
              const err = await guardarConfig(c);
              if (err) return err;
            }
            setConfig(c);
            return null;
          }}
        />
      )}
      {tab === "detalle" && <DetalleVista r={r} nombreMes={nombreMes} />}
    </div>
  );
}

const inputStyle: CSSProperties = {
  padding: "6px 8px",
  borderRadius: 6,
  border: "1px solid #ccc",
  fontSize: 13,
  color: "#1A1A2E",
  background: "white",
  boxSizing: "border-box",
};

const caja: CSSProperties = { background: "#fff", border: "1px solid #e0e0e0", borderRadius: 10, padding: "14px 16px", minWidth: 0 };

function SelectorMes({ mesSel, onChange, hoy }: { mesSel: { anio: number; mes: number }; onChange: (m: { anio: number; mes: number }) => void; hoy: string }) {
  const mover = (d: number) => {
    let mes = mesSel.mes + d;
    let anio = mesSel.anio;
    if (mes < 1) { mes = 12; anio--; }
    if (mes > 12) { mes = 1; anio++; }
    onChange({ anio, mes });
  };
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
      <button onClick={() => mover(-1)} style={{ ...inputStyle, cursor: "pointer", fontWeight: 700 }} aria-label="Mes anterior" data-test="mes-anterior">‹</button>
      <select value={mesSel.mes} onChange={(e) => onChange({ ...mesSel, mes: parseInt(e.target.value, 10) })} style={inputStyle} data-test="mes">
        {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <input
        type="number"
        value={mesSel.anio}
        onChange={(e) => onChange({ ...mesSel, anio: parseInt(e.target.value, 10) || Number(hoy.slice(0, 4)) })}
        style={{ ...inputStyle, width: 80 }}
        data-test="anio"
      />
      <button onClick={() => mover(1)} style={{ ...inputStyle, cursor: "pointer", fontWeight: 700 }} aria-label="Mes siguiente" data-test="mes-siguiente">›</button>
    </div>
  );
}

function Kpi({ titulo, valor, sub, fondo, test }: { titulo: string; valor: string; sub?: string; fondo: string; test: string }) {
  return (
    <div style={{ background: fondo, color: "white", borderRadius: 8, padding: "12px 12px", minWidth: 0 }} data-test={test}>
      <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.9, letterSpacing: 0.3 }}>{titulo}</div>
      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }} data-test={`${test}-valor`}>{valor}</div>
      {sub && <div style={{ fontSize: 11, opacity: 0.9, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function listaDias(dias: number[]): string {
  if (dias.length <= 12) return dias.join(", ");
  return `${dias.slice(0, 12).join(", ")} y ${dias.length - 12} más`;
}

function ResultadoVista({ r, nombreMes }: { r: ResultadoMes; nombreMes: string }) {
  const gastosTotales = r.sueldos + r.gastosFijos + r.otrosGastos;
  const filas: { label: string; valor: number; tipo: "suma" | "resta" | "total" | "info"; test: string; nota?: string }[] = [
    { label: "Ventas con IVA (rendiciones XRP)", valor: r.ventasBrutas, tipo: "info", test: "er-ventas-brutas" },
    { label: "IVA incluido en las ventas", valor: -r.ivaVentas, tipo: "resta", test: "er-iva" },
    { label: "Ventas netas", valor: r.ventasNetas, tipo: "total", test: "er-ventas-netas" },
    { label: "Costo de la mercadería (por margen de rubro)", valor: -r.costoMercaderia, tipo: "resta", test: "er-costo" },
    { label: `Ganancia bruta (${pct(r.margenBruto)})`, valor: r.gananciaBruta, tipo: "total", test: "er-bruta" },
    { label: "Sueldos (según Empleados)", valor: -r.sueldos, tipo: "resta", test: "er-sueldos" },
    { label: "Gastos fijos (alquiler, luz…)", valor: -r.gastosFijos, tipo: "resta", test: "er-fijos" },
    { label: "Otros gastos (Movimientos)", valor: -r.otrosGastos, tipo: "resta", test: "er-otros" },
  ];
  if (r.otrosIngresos) filas.push({ label: "Otros ingresos", valor: r.otrosIngresos, tipo: "suma", test: "er-otros-ingresos" });

  const queda = r.ganancia - r.retirosDueno;

  return (
    <div>
      {r.sinVentas ? (
        <div style={{ background: "#FDEDEC", border: "1px solid #F5B7B1", color: "#78281F", borderRadius: 8, padding: "12px 14px", marginBottom: 14, fontSize: 13 }} data-test="aviso-sin-ventas">
          <strong>Faltan cargar las ventas de {nombreMes}.</strong> Sin ventas no se puede saber la ganancia: abajo ves los
          gastos del mes y cuánto hay que vender para cubrirlos.{" "}
          <Link href="/ingresos-egresos?tab=ventasxrp" style={{ color: "#78281F", fontWeight: 700 }}>Cargar rendiciones XRP →</Link>
        </div>
      ) : r.diasFaltantes.length > 0 ? (
        <div style={{ background: "#FFF8E1", border: "1px solid #F3D27A", color: "#5D4300", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 13 }} data-test="aviso-dias-faltantes">
          Ventas cargadas: <strong>{r.diasConVenta} de {r.diasTranscurridos} días</strong>. Faltan los días {listaDias(r.diasFaltantes)}.
          Hasta que estén, la ganancia sale más baja que la real.{" "}
          <Link href="/ingresos-egresos?tab=ventasxrp" style={{ color: "#5D4300", fontWeight: 700 }}>Cargar →</Link>
        </div>
      ) : r.diasTranscurridos > 0 ? (
        <p style={{ fontSize: 12, color: VERDE, margin: "0 0 14px" }} data-test="aviso-dias-completos">
          ✓ Ventas cargadas de los {r.diasTranscurridos} días.
        </p>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 16 }}>
        <Kpi titulo="VENTAS NETAS (SIN IVA)" valor={fmtMoney(r.ventasNetas)} sub={`${fmtMoney(r.ventasBrutas)} con IVA`} fondo={VERDE} test="kpi-ventas" />
        <Kpi titulo="GANANCIA BRUTA" valor={fmtMoney(r.gananciaBruta)} sub={`${pct(r.margenBruto)} de margen`} fondo="#1F4E78" test="kpi-bruta" />
        <Kpi titulo="GASTOS DEL MES" valor={fmtMoney(gastosTotales)} sub="sueldos + fijos + otros" fondo="#8C0000" test="kpi-gastos" />
        {r.proyeccion ? (
          <Kpi
            titulo={`${r.proyeccion.ganancia >= 0 ? "GANANCIA" : "PÉRDIDA"} PROYECTADA DEL MES (${pct(r.proyeccion.margenNeto)})`}
            valor={plata(r.proyeccion.ganancia)}
            sub={`con lo cargado hasta ahora: ${plata(r.ganancia)}`}
            fondo={r.proyeccion.ganancia >= 0 ? PURPLE : ROJO}
            test="kpi-ganancia"
          />
        ) : (
          <Kpi
            titulo={r.sinVentas ? "GANANCIA DEL NEGOCIO" : r.ganancia >= 0 ? `GANANCIA DEL NEGOCIO (${pct(r.margenNeto)})` : `PÉRDIDA (${pct(r.margenNeto)})`}
            valor={r.sinVentas ? "Sin ventas" : plata(r.ganancia)}
            sub={r.sinVentas ? "cargá las rendiciones" : "sobre ventas netas"}
            fondo={r.sinVentas ? "#7F8C8D" : r.ganancia >= 0 ? PURPLE : ROJO}
            test="kpi-ganancia"
          />
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14, marginBottom: 16 }}>
        <div style={caja}>
          <div style={{ fontSize: 13, fontWeight: 700, color: PURPLE, marginBottom: 8 }}>Estado de resultados — {nombreMes}</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }} data-test="estado-resultados">
            <tbody>
              {filas.map((f) => (
                <tr key={f.test} style={{ borderTop: f.tipo === "total" ? "1px solid #ccc" : "1px solid #f0f0f0", background: f.tipo === "total" ? "#F4ECF7" : "white" }}>
                  <td style={{ ...tdStyle, fontWeight: f.tipo === "total" ? 700 : 400, paddingLeft: f.tipo === "resta" || f.tipo === "suma" ? 16 : 8 }}>
                    {f.tipo === "resta" ? "− " : f.tipo === "suma" ? "+ " : ""}{f.label}
                  </td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap", fontWeight: f.tipo === "total" ? 700 : 400, color: f.tipo === "resta" ? "#8C0000" : "#1A1A2E" }} data-test={f.test}>
                    {fmtMoney(Math.abs(f.valor))}
                  </td>
                </tr>
              ))}
              <tr style={{ borderTop: "2px solid #1A1A2E", background: r.sinVentas ? "#F2F3F4" : r.ganancia >= 0 ? "#E8F8EE" : "#FDEDEC" }}>
                <td style={{ ...tdStyle, fontWeight: 800 }}>
                  = {r.sinVentas ? "Resultado (faltan ventas)" : r.ganancia >= 0 ? "Ganancia del negocio" : "Pérdida del negocio"}
                </td>
                <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap", fontWeight: 800, color: r.ganancia >= 0 ? VERDE : ROJO }} data-test="er-ganancia">
                  {plata(r.ganancia)}
                </td>
              </tr>
            </tbody>
          </table>
          {r.proyeccion && (
            <p style={{ fontSize: 12, color: "#444", margin: "10px 0 0", lineHeight: 1.5 }} data-test="nota-proyeccion">
              Hay ventas cargadas de {r.diasConVenta} días, pero los sueldos y gastos fijos son del mes entero ({new Date(Number(r.clave.slice(0, 4)), Number(r.clave.slice(5, 7)), 0).getDate()} días). Con el promedio de esos días ({fmtMoney(r.ventasBrutas / r.diasConVenta)} por
              día con IVA), el mes completo vendería {fmtMoney(r.proyeccion.ventasBrutas)} y dejaría{" "}
              <strong style={{ color: r.proyeccion.ganancia >= 0 ? VERDE : ROJO }} data-test="proyeccion-ganancia">{plata(r.proyeccion.ganancia)}</strong>.
            </p>
          )}
          {r.costoXRP && (
            <p style={{ fontSize: 12, color: "#444", margin: "10px 0 0", lineHeight: 1.5 }} data-test="nota-costo-xrp">
              XRP informa un costo de <strong>{fmtMoney(r.costoXRP.costo)}</strong> para {fmtMoney(r.costoXRP.ventasNetas)} de venta
              neta: un margen de <strong data-test="margen-xrp">{r.costoXRP.margen.toFixed(1).replace(".", ",")}%</strong>. La cuenta usa el
              margen de los rubros ({r.margenBruto.toFixed(1).replace(".", ",")}%), porque los costos cargados en XRP pueden estar
              desactualizados. Si el de XRP te parece real, ajustá los márgenes en la pestaña Márgenes.
            </p>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <div style={caja} data-test="equilibrio">
            <div style={{ fontSize: 13, fontWeight: 700, color: PURPLE, marginBottom: 6 }}>Punto de equilibrio</div>
            {r.equilibrioMensual === null ? (
              <p style={{ fontSize: 13, margin: 0 }}>Con margen 0% no hay venta que cubra los gastos. Revisá los márgenes.</p>
            ) : (
              <>
                <p style={{ fontSize: 13, margin: 0 }}>
                  Para no perder plata este mes hay que vender <strong data-test="equilibrio-mensual">{fmtMoney(r.equilibrioMensual)}</strong> con
                  IVA, unos <strong data-test="equilibrio-diario">{fmtMoney(r.equilibrioDiario)}</strong> por día.
                </p>
                {!r.sinVentas && r.diasFaltantes.length === 0 && (
                  <p style={{ fontSize: 12, margin: "6px 0 0", color: r.ventasBrutas >= r.equilibrioMensual ? VERDE : ROJO }}>
                    {r.ventasBrutas >= r.equilibrioMensual
                      ? `Vendiste ${fmtMoney(r.ventasBrutas - r.equilibrioMensual)} por encima del equilibrio.`
                      : `Faltaron ${fmtMoney(r.equilibrioMensual - r.ventasBrutas)} de venta para cubrir los gastos.`}
                  </p>
                )}
              </>
            )}
          </div>

          <div style={caja} data-test="retiros">
            <div style={{ fontSize: 13, fontWeight: 700, color: PURPLE, marginBottom: 6 }}>Tus retiros</div>
            {r.retirosDueno === 0 ? (
              <p style={{ fontSize: 13, margin: 0 }}>No hay retiros tuyos en Retiro de Caja este mes.</p>
            ) : (
              <p style={{ fontSize: 13, margin: 0 }}>
                Retiraste <strong data-test="retiros-dueno">{fmtMoney(r.retirosDueno)}</strong>.{" "}
                {r.sinVentas ? (
                  "Cuando estén las ventas vas a ver si salieron de la ganancia."
                ) : queda >= 0 ? (
                  <>La ganancia fue {fmtMoney(r.ganancia)}: quedan <strong style={{ color: VERDE }}>{fmtMoney(queda)}</strong> en el negocio.</>
                ) : (
                  <>Retiraste <strong style={{ color: ROJO }}>{fmtMoney(-queda)}</strong> más de lo que ganó el negocio.</>
                )}
              </p>
            )}
            <p style={{ fontSize: 11, color: "#666", margin: "6px 0 0" }}>
              Los retiros no son gasto: son ganancia que sacás. Tu sueldo cargado en Empleados ya se restó en Sueldos.
              {r.adelantos > 0 && ` Los adelantos a empleados (${fmtMoney(r.adelantos)}) no se restan de nuevo: ya están en el sueldo.`}
            </p>
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
        <div style={caja}>
          <div style={{ fontSize: 13, fontWeight: 700, color: PURPLE, marginBottom: 8 }}>En qué se va la plata</div>
          {r.gastosPorConcepto.length === 0 ? (
            <div style={{ fontSize: 12, color: "#888", padding: "30px 0", textAlign: "center" }}>Sin gastos este mes.</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={r.gastosPorConcepto} dataKey="total" nameKey="concepto" cx="50%" cy="50%" outerRadius={80} isAnimationActive={false}>
                  {r.gastosPorConcepto.map((_, i) => (
                    <Cell key={i} fill={RENT_PIE_COLORS[i % RENT_PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => fmtMoney(v as number)} contentStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
        <div style={{ overflowX: "auto", border: "1px solid #ddd", borderRadius: 8, alignSelf: "start", minWidth: 0 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }} data-test="tabla-gastos">
            <thead>
              <tr>
                <th style={thStyle}>Concepto</th>
                <th style={{ ...thStyle, textAlign: "right" }}>Monto</th>
                <th style={{ ...thStyle, textAlign: "right" }}>% gastos</th>
                <th style={{ ...thStyle, textAlign: "right" }}>% ventas</th>
              </tr>
            </thead>
            <tbody>
              {r.gastosPorConcepto.map((g, i) => (
                <tr key={g.concepto} style={{ background: i % 2 === 1 ? "#F4ECF7" : "white", borderTop: "1px solid #eee" }}>
                  <td style={{ ...tdStyle, fontWeight: 700 }}>
                    <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: RENT_PIE_COLORS[i % RENT_PIE_COLORS.length], marginRight: 6 }} />
                    {g.concepto}
                  </td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoney(g.total)}</td>
                  <td style={{ ...tdStyle, textAlign: "right" }}>{gastosTotales > 0 ? pct((g.total / gastosTotales) * 100) : "—"}</td>
                  <td style={{ ...tdStyle, textAlign: "right" }}>{r.ventasNetas > 0 ? pct((g.total / r.ventasNetas) * 100) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p style={{ fontSize: 11, color: "#777", marginTop: 14, lineHeight: 1.5 }}>
        Cómo se calcula: todo sin IVA. El costo de la mercadería se estima con el margen de cada rubro (pestaña Márgenes), no
        con los pagos a proveedores. Los gastos se toman con IVA, sin descontar el crédito fiscal. Los sueldos son los de
        Empleados, sin cargas sociales: si hay empleados registrados, el costo real es mayor. Cada egreso y cómo se contó
        está en la pestaña Detalle.
      </p>
    </div>
  );
}

function EvolucionVista({ filas }: { filas: { anio: number; mes: number; label: string; r: ResultadoMes }[] }) {
  const datos = filas.map((f) => ({
    label: f.label,
    ventas: Math.round(f.r.ventasNetas),
    ganancia: f.r.sinVentas ? 0 : Math.round(f.r.ganancia),
  }));
  return (
    <div>
      <div style={{ ...caja, marginBottom: 16 }}>
        {filas.length === 0 ? (
          <div style={{ fontSize: 12, color: "#888", padding: "30px 0", textAlign: "center" }}>Todavía no hay datos.</div>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={datos} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eee" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => (Math.abs(v) >= 1000000 ? `${Math.round(v / 1000000)}M` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : v)} width={44} />
              <Tooltip formatter={(v) => fmtMoney(v as number)} labelStyle={{ fontSize: 12 }} contentStyle={{ fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="ventas" name="Ventas netas" fill={VERDE} isAnimationActive={false} radius={[4, 4, 0, 0]} />
              <Bar dataKey="ganancia" name="Ganancia" fill={PURPLE} isAnimationActive={false} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div style={{ overflowX: "auto", border: "1px solid #ddd", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }} data-test="tabla-evolucion">
          <thead>
            <tr>
              <th style={thStyle}>Mes</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Ventas netas</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Ganancia bruta</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Gastos</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Ganancia</th>
              <th style={{ ...thStyle, textAlign: "right" }}>%</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Tus retiros</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Días con venta</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr>
                <td colSpan={8} style={{ ...tdStyle, textAlign: "center", color: "#888", padding: 24 }}>Todavía no hay datos.</td>
              </tr>
            )}
            {[...filas].reverse().map((f, i) => {
              const r = f.r;
              const gastos = r.sueldos + r.gastosFijos + r.otrosGastos;
              return (
                <tr key={r.clave} style={{ background: i % 2 === 1 ? "#F4ECF7" : "white", borderTop: "1px solid #eee" }} data-test={`evo-${r.clave}`}>
                  <td style={{ ...tdStyle, fontWeight: 700, whiteSpace: "nowrap" }}>{f.label}</td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>{r.sinVentas ? "—" : fmtMoney(r.ventasNetas)}</td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>{r.sinVentas ? "—" : fmtMoney(r.gananciaBruta)}</td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoney(gastos)}</td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap", fontWeight: 700, color: r.sinVentas ? "#888" : r.ganancia >= 0 ? PURPLE : ROJO }} data-test={`evo-${r.clave}-ganancia`}>
                    {r.sinVentas ? "sin ventas" : plata(r.ganancia)}
                    {r.proyeccion && (
                      <div style={{ fontSize: 11, fontWeight: 400, color: "#666" }}>proyectado: {plata(r.proyeccion.ganancia)}</div>
                    )}
                  </td>
                  <td style={{ ...tdStyle, textAlign: "right" }}>{r.sinVentas ? "—" : pct(r.margenNeto)}</td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoney(r.retirosDueno)}</td>
                  <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap", color: r.diasFaltantes.length > 0 ? "#B9770E" : VERDE }}>
                    {r.diasConVenta}/{r.diasTranscurridos}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 11, color: "#777", marginTop: 10 }}>
        Un mes sin ventas cargadas se muestra como &quot;sin ventas&quot; y no como pérdida. Si faltan días (columna naranja), la
        ganancia de ese mes sale más baja que la real.
      </p>
    </div>
  );
}

function MargenesVista({
  config,
  guardable,
  onAplicar,
}: {
  config: ConfigRentabilidad;
  guardable: boolean;
  onAplicar: (c: ConfigRentabilidad) => Promise<string | null>;
}) {
  const [filas, setFilas] = useState<FilaRubro[]>(() => config.rubros.map(aFila));
  const [palabras, setPalabras] = useState(config.palabrasDueno);
  const [estado, setEstado] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);

  const rubros = filas.map(aRubro);
  const problema = problemaRubros(rubros);
  const suma = rubros.reduce((s, r) => s + (Number.isFinite(r.participacion) ? r.participacion : 0), 0);
  const pond = problema ? null : ponderados(rubros);

  const cambiar = (i: number, campo: keyof FilaRubro, valor: string) => {
    setEstado(null);
    setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, [campo]: valor } : f)));
  };

  async function guardar() {
    if (problema) {
      setEstado({ tipo: "error", texto: problema });
      return;
    }
    setGuardando(true);
    const err = await onAplicar({ rubros, palabrasDueno: palabras.trim() });
    setGuardando(false);
    setEstado(
      err
        ? { tipo: "error", texto: err }
        : { tipo: "ok", texto: guardable ? "Guardado. Los números ya usan estos márgenes." : "Aplicado solo en esta pantalla: se pierde al recargar." },
    );
  }

  const celda: CSSProperties = { ...tdStyle, padding: "6px 3px", whiteSpace: "nowrap" };
  const cab: CSSProperties = { ...thStyle, padding: "8px 4px", fontSize: 11 };
  return (
    <div style={{ maxWidth: 820 }}>
      {!guardable && (
        <p style={{ fontSize: 12, color: "#5D4300", background: "#FFF8E1", border: "1px solid #F3D27A", borderRadius: 8, padding: "8px 12px", margin: "0 0 14px" }} data-test="aviso-migracion">
          Para guardar los márgenes falta aplicar en Supabase la migración <strong>039_rentabilidad_config.sql</strong>. Mientras
          tanto se usan estos valores de entrada y podés probar otros, pero se pierden al recargar.
        </p>
      )}
      <p style={{ fontSize: 13, color: "#444", marginTop: 0 }}>
        La ganancia bruta se estima con el margen de cada rubro: qué parte de la venta es de ese rubro y cuánto le ganás sobre
        el precio sin IVA. Es lo mismo que pensás en la calculadora de Precios (&quot;ganarle el 30%&quot;). Si no sabés el % de venta de
        cada rubro, una estimación alcanza: el resultado se mueve poco.
      </p>

      <div style={{ overflowX: "auto", border: "1px solid #ddd", borderRadius: 8, marginBottom: 10 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }} data-test="tabla-rubros">
          <thead>
            <tr>
              <th style={cab}>Rubro</th>
              <th style={cab}>% venta</th>
              <th style={cab}>IVA</th>
              <th style={cab}>Margen</th>
              <th style={cab}></th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, i) => (
              <tr key={i} style={{ borderTop: "1px solid #eee" }}>
                <td style={celda}>
                  <input value={f.nombre} onChange={(e) => cambiar(i, "nombre", e.target.value)} style={{ ...inputStyle, width: "100%", minWidth: 96 }} data-test={`rubro-${i}-nombre`} aria-label="Nombre del rubro" />
                </td>
                <td style={celda}>
                  <input value={f.participacion} onChange={(e) => cambiar(i, "participacion", e.target.value)} inputMode="decimal" style={{ ...inputStyle, width: 46, padding: "6px 4px" }} data-test={`rubro-${i}-participacion`} aria-label="% de la venta" /> %
                </td>
                <td style={celda}>
                  <select value={f.iva} onChange={(e) => cambiar(i, "iva", e.target.value)} style={{ ...inputStyle, padding: "6px 2px" }} data-test={`rubro-${i}-iva`} aria-label="IVA">
                    <option value="10,5">10,5%</option>
                    <option value="21">21%</option>
                  </select>
                </td>
                <td style={celda}>
                  <input value={f.margen} onChange={(e) => cambiar(i, "margen", e.target.value)} inputMode="decimal" style={{ ...inputStyle, width: 46, padding: "6px 4px" }} data-test={`rubro-${i}-margen`} aria-label="Margen" /> %
                </td>
                <td style={celda}>
                  <button
                    onClick={() => { setEstado(null); setFilas((fs) => fs.filter((_, j) => j !== i)); }}
                    disabled={filas.length <= 1}
                    style={{ border: "none", background: "transparent", color: ROJO, cursor: filas.length <= 1 ? "default" : "pointer", fontSize: 16, opacity: filas.length <= 1 ? 0.3 : 1 }}
                    aria-label={`Quitar ${f.nombre}`}
                    data-test={`rubro-${i}-quitar`}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <button
          onClick={() => { setEstado(null); setFilas((fs) => [...fs, { nombre: "", participacion: "0", iva: "21", margen: "25" }]); }}
          style={{ ...inputStyle, cursor: "pointer", fontWeight: 700, color: PURPLE }}
          data-test="agregar-rubro"
        >
          + Agregar rubro
        </button>
        <span style={{ fontSize: 13, color: Math.abs(suma - 100) < 0.001 ? VERDE : ROJO, fontWeight: 700 }} data-test="suma-participacion">
          Suman {suma.toLocaleString("es-AR", { maximumFractionDigits: 2 })}%
        </span>
        {pond && (
          <span style={{ fontSize: 13, color: "#1A1A2E" }} data-test="margen-ponderado">
            Margen promedio: <strong>{pct(pond.margen * 100)}</strong> · IVA promedio {pct(pond.iva * 100)}
          </span>
        )}
      </div>

      <div style={{ ...caja, marginBottom: 14 }}>
        <label style={{ fontSize: 13, fontWeight: 700, color: PURPLE, display: "block", marginBottom: 4 }} htmlFor="palabras-dueno">
          Palabras que marcan un retiro tuyo
        </label>
        <input id="palabras-dueno" value={palabras} onChange={(e) => { setEstado(null); setPalabras(e.target.value); }} style={{ ...inputStyle, width: "100%", maxWidth: 360 }} data-test="palabras-dueno" />
        <p style={{ fontSize: 11, color: "#666", margin: "6px 0 0" }}>
          Separadas por coma. Un &quot;Retiro de Caja&quot; cuya descripción tenga alguna de estas palabras cuenta como retiro tuyo (no
          es gasto). Los que dicen ADELANTO o RETIRO + nombre son adelantos a empleados.
        </p>
      </div>

      <button
        onClick={guardar}
        disabled={guardando}
        style={{ background: PURPLE, color: "white", border: "none", borderRadius: 6, padding: "10px 18px", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: guardando ? 0.6 : 1 }}
        data-test="guardar-margenes"
      >
        {guardando ? "Guardando…" : guardable ? "Guardar márgenes" : "Aplicar sin guardar"}
      </button>
      {estado && (
        <p style={{ fontSize: 13, marginTop: 10, color: estado.tipo === "ok" ? VERDE : ROJO, fontWeight: 700 }} data-test="estado-margenes">
          {estado.texto}
        </p>
      )}
    </div>
  );
}

const COLOR_CLASE: Record<ClaseEgreso, string> = {
  gasto: "#8C0000",
  mercaderia: "#1F4E78",
  caja: "#7F8C8D",
  sueldo: "#1E7B34",
  adelanto: "#1E7B34",
  dueno: PURPLE,
};

function DetalleVista({ r, nombreMes }: { r: ResultadoMes; nombreMes: string }) {
  const [filtro, setFiltro] = useState<ClaseEgreso | "todas">("todas");
  const clases = Object.keys(NOMBRE_CLASE) as ClaseEgreso[];
  const totales = clases.map((c) => ({
    clase: c,
    n: r.egresos.filter((l) => l.clase === c).length,
    total: r.egresos.filter((l) => l.clase === c).reduce((s, l) => s + l.monto, 0),
  })).filter((t) => t.n > 0);
  const visibles = filtro === "todas" ? r.egresos : r.egresos.filter((l) => l.clase === filtro);
  const sinAclarar = r.egresos.filter((l) => l.sinAclarar).length;

  return (
    <div>
      <p style={{ fontSize: 13, color: "#444", marginTop: 0 }}>
        Cada egreso de Movimientos de {nombreMes} y cómo se contó. Solo los marcados <strong>Gasto</strong> se restan en
        &quot;Otros gastos&quot;; el resto ya está en otro lado o no es gasto.
      </p>
      {sinAclarar > 0 && (
        <p style={{ fontSize: 12, color: "#5D4300", background: "#FFF8E1", border: "1px solid #F3D27A", borderRadius: 8, padding: "8px 12px" }} data-test="aviso-sin-aclarar">
          Hay {sinAclarar} &quot;Retiro de Caja&quot; sin aclarar a quién (por ejemplo &quot;RETIRO DE CAJA&quot;): se cuentan como gasto. Si eran
          tuyos o adelantos, poné el nombre en la descripción y se clasifican solos.
        </p>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        <button onClick={() => setFiltro("todas")} style={{ ...inputStyle, cursor: "pointer", fontWeight: 700, background: filtro === "todas" ? "#1A1A2E" : "white", color: filtro === "todas" ? "white" : "#1A1A2E" }} data-test="filtro-todas">
          Todos ({r.egresos.length})
        </button>
        {totales.map((t) => (
          <button
            key={t.clase}
            onClick={() => setFiltro(t.clase)}
            style={{ ...inputStyle, cursor: "pointer", fontWeight: 700, borderColor: COLOR_CLASE[t.clase], background: filtro === t.clase ? COLOR_CLASE[t.clase] : "white", color: filtro === t.clase ? "white" : COLOR_CLASE[t.clase] }}
            data-test={`filtro-${t.clase}`}
          >
            {NOMBRE_CLASE[t.clase]}: {fmtMoney(t.total)} ({t.n})
          </button>
        ))}
      </div>

      <div style={{ overflowX: "auto", border: "1px solid #ddd", borderRadius: 8, marginBottom: 18 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }} data-test="tabla-detalle">
          <thead>
            <tr>
              <th style={thStyle}>Fecha</th>
              <th style={thStyle}>Descripción</th>
              <th style={thStyle}>Categoría</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Monto</th>
              <th style={thStyle}>Cómo cuenta</th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 && (
              <tr>
                <td colSpan={5} style={{ ...tdStyle, textAlign: "center", color: "#888", padding: 24 }}>Sin egresos este mes.</td>
              </tr>
            )}
            {visibles.map((l, i) => (
              <tr key={i} style={{ background: i % 2 === 1 ? "#FAFAFA" : "white", borderTop: "1px solid #eee" }}>
                <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{l.fecha.slice(8, 10)}/{l.fecha.slice(5, 7)}</td>
                <td style={tdStyle}>{l.descripcion || "—"}</td>
                <td style={{ ...tdStyle, color: "#666" }}>{l.categoria || "sin categoría"}</td>
                <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoney(l.monto)}</td>
                <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                  <span style={{ color: COLOR_CLASE[l.clase], fontWeight: 700 }}>{NOMBRE_CLASE[l.clase]}</span>
                  {l.sinAclarar && <span style={{ color: "#B9770E", fontSize: 11 }}> · sin aclarar</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ fontSize: 13, fontWeight: 700, color: PURPLE, marginBottom: 6 }}>Gastos fijos</div>
      <div style={{ overflowX: "auto", border: "1px solid #ddd", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }} data-test="tabla-fijos">
          <thead>
            <tr>
              <th style={thStyle}>Gasto fijo</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Monto</th>
              <th style={thStyle}>Este mes</th>
            </tr>
          </thead>
          <tbody>
            {r.fijos.length === 0 && (
              <tr>
                <td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#888", padding: 24 }}>
                  No hay gastos fijos activos. Se cargan en Ingresos y Egresos → Gastos fijos.
                </td>
              </tr>
            )}
            {r.fijos.map((f, i) => (
              <tr key={i} style={{ borderTop: "1px solid #eee" }}>
                <td style={{ ...tdStyle, fontWeight: 700 }}>{f.descripcion}</td>
                <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>{fmtMoney(f.monto)}</td>
                <td style={{ ...tdStyle, color: f.como === "sumado" ? "#8C0000" : "#666" }}>
                  {f.como === "sumado" ? "Se suma como gasto" : "Ya está en Movimientos (no se suma dos veces)"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
