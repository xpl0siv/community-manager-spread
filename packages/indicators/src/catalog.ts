/**
 * Catálogo CERRADO de indicadores y países que el motor reconoce en una noticia económica o social. Todo se busca por alias literal
 * (minúsculas, sin tildes) y los datos salen de Eurostat (UE) o del Banco Mundial (resto); nunca los escribe un modelo.
 */
export type IndicatorId = "unemployment" | "inflation" | "gdp";
export interface IndicatorDef {
  id: IndicatorId;
  label: string;
  keywords: string[];
  /** Eurostat: conjunto de datos y filtros fijos; `quarterly` para periodos trimestrales («2026-Q3»). */
  eurostat: { dataset: string; filters: Record<string, string>; quarterly?: boolean };
  /** Código del indicador en el Banco Mundial (anual). */
  wb: string;
  wbNote: string;
}
export const INDICATORS: IndicatorDef[] = [
  {
    id: "unemployment",
    label: "Tasa de paro",
    keywords: ["tasa de paro", "paro", "desempleo", "parados", "unemployment"],
    eurostat: { dataset: "une_rt_m", filters: { s_adj: "SA", age: "TOTAL", sex: "T", unit: "PC_ACT" } },
    wb: "SL.UEM.TOTL.ZS",
    wbNote: "estimación modelada OIT"
  },
  {
    id: "inflation",
    label: "Inflación interanual",
    keywords: ["inflacion", "ipc", "precios al consumo", "subida de precios", "inflation"],
    eurostat: { dataset: "prc_hicp_minr", filters: { unit: "RCH_A", coicop18: "TOTAL" } },
    wb: "FP.CPI.TOTL.ZG",
    wbNote: "precios al consumo, anual"
  },
  {
    id: "gdp",
    label: "Crecimiento del PIB (interanual)",
    keywords: ["pib", "producto interior bruto", "crecimiento economico", "gdp"],
    eurostat: {
      dataset: "namq_10_gdp",
      filters: { unit: "CLV_PCH_SM", s_adj: "SCA", na_item: "B1GQ" },
      quarterly: true
    },
    wb: "NY.GDP.MKTP.KD.ZG",
    wbNote: "crecimiento anual"
  }
];

export interface Country {
  iso: string;
  name: string;
  aliases: string[];
  eu: boolean;
}
const k = (iso: string, name: string, eu: boolean, ...aliases: string[]): Country => ({
  iso,
  name,
  eu,
  aliases: [...new Set([name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), ...aliases])]
});
export const COUNTRIES: Country[] = [
  k("ES", "España", true, "spain"),
  k("DE", "Alemania", true, "germany"),
  k("FR", "Francia", true, "france"),
  k("IT", "Italia", true, "italy"),
  k("PT", "Portugal", true),
  k("NL", "Países Bajos", true, "holanda", "paises bajos", "netherlands"),
  k("BE", "Bélgica", true, "belgium"),
  k("AT", "Austria", true),
  k("IE", "Irlanda", true, "ireland"),
  k("GR", "Grecia", true, "greece"),
  k("PL", "Polonia", true, "poland"),
  k("SE", "Suecia", true, "sweden"),
  k("FI", "Finlandia", true, "finland"),
  k("DK", "Dinamarca", true, "denmark"),
  k("US", "Estados Unidos", false, "ee uu", "eeuu", "usa", "united states"),
  k("GB", "Reino Unido", false, "united kingdom", "uk", "gran bretana"),
  k("CN", "China", false),
  k("JP", "Japón", false, "japan"),
  k("MX", "México", false, "mexico"),
  k("AR", "Argentina", false),
  k("BR", "Brasil", false, "brazil"),
  k("CL", "Chile", false),
  k("CO", "Colombia", false),
  k("TR", "Turquía", false, "turquia", "turkey"),
  k("IN", "India", false),
  k("CA", "Canadá", false, "canada")
];
