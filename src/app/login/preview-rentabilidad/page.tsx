import { notFound } from "next/navigation";
import PreviewRentabilidadCliente from "./PreviewRentabilidadCliente";

/*
 * Banco de pruebas de Rentabilidad (SPEC-rentabilidad.md), sin Supabase ni sesión: datos de
 * ejemplo armados como los reales, con "hoy" fijo en el 06/12/2026. Vive bajo /login porque es la
 * única ruta que el proxy deja pasar sin sesión, y solo existe en desarrollo.
 *
 * ?sin-tabla=1     → como si la migración 039 no estuviera aplicada (no se puede guardar).
 * ?falla-guardado=1 → el guardado devuelve un error.
 * ?con-periodo=1   → noviembre cargado como período del reporte Ventas Diarias (SPEC-xrp-ventas-diarias).
 *
 * Lo verifica `npm run verificar:rentabilidad`.
 */
export default async function PreviewRentabilidadPage({
  searchParams,
}: {
  searchParams: Promise<{ [clave: string]: string | string[] | undefined }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const p = await searchParams;
  return <PreviewRentabilidadCliente sinTabla={p["sin-tabla"] === "1"} fallaGuardado={p["falla-guardado"] === "1"} conPeriodo={p["con-periodo"] === "1"} />;
}
