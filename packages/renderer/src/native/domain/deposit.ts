/**
 * Depósito a plazo que DESCRIBE el guion («con 10.000 euros al 3,34 % TAE a 12 meses ganarías unos 330 euros brutos, 82,50 euros cada
 * trimestre»): de ahí sale la escena «deposit» (la recreación del depósito mes a mes). Solo se usan cifras que dice el texto y solo si
 * cuadran entre sí: el interés tiene que salir del capital, el tipo y el plazo (±3 %). Si no cuadra o falta algo, no hay escena.
 */
export interface DepositScene {
  /** Capital invertido. */
  capital: number;
  /** Tipo anual dicho (en %), con su etiqueta si la dice («TAE», «TIN»). */
  rate: number;
  rateLabel: string;
  /** Plazo en meses. */
  months: number;
  /** Cobros de intereses en el plazo (4 = trimestral, 12 = mensual, 1 = al vencimiento). */
  payments: number;
  /** Interés total dicho. */
  interest: number;
  /** Interés de cada cobro, solo si el texto lo dice. */
  per?: number;
  /** Símbolo de la moneda. */
  currency: string;
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** «10.000» → 10000; «82,50» → 82.5; «3,34» → 3.34 (formato español). */
const esNum = (raw: string) => Number(raw.replace(/\.(?=\d{3}(?!\d))/g, "").replace(",", "."));
const WORD_MONTHS: Record<string, number> = {
  "un ano": 12,
  "doce meses": 12,
  "seis meses": 6,
  "tres meses": 3,
  "dos anos": 24
};

/** El depósito que describe un texto (una o dos frases), o `undefined` si no lo describe entero o sus cifras no cuadran. */
export function depositMention(text: string): DepositScene | undefined {
  const t = fold(text);
  if (!/\bdeposito/.test(t)) return undefined;
  const m = /\b(\d{1,2})\s*meses\b/.exec(t);
  const word = Object.keys(WORD_MONTHS).find((w) => t.includes(w));
  const months = m ? Number(m[1]) : word && WORD_MONTHS[word];
  const rateM = /(?<![\d.,])(\d{1,2}(?:,\d{1,2})?)\s*(?:%|por\s*ciento)\s*(tae|tin)?/.exec(t);
  if (!months || !rateM) return undefined;
  const rate = esNum(rateM[1]!);
  const amounts = [...t.matchAll(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*(?:euros|€)/g)].map((a) =>
    esNum(a[2] ? `${a[1]},${a[2]}` : a[1]!)
  );
  if (amounts.length < 2 || !(rate > 0 && rate < 15)) return undefined;
  const capital = Math.max(...amounts);
  // el interés total: la cantidad que sale del capital, el tipo y el plazo (con el TAE o con el TIN redondeado)
  const expected = (capital * rate * months) / 1200;
  const interest = amounts.find((a) => a !== capital && Math.abs(a - expected) <= expected * 0.03);
  if (interest === undefined) return undefined;
  const payments = paymentsOf(t, months);
  // el cobro de cada pago solo se enseña si el texto lo dice y cuadra con el total
  const per = amounts.find(
    (a) => payments > 1 && a !== capital && a !== interest && Math.abs(a * payments - interest) <= interest * 0.02
  );
  const currency = /€|euros/.test(t) ? "€" : "";
  return {
    capital,
    rate,
    rateLabel: (rateM[2] ?? "").toUpperCase(),
    months,
    payments,
    interest,
    ...(per !== undefined ? { per } : {}),
    currency
  };
}

/** Cobros de intereses en el plazo: cada trimestre, cada mes o (si no lo dice) uno al vencimiento. */
function paymentsOf(t: string, months: number): number {
  if (/cada trimestre|trimestral/.test(t)) return Math.max(1, Math.round(months / 3));
  if (/cada mes|mensual/.test(t)) return months;
  return 1;
}
