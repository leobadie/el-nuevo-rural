import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { aplicarCorte } from "@/lib/ingresos-egresos/corte";
import { leerCorteIE } from "@/lib/ingresos-egresos/corteServidor";
import RentabilidadShell from "./RentabilidadShell";
import type { Colaborador, ParametrosEmpleados, RegistroAsistencia } from "@/lib/empleados/types";
import type { GastoFijo, Movimiento, VentaXRP } from "@/lib/ingresos-egresos/types";
import { leerConfigRentabilidad } from "@/lib/rentabilidad/servidor";
import { traerTodo } from "@/lib/supabase/traerTodo";

const PARAMETROS_DEFAULT: ParametrosEmpleados = {
  horas_completa: 10.75,
  horas_media: 5.38,
  recargo_50: 0.5,
  recargo_100: 1.0,
};

export default async function RentabilidadPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: perfil } = await supabase
    .from("usuarios")
    .select("rol")
    .eq("id", user.id)
    .maybeSingle();

  if (perfil?.rol !== "admin") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center bg-gray-50 px-4 text-center">
        <p className="text-lg font-semibold text-gray-900">Acceso restringido</p>
        <p className="mt-1 text-sm text-gray-500">Esta sección es solo para administradores.</p>
        <Link href="/" className="mt-4 text-sm font-medium text-green-700 hover:underline">
          ← Volver al inicio
        </Link>
      </main>
    );
  }

  const [movsRes, ventasXRPRes, colaboradoresRes, registrosRes, parametrosRes, gastosFijosRes, configRent] = await Promise.all([
    traerTodo<Movimiento>((desde, hasta, conTotal) =>
      supabase
        .from("movimientos")
        .select("*", { count: conTotal ? "exact" : undefined })
        .order("creado_el", { ascending: true })
        .order("id", { ascending: true })
        .range(desde, hasta),
    ),
    supabase.from("ventas_xrp").select("*"),
    supabase.from("colaboradores").select("*"),
    supabase.from("registros_asistencia").select("*"),
    supabase.from("parametros_empleados").select("*").maybeSingle(),
    supabase.from("gastos_fijos").select("*"),
    leerConfigRentabilidad(supabase),
  ]);

  // Mismo corte que Ingresos y Egresos (SPEC-corte-registros.md), para que los números cierren.
  const corte = await leerCorteIE(supabase);
  const caja = aplicarCorte(
    { movimientos: (movsRes.data ?? []) as Movimiento[], ventasXRP: (ventasXRPRes.data ?? []) as VentaXRP[], pedidos: [], entregas: [], imputaciones: [] },
    corte,
  ).visibles;

  return (
    <RentabilidadShell
      movimientos={caja.movimientos}
      ventasXRP={caja.ventasXRP}
      corteRegistros={corte}
      colaboradores={(colaboradoresRes.data ?? []) as Colaborador[]}
      registros={(registrosRes.data ?? []) as RegistroAsistencia[]}
      parametros={(parametrosRes.data as ParametrosEmpleados | null) ?? PARAMETROS_DEFAULT}
      gastosFijos={(gastosFijosRes.data ?? []) as GastoFijo[]}
      config={configRent.config}
      guardable={configRent.guardable}
    />
  );
}
