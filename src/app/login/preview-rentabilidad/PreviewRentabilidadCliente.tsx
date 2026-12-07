"use client";

import RentabilidadShell from "@/app/rentabilidad/RentabilidadShell";
import { CONFIG_DEFAULT } from "@/lib/rentabilidad/resultado";
import type { Colaborador, ParametrosEmpleados } from "@/lib/empleados/types";
import type { GastoFijo, Movimiento, VentaXRP } from "@/lib/ingresos-egresos/types";

const HOY = "2026-12-06";
const CORTE = "2026-09-27T03:00:00+00:00";

function venta(fecha: string, total: number): VentaXRP {
  return { id: `v-${fecha}`, fecha, empresa: "PRUEBA", venta_total: total, cobro_total: total, venta_por_medio: {}, cobro_por_medio: {}, creado_el: "2026-12-01T12:00:00Z" };
}

let n = 0;
function mov(fecha: string, categoria: string, descripcion: string, egreso: number | null, ingreso: number | null = null): Movimiento {
  n++;
  return {
    id: `m-${n}`, fecha, descripcion, categoria, ingreso, egreso, proveedor: null, medio_pago: "Efectivo",
    n_cheque_pago: null, fecha_cobro_cheque_pago: null, cheque_creado: false, gasto_fijo_id: null,
    creado_el: `${fecha}T15:00:00Z`, modificado_el: `${fecha}T15:00:00Z`, creado_por: null,
  };
}

// Octubre completo a $2.420.000 por día; noviembre sin los días 10 a 12; diciembre del 1 al 5.
const VENTAS: VentaXRP[] = [
  ...Array.from({ length: 31 }, (_, i) => venta(`2026-10-${String(i + 1).padStart(2, "0")}`, 2420000)),
  ...Array.from({ length: 30 }, (_, i) => i + 1).filter((d) => d < 10 || d > 12).map((d) => venta(`2026-11-${String(d).padStart(2, "0")}`, 2420000)),
  ...[1, 2, 3, 4, 5].map((d) => venta(`2026-12-0${d}`, 2420000)),
];

const MOVS: Movimiento[] = [
  // Noviembre: lo que no es gasto
  mov("2026-11-02", "Pago a Proveedor", "Pago a SANTA RITA", 7900000),
  mov("2026-11-02", "CAMBIO", "CAMBIO", 13650),
  mov("2026-11-02", "Cierre de caja", "RENDICION MARIELA", null, 243650),
  mov("2026-11-02", "RETIRO ADMIN", "RETIRO MARIELA", null, 180000),
  mov("2026-11-03", "Bebidas", "COCA", 350000),
  mov("2026-11-06", "Retiro de Caja", "RETIRO LEO BADIE", 300000),
  mov("2026-11-08", "Retiro de Caja", "ADELANTO ROSA", 100000),
  mov("2026-11-09", "Retiro de Caja", "RETIRO MELY", 200000),
  // Noviembre: gastos
  mov("2026-11-02", "Seguro", "SANCOR", 130500),
  mov("2026-11-06", "Retiro de Caja", "COMBUSTIBLE", 20000),
  mov("2026-11-14", "Retiro de Caja", "RETIRO DE CAJA", 200000),
  mov("2026-11-20", "Gastos Varios", "AFILADO DE CUCHILLA", 10000),
  mov("2026-11-25", "Servicios (luz, agua, gas)", "LUZ EPEC", 1350000),
  // Octubre
  mov("2026-10-10", "Seguro", "SANCOR", 130500),
  mov("2026-10-15", "Retiro de Caja", "RETIRO LEO BADIE", 500000),
  // Diciembre
  mov("2026-12-02", "Gastos Varios", "BIDON DE AGUA", 6000),
];

const FIJOS: GastoFijo[] = [
  { id: "f1", descripcion: "ALQUILER", categoria: "Alquiler", monto: 775000, proveedor: "Martín (alquiler)", activo: true },
  { id: "f2", descripcion: "LUZ", categoria: "Servicios (luz, agua, gas)", monto: 1400000, proveedor: "EPEC", activo: true },
  { id: "f3", descripcion: "INTERNET", categoria: "Internet / Telefonía", monto: 40000, proveedor: "UNIVERSONET", activo: true },
  { id: "f4", descripcion: "AGUA", categoria: "Servicios (luz, agua, gas)", monto: 35000, proveedor: "", activo: true },
];

const COLABORADORES: Colaborador[] = [
  { id: "c1", codigo: "1", nombre: "Cajera Uno", area: "Cajera", cargo: "Cajera", tipo_pago: "Mensual", valor: 900000, tipo_jornada: "Jornada Completa" },
  { id: "c2", codigo: "2", nombre: "Carnicero Uno", area: "Carnicería", cargo: "Carnicero", tipo_pago: "Mensual", valor: 1200000, tipo_jornada: "Jornada Completa" },
];

const PARAMETROS: ParametrosEmpleados = { horas_completa: 10.75, horas_media: 5.38, recargo_50: 0.5, recargo_100: 1 };

// ?con-periodo=1: noviembre como un solo período del reporte Ventas Diarias, con venta neta y costo de XRP.
const NOV_PERIODO: VentaXRP = {
  id: "p-2026-11", fecha: "2026-11-01", empresa: "PRUEBA", venta_total: 70200000, cobro_total: null, venta_por_medio: {}, cobro_por_medio: {},
  creado_el: "2026-12-01T12:00:00Z", tipo: "periodo", hasta: "2026-11-30", venta_neta: 60000000, costo_neto: 30000000,
};

export default function PreviewRentabilidadCliente({ sinTabla, fallaGuardado, conPeriodo = false }: { sinTabla: boolean; fallaGuardado: boolean; conPeriodo?: boolean }) {
  return (
    <div style={{ width: "100%", minWidth: 0 }}>
      <p style={{ background: "#FEF9E7", padding: "6px 10px", fontSize: 12, margin: 0 }}>
        Banco de pruebas de Rentabilidad: datos de ejemplo, hoy = 06/12/2026.
      </p>
      <RentabilidadShell
        movimientos={MOVS}
        ventasXRP={conPeriodo ? [...VENTAS, NOV_PERIODO] : VENTAS}
        colaboradores={COLABORADORES}
        registros={[]}
        parametros={PARAMETROS}
        gastosFijos={FIJOS}
        config={CONFIG_DEFAULT}
        guardable={!sinTabla}
        guardarConfig={async () => {
          await new Promise((r) => setTimeout(r, 150));
          return fallaGuardado ? "No se pudo guardar: error de prueba" : null;
        }}
        hoy={HOY}
        corteRegistros={CORTE}
      />
    </div>
  );
}
