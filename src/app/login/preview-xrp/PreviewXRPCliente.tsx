"use client";

import { useState } from "react";
import VentasXRPTab from "@/app/ingresos-egresos/tabs/VentasXRPTab";
import { useConfirmDialog } from "@/app/useConfirmDialog";
import { fmtMoneyIE } from "@/lib/ingresos-egresos/calculos";
import type { VentaXRP } from "@/lib/ingresos-egresos/types";
import type { RendicionXRP } from "@/lib/ingresos-egresos/xrp";
import { claveXRP, planImportacionXRP } from "@/lib/ingresos-egresos/xrp-ventas-diarias";
import { CONFIG_DEFAULT, resultadoMes } from "@/lib/rentabilidad/resultado";

const HOY = "2026-12-06";

function rendicion(fecha: string, total: number): VentaXRP {
  return {
    id: `v-${fecha}`, fecha, empresa: "PRUEBA", venta_total: total, cobro_total: total,
    venta_por_medio: { Efectivo: total }, cobro_por_medio: { Efectivo: total }, creado_el: "2026-12-01T12:00:00Z",
  };
}

// Dos rendiciones viejas de noviembre y una de diciembre, sin las columnas de la migración 040.
const INICIALES: VentaXRP[] = [rendicion("2026-11-10", 1000000), rendicion("2026-11-11", 1000000), rendicion("2026-12-02", 2000000)];

let n = 0;

export default function PreviewXRPCliente() {
  const [ventas, setVentas] = useState<VentaXRP[]>(INICIALES);
  const { pedirConfirmacion, ConfirmModal } = useConfirmDialog();

  // Lo mismo que confirmarImportacionXRP de IngresosEgresosShell, con la base en memoria.
  async function confirmar(preview: RendicionXRP[]) {
    const plan = planImportacionXRP(ventas, preview);
    const ejecutar = async () => {
      const guardadas: VentaXRP[] = [...plan.rendiciones, ...plan.reportes].map((p) => {
        const previa = ventas.find((v) => claveXRP(v) === claveXRP(p));
        return { ...p, id: previa?.id ?? `nuevo-${++n}`, creado_el: new Date().toISOString() } as VentaXRP;
      });
      const borrar = new Set(plan.superpuestos.map((v) => v.id));
      setVentas((prev) =>
        [...prev.filter((v) => !plan.nuevas.has(claveXRP(v)) && !borrar.has(v.id)), ...guardadas].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)),
      );
    };
    const reemplaza = [...plan.reemplazados, ...plan.superpuestos];
    if (reemplaza.length > 0) pedirConfirmacion(`Ya tenés datos cargados para ${reemplaza.length} registro(s). ¿Reemplazarlos?`, ejecutar);
    else await ejecutar();
  }

  const meses = [11, 12].map((mes) =>
    resultadoMes({ anio: 2026, mes, movimientos: [], ventas, gastosFijos: [], costoPersonal: 0, config: CONFIG_DEFAULT, hoy: HOY }),
  );

  return (
    <div style={{ padding: 16, maxWidth: 1100, margin: "0 auto", width: "100%", minWidth: 0, boxSizing: "border-box" }}>
      <h1 style={{ fontSize: 18, marginBottom: 12 }}>Banco: Ventas (XRP)</h1>
      <VentasXRPTab ventasXRP={ventas} onConfirmarImportacion={confirmar} onDelete={(id) => setVentas((prev) => prev.filter((v) => v.id !== id))} />
      <h2 style={{ fontSize: 15, margin: "24px 0 8px" }}>Rentabilidad con estas ventas</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
        {meses.map((r) => (
          <div key={r.clave} data-test={`rent-${r.clave}`} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, fontSize: 13 }}>
            <div style={{ fontWeight: 700 }}>{r.clave}</div>
            <div>Ventas con IVA: <span data-test="rent-bruta">{fmtMoneyIE(r.ventasBrutas)}</span></div>
            <div>Ventas netas: <span data-test="rent-neta">{fmtMoneyIE(r.ventasNetas)}</span></div>
            <div>Días: <span data-test="rent-dias">{r.diasConVenta}/{r.diasTranscurridos}</span></div>
            <div>Margen XRP: <span data-test="rent-margen-xrp">{r.costoXRP ? `${r.costoXRP.margen.toFixed(1)}%` : "—"}</span></div>
          </div>
        ))}
      </div>
      <ConfirmModal />
    </div>
  );
}
