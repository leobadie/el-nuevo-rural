import type { SupabaseClient } from "@supabase/supabase-js";
import { configDesdeFila, type ConfigRentabilidad } from "./resultado";

/**
 * La configuración de Rentabilidad (SPEC-rentabilidad.md, 10). Si la migración 039 todavía no se
 * aplicó la consulta falla: se usa la de entrada y `guardable` queda en false para avisarlo.
 */
export async function leerConfigRentabilidad(
  supabase: SupabaseClient,
): Promise<{ config: ConfigRentabilidad; guardable: boolean }> {
  const { data, error } = await supabase
    .from("config_rentabilidad")
    .select("rubros, palabras_dueno")
    .eq("id", true)
    .maybeSingle();
  if (error) return { config: configDesdeFila(null), guardable: false };
  return { config: configDesdeFila(data), guardable: true };
}
