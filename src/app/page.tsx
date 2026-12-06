import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText, Wallet, Users, TrendingUp, Monitor, Landmark, Beef, Calculator, Image as ImageIcon, Store } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fmtMoney } from "@/lib/cheques/calculos";
import {
  buildKpisCheques,
  buildKpisMovs,
  countCategoriasEnRiesgo,
  countProveedoresEnRiesgo,
} from "@/lib/resumen-general/calculos";
import { costoPersonalDelMes } from "@/lib/rentabilidad/calculos";
import { resultadoMes } from "@/lib/rentabilidad/resultado";
import { leerConfigRentabilidad } from "@/lib/rentabilidad/servidor";
import { resumenMunicipalidad } from "@/lib/municipalidad/calculos";
import { hoyISO } from "@/lib/fechas";
import { aplicarCorte } from "@/lib/ingresos-egresos/corte";
import { leerCorteIE } from "@/lib/ingresos-egresos/corteServidor";
import { logout } from "./login/actions";
import type { Cheque, LimiteProveedor } from "@/lib/cheques/types";
import type { GastoFijo, LimiteCategoria, Movimiento, VentaXRP } from "@/lib/ingresos-egresos/types";
import type { Colaborador, ParametrosEmpleados, RegistroAsistencia } from "@/lib/empleados/types";
import type { CobroMunicipalidad, FacturaMunicipalidad, ImputacionCobro } from "@/lib/municipalidad/types";
import { traerTodo } from "@/lib/supabase/traerTodo";

