import { computeResumenColaborador, diasEnMes } from "@/lib/empleados/calculos";
import type { Colaborador, ParametrosEmpleados, RegistroAsistencia } from "@/lib/empleados/types";

/*
 * Costo de personal del mes, con las mismas cuentas que Empleados. El estado de resultados está en
 * resultado.ts (SPEC-rentabilidad.md); acá queda solo lo que necesita los módulos de Empleados.
 */
export function costoPersonalDelMes(
  colaboradores: Colaborador[],
  registros: RegistroAsistencia[],
  parametros: ParametrosEmpleados,
  anio: number,
  mes: number,
): number {
  const clave = `${anio}-${String(mes).padStart(2, "0")}`;
  const dias = diasEnMes(anio, mes);
  return colaboradores.reduce((s, c) => {
    const registro = registros.find((r) => r.colaborador_id === c.id && r.mes === clave);
    return s + computeResumenColaborador(c, registro, parametros, dias).totalPagar;
  }, 0);
}
