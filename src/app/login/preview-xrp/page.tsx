import { notFound } from "next/navigation";
import PreviewXRPCliente from "./PreviewXRPCliente";

/*
 * Banco de pruebas de la pestaña Ventas (XRP) (SPEC-xrp-ventas-diarias.md), sin Supabase ni
 * sesión: la base es un estado en memoria y la importación usa el mismo plan que la pantalla real
 * (planImportacionXRP). Debajo muestra cómo queda Rentabilidad para noviembre y diciembre.
 * Vive bajo /login porque es la única ruta que el proxy deja pasar sin sesión, y solo existe en
 * desarrollo.
 *
 * Lo verifica `npm run verificar:xrp`.
 */
export default function PreviewXRPPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PreviewXRPCliente />;
}