const PARAMETROS_DEFAULT: ParametrosEmpleados = {
  horas_completa: 10.75,
  horas_media: 5.38,
  recargo_50: 0.5,
  recargo_100: 1.0,
};

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: perfil } = await supabase
    .from("usuarios")
    .select("nombre, rol, activo")
    .eq("id", user.id)
    .maybeSingle();

  const esAdmin = perfil?.rol === "admin";

  const [
    chequesRes,
    movsRes,
    limitesProveedoresRes,
    limitesCategoriasRes,
    colaboradoresRes,
    ventasXRPRes,
    registrosRes,
    parametrosRes,
    facturasMuniRes,
    cobrosMuniRes,
    imputacionesMuniRes,
    gastosFijosRes,
    configRent,
  ] = await Promise.all([
    esAdmin
      ? traerTodo<Cheque>((desde, hasta, conTotal) =>
          supabase
            .from("cheques")
            .select("*", { count: conTotal ? "exact" : undefined })
            .order("creado_el", { ascending: true })
            .order("id", { ascending: true })
            .range(desde, hasta),
        )
      : Promise.resolve({ data: [] as Cheque[] }),
    traerTodo<Movimiento>((desde, hasta, conTotal) =>
      supabase
        .from("movimientos")
        .select("*", { count: conTotal ? "exact" : undefined })
        .order("creado_el", { ascending: true })
        .order("id", { ascending: true })
        .range(desde, hasta),
    ),
    esAdmin ? supabase.from("limites_proveedores_cheques").select("*") : Promise.resolve({ data: [] as LimiteProveedor[] }),
    supabase.from("limites_categorias").select("*"),
    supabase.from("colaboradores").select("*"),
    esAdmin ? supabase.from("ventas_xrp").select("*") : Promise.resolve({ data: [] as VentaXRP[] }),
    esAdmin ? supabase.from("registros_asistencia").select("*") : Promise.resolve({ data: [] as RegistroAsistencia[] }),
    esAdmin ? supabase.from("parametros_empleados").select("*").maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("facturas_municipalidad").select("*"),
    supabase.from("cobros_municipalidad").select("*"),
    supabase.from("imputaciones_cobro_municipalidad").select("*"),
    esAdmin ? supabase.from("gastos_fijos").select("*") : Promise.resolve({ data: [] as GastoFijo[] }),
    esAdmin ? leerConfigRentabilidad(supabase) : Promise.resolve(null),
  ]);

  const cheques = (chequesRes.data ?? []) as Cheque[];
  // Mismo corte que Ingresos y Egresos: el inicio no puede mostrar otros números que la caja.
  const corte = await leerCorteIE(supabase);
  const caja = aplicarCorte(
    { movimientos: (movsRes.data ?? []) as Movimiento[], ventasXRP: (ventasXRPRes.data ?? []) as VentaXRP[], pedidos: [], entregas: [], imputaciones: [] },
    corte,
  ).visibles;
  const movs = caja.movimientos;
  const colaboradores = (colaboradoresRes.data ?? []) as Colaborador[];
  const ventasXRP = caja.ventasXRP;
  const registros = (registrosRes.data ?? []) as RegistroAsistencia[];
  const parametros = (parametrosRes.data as ParametrosEmpleados | null) ?? PARAMETROS_DEFAULT;
  const limitesProveedores = Object.fromEntries(
    ((limitesProveedoresRes.data ?? []) as LimiteProveedor[]).map((l) => [l.proveedor, l.limite]),
  );
  const limitesCategorias = Object.fromEntries(
    ((limitesCategoriasRes.data ?? []) as LimiteCategoria[]).map((l) => [l.categoria, l.limite]),
  );

  const kpisCheques = buildKpisCheques(cheques);
  const kpisMovs = buildKpisMovs(movs);
  const proveedoresEnRiesgo = countProveedoresEnRiesgo(cheques, limitesProveedores);
  const categoriasEnRiesgo = countCategoriasEnRiesgo(movs, limitesCategorias);
  const alertasTotal = kpisCheques.vencidoCant + proveedoresEnRiesgo + categoriasEnRiesgo;

  // Si la migración 018 todavía no se aplicó, las consultas vuelven sin datos y la tarjeta queda en cero.
  const muni = resumenMunicipalidad(
    (facturasMuniRes.data ?? []) as FacturaMunicipalidad[],
    (cobrosMuniRes.data ?? []) as CobroMunicipalidad[],
    (imputacionesMuniRes.data ?? []) as ImputacionCobro[],
    hoyISO(),
  );

  // Mismas cuentas que /rentabilidad (SPEC-rentabilidad.md), para el mes en curso.
  const hoyTxt = hoyISO();
  const anioHoy = Number(hoyTxt.slice(0, 4));
  const mesHoy = Number(hoyTxt.slice(5, 7));
  const datosMes =
    esAdmin && configRent
      ? resultadoMes({
          anio: anioHoy,
          mes: mesHoy,
          movimientos: movs,
          ventas: ventasXRP,
          gastosFijos: (gastosFijosRes.data ?? []) as GastoFijo[],
          costoPersonal: costoPersonalDelMes(colaboradores, registros, parametros, anioHoy, mesHoy),
          config: configRent.config,
          hoy: hoyTxt,
        })
      : null;

  return (
    <main className="flex flex-1 flex-col bg-gray-50">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <Image src="/logo.jpg" alt="Logo El Nuevo Rural" width={40} height={40} className="rounded-lg shadow-sm" />
          <h1 className="text-lg font-semibold text-gray-900">El Nuevo Rural</h1>
        </div>
        <form action={logout}>
          <button
            type="submit"
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 transition hover:bg-gray-100"
          >
            Cerrar sesión
          </button>
        </form>
      </header>

      <section className="flex-1 px-4 py-8">
        <div className="mx-auto w-full max-w-5xl" style={{ color: "#1A1A2E" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 20 }}>
            <div>
              <h2 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>
                Hola{perfil?.nombre ? `, ${perfil.nombre.split(" ")[0]}` : ""} 👋
              </h2>
              <p style={{ fontSize: 13, color: "#888", margin: "2px 0 0" }}>{user.email}</p>
            </div>
            {perfil ? (
              <span
                style={{
                  background: esAdmin ? "#F4ECF7" : "#EBF2FA",
                  color: esAdmin ? "#6C3483" : "#1F4E78",
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "6px 14px",
                  borderRadius: 20,
                }}
              >
                {esAdmin ? "Administrador" : "Encargado"}
                {!perfil.activo && " · Inactivo"}
              </span>
            ) : (
              <span style={{ background: "#FDEBD0", color: "#784212", fontSize: 12, fontWeight: 700, padding: "6px 14px", borderRadius: 20 }}>
                Sin perfil — pedile al admin que te cree uno
              </span>
            )}
          </div>

          {alertasTotal > 0 && (
            <div style={{ background: "#FADBD8", color: "#922B21", padding: "12px 16px", borderRadius: 8, marginBottom: 20, fontSize: 13, fontWeight: 700 }}>
              ⚠ Tenés {alertasTotal} cosa(s) para revisar:{" "}
              {[
                kpisCheques.vencidoCant > 0 ? `${kpisCheques.vencidoCant} cheque(s) vencido(s)` : null,
                proveedoresEnRiesgo > 0 ? `${proveedoresEnRiesgo} proveedor(es) de cheques pasados de límite` : null,
                categoriasEnRiesgo > 0 ? `${categoriasEnRiesgo} categoría(s) de gasto pasadas de límite` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 24 }}>
            {esAdmin && (
              <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #1F3864", borderRadius: 10, padding: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: "#1F3864", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <FileText size={17} color="white" />
                    </div>
                    <span style={{ fontWeight: 700, color: "#1F3864", fontSize: 15 }}>Cheques</span>
                  </div>
                  <Link href="/cheques" style={{ background: "#1F3864", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none" }}>
                    Ver módulo →
                  </Link>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div style={{ background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                    <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>PENDIENTE</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#1A1A2E" }}>{fmtMoney(kpisCheques.pendiente)}</div>
                  </div>
                  <div style={{ background: "#FADBD8", color: "#922B21", borderRadius: 8, padding: "10px" }}>
                    <div style={{ fontSize: 10, fontWeight: 700 }}>VENCIDO</div>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{fmtMoney(kpisCheques.vencido)}</div>
                  </div>
                  <div style={{ background: "#FDEBD0", color: "#784212", borderRadius: 8, padding: "10px" }}>
                    <div style={{ fontSize: 10, fontWeight: 700 }}>PRÓXIMO (7 días)</div>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{fmtMoney(kpisCheques.proximo)}</div>
                  </div>
                  <div style={{ background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                    <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>TOTAL EMITIDO</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#1A1A2E" }}>{fmtMoney(kpisCheques.total)}</div>
                  </div>
                </div>
              </div>
            )}

            <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #C00000", borderRadius: 10, padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#C00000", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Wallet size={17} color="white" />
                  </div>
                  <span style={{ fontWeight: 700, color: "#C00000", fontSize: 15 }}>Ingresos y Egresos</span>
                </div>
                <Link href="/ingresos-egresos" style={{ background: "#C00000", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none" }}>
                  Ver módulo →
                </Link>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div style={{ background: "#D5F5E3", color: "#145A32", borderRadius: 8, padding: "10px" }}>
                  <div style={{ fontSize: 10, fontWeight: 700 }}>ENTRÓ HOY</div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{fmtMoney(kpisMovs.ingresosHoy)}</div>
                </div>
                <div style={{ background: "#FADBD8", color: "#922B21", borderRadius: 8, padding: "10px" }}>
                  <div style={{ fontSize: 10, fontWeight: 700 }}>SALIÓ HOY</div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{fmtMoney(kpisMovs.egresosHoy)}</div>
                </div>
                <div style={{ gridColumn: "span 2", background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                  <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>SALDO DE CAJA (histórico)</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: "#1F4E78" }}>{fmtMoney(kpisMovs.saldo)}</div>
                </div>
              </div>
            </div>

            <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #1E7B34", borderRadius: 10, padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#1E7B34", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Users size={17} color="white" />
                  </div>
                  <span style={{ fontWeight: 700, color: "#1E7B34", fontSize: 15 }}>Empleados</span>
                </div>
                <Link href="/empleados" style={{ background: "#1E7B34", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none" }}>
                  Ver módulo →
                </Link>
              </div>
              <div style={{ background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>COLABORADORES CARGADOS</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#1A1A2E" }}>{colaboradores.length}</div>
              </div>
            </div>

            <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #117A65", borderRadius: 10, padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#117A65", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Landmark size={17} color="white" />
                  </div>
                  <span style={{ fontWeight: 700, color: "#117A65", fontSize: 15 }}>Municipalidad (PAICOR)</span>
                </div>
                <Link href="/municipalidad" style={{ background: "#117A65", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none" }}>
                  Ver módulo →
                </Link>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div style={{ gridColumn: "span 2", background: muni.teDebe > 0 ? "#FADBD8" : "#D5F5E3", color: muni.teDebe > 0 ? "#922B21" : "#145A32", borderRadius: 8, padding: "10px" }}>
                  <div style={{ fontSize: 10, fontWeight: 700 }}>TE DEBE</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{fmtMoney(muni.teDebe)}</div>
                </div>
                <div style={{ background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                  <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>FACTURAS PENDIENTES</div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#1A1A2E" }}>{muni.facturasPendientes}</div>
                </div>
                <div style={{ background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                  <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>LA MÁS VIEJA</div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#1A1A2E" }}>{muni.diasMasVieja != null ? `${muni.diasMasVieja} días` : "—"}</div>
                </div>
              </div>
            </div>

            {esAdmin && datosMes && (
              <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #6C3483", borderRadius: 10, padding: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: "#6C3483", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <TrendingUp size={17} color="white" />
                    </div>
                    <span style={{ fontWeight: 700, color: "#6C3483", fontSize: 15 }}>Rentabilidad</span>
                  </div>
                  <Link href="/rentabilidad" style={{ background: "#6C3483", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none" }}>
                    Ver módulo →
                  </Link>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div style={{ background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                    <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>VENTAS NETAS DEL MES</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#1A1A2E" }}>{fmtMoney(datosMes.ventasNetas)}</div>
                  </div>
                  <div style={{ background: "#F8F9FA", borderRadius: 8, padding: "10px" }}>
                    <div style={{ fontSize: 10, color: "#666", fontWeight: 700 }}>GASTOS DEL MES</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#1A1A2E" }}>{fmtMoney(datosMes.sueldos + datosMes.gastosFijos + datosMes.otrosGastos)}</div>
                  </div>
                  {datosMes.sinVentas ? (
                    <div style={{ gridColumn: "span 2", background: "#F2F3F4", borderRadius: 8, padding: "10px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#555" }}>GANANCIA DEL NEGOCIO</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "#555" }}>Faltan cargar las ventas de este mes</div>
                    </div>
                  ) : (
                    <div style={{ gridColumn: "span 2", background: datosMes.ganancia >= 0 ? "#F4ECF7" : "#FADBD8", borderRadius: 8, padding: "10px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: datosMes.ganancia >= 0 ? "#6C3483" : "#922B21" }}>
                        {datosMes.ganancia >= 0 ? "GANANCIA DEL NEGOCIO" : "PÉRDIDA"} ({datosMes.margenNeto.toFixed(1)}%)
                        {datosMes.diasFaltantes.length > 0 && ` · faltan ${datosMes.diasFaltantes.length} días de ventas`}
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: datosMes.ganancia >= 0 ? "#6C3483" : "#922B21" }}>{fmtMoney(datosMes.ganancia)}</div>
                    </div>
                  )}
                </div>
              </div>
            )}
            {esAdmin && (
              <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #922B21", borderRadius: 10, padding: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: "#922B21", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Beef size={17} color="white" />
                    </div>
                    <span style={{ fontWeight: 700, color: "#922B21", fontSize: 15 }}>Carnicería</span>
                  </div>
                  <Link href="/carniceria" style={{ background: "#922B21", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none" }}>
                    Ver módulo →
                  </Link>
                </div>
                <p style={{ fontSize: 12, color: "#555", margin: 0, lineHeight: 1.5 }}>
                  Costo real del kilo, escandallo de la media res, precios de pizarra, gastos y lo que te queda
                  limpio. Con el historial de cada media res que entra.
                </p>
              </div>
            )}
            <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #1E7B4D", borderRadius: 10, padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#1E7B4D", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Monitor size={17} color="white" />
                  </div>
                  <span style={{ fontWeight: 700, color: "#1E7B4D", fontSize: 15 }}>Ofertas: televisores y flyer</span>
                </div>
                <Link href="/cartel/admin" style={{ background: "#1E7B4D", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none", flexShrink: 0 }}>
                  Ver módulo →
                </Link>
              </div>
              <p style={{ fontSize: 12, color: "#555", margin: "0 0 10px", lineHeight: 1.5 }}>
                Cargás cada oferta una vez y elegís dónde sale: en los televisores del salón, en el
                flyer para WhatsApp y estados, o en los dos.
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <a href="/cartel" target="_blank" rel="noreferrer" style={{ display: "inline-block", background: "#F8F9FA", border: "1px solid #ddd", color: "#1A1A2E", fontSize: 12, fontWeight: 700, padding: "8px 12px", borderRadius: 6, textDecoration: "none" }}>
                  Abrir la pantalla del TV ↗
                </a>
                <Link href="/cartel/admin?vista=flyer" style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "#F8F9FA", border: "1px solid #ddd", color: "#1A1A2E", fontSize: 12, fontWeight: 700, padding: "8px 12px", borderRadius: 6, textDecoration: "none" }}>
                  <ImageIcon size={13} /> Armar el flyer
                </Link>
              </div>
            </div>

            <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #B9770E", borderRadius: 10, padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#B9770E", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Calculator size={17} color="white" />
                  </div>
                  <span style={{ fontWeight: 700, color: "#B9770E", fontSize: 15 }}>Calculadora de precios</span>
                </div>
                <Link href="/precios" style={{ background: "#B9770E", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none", flexShrink: 0 }}>
                  Abrir →
                </Link>
              </div>
              <p style={{ fontSize: 12, color: "#555", margin: 0, lineHeight: 1.5 }}>
                Del costo neto al precio de góndola con el margen que querés (sin IVA, con 21% o 10,5%),
                o al revés: cuánto te deja un precio.
              </p>
            </div>

            <div style={{ background: "white", border: "1px solid #e0e0e0", borderTop: "4px solid #B80F0A", borderRadius: 10, padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#B80F0A", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Store size={17} color="white" />
                  </div>
                  <span style={{ fontWeight: 700, color: "#B80F0A", fontSize: 15 }}>Tienda online</span>
                </div>
                <Link href="/catalogo" style={{ background: "#B80F0A", color: "white", fontSize: 12, fontWeight: 700, padding: "6px 10px", borderRadius: 6, textDecoration: "none", flexShrink: 0 }}>
                  Ver módulo →
                </Link>
              </div>
              <p style={{ fontSize: 12, color: "#555", margin: "0 0 10px", lineHeight: 1.5 }}>
                Subís el Excel de XRP y la web muestra los productos y precios. Los clientes arman el
                pedido y te llega por WhatsApp.
              </p>
              <a href="/tienda" target="_blank" rel="noreferrer" style={{ display: "inline-block", background: "#F8F9FA", border: "1px solid #ddd", color: "#1A1A2E", fontSize: 12, fontWeight: 700, padding: "8px 12px", borderRadius: 6, textDecoration: "none" }}>
                Abrir la tienda ↗
              </a>
            </div>
          </div>

          <p style={{ textAlign: "center", fontSize: 11, color: "#888" }}>
            Elegí un módulo arriba para ver el detalle completo, cargar movimientos o revisar las alertas.
          </p>
        </div>
      </section>
    </main>
  );
}
