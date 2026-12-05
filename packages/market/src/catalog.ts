/**
 * Catálogo CERRADO de instrumentos que el motor sabe graficar con datos reales. La IA nunca inventa un instrumento ni un precio:
 * solo se reconoce lo que figura aquí (por alias literal en la noticia) y la serie se descarga de un proveedor.
 * `proxy`: el instrumento es un ETF que sigue al índice/materia prima (se rotula como tal en el vídeo para no engañar).
 */
/** Marca junto al ticker: icono del catálogo de @cms/icons o glifo / ticker corto. */
export interface Mark {
  icon?: string;
  glyph?: string;
}
export type Provider = "twelvedata" | "binance" | "yahoo";
export interface Instrument {
  id: string;
  ticker: string;
  name: string;
  kind: "stock" | "crypto" | "fx" | "commodity" | "index";
  provider: Provider;
  symbol: string;
  currency: string;
  /** Alias en minúsculas y sin tildes; se busca como palabra completa. */
  aliases: string[];
  proxy?: string;
  /** Marca que se dibuja junto al ticker: un icono del catálogo de @cms/icons o un glifo/ticker corto (no son logotipos de empresas). */
  mark: Mark;
}

const stock = (ticker: string, name: string, aliases: string[]): Instrument => ({
  id: ticker,
  ticker,
  name,
  kind: "stock",
  provider: "twelvedata",
  symbol: ticker,
  currency: "USD",
  aliases,
  mark: { icon: "currency-dollar" }
});
const coin = (ticker: string, name: string, pair: string, aliases: string[], mark: Mark): Instrument => ({
  id: ticker,
  ticker,
  name,
  kind: "crypto",
  provider: "binance",
  symbol: pair,
  currency: "USDT",
  aliases,
  mark
});

/** Valor de la Bolsa española (Yahoo Finance, sin clave): símbolo con sufijo .MC, cotiza en euros. */
const es = (ticker: string, name: string, symbol: string, aliases: string[]): Instrument => ({
  id: ticker,
  ticker,
  name,
  kind: "stock",
  provider: "yahoo",
  symbol,
  currency: "EUR",
  aliases,
  mark: { icon: "currency-eur" }
});

export const INSTRUMENTS: Instrument[] = [
  // Bolsa española (Yahoo Finance): el índice y los valores más citados del IBEX 35
  {
    id: "IBEX",
    ticker: "IBEX 35",
    name: "IBEX 35",
    kind: "index",
    provider: "yahoo",
    symbol: "^IBEX",
    currency: "EUR",
    aliases: ["ibex 35", "ibex35", "ibex"],
    mark: { icon: "chart-line" }
  },
  es("IBE", "Iberdrola", "IBE.MC", ["iberdrola"]),
  es("ELE", "Endesa", "ELE.MC", ["endesa"]),
  es("BBVA", "BBVA", "BBVA.MC", ["bbva"]),
  es("CABK", "CaixaBank", "CABK.MC", ["caixabank"]),
  es("SAN", "Banco Santander", "SAN.MC", ["santander", "banco santander"]),
  es("ITX", "Inditex", "ITX.MC", ["inditex"]),
  es("TEF", "Telefónica", "TEF.MC", ["telefonica"]),
  es("IDR", "Indra", "IDR.MC", ["indra"]),
  es("SCYR", "Sacyr", "SCYR.MC", ["sacyr"]),
  es("FER", "Ferrovial", "FER.MC", ["ferrovial"]),
  es("SLR", "Solaria", "SLR.MC", ["solaria"]),
  es("ENG", "Enagás", "ENG.MC", ["enagas"]),
  es("REP", "Repsol", "REP.MC", ["repsol"]),
  es("ACS", "ACS", "ACS.MC", ["acs"]),
  es("SAB", "Banco Sabadell", "SAB.MC", ["sabadell", "banco sabadell"]),
  stock("NVDA", "NVIDIA", ["nvidia"]),
  stock("AAPL", "Apple", ["apple"]),
  stock("MSFT", "Microsoft", ["microsoft"]),
  stock("AMZN", "Amazon", ["amazon"]),
  stock("GOOGL", "Alphabet", ["alphabet", "google"]),
  stock("META", "Meta", ["meta platforms", "facebook"]),
  stock("TSLA", "Tesla", ["tesla"]),
  stock("NFLX", "Netflix", ["netflix"]),
  stock("AMD", "AMD", ["amd"]),
  stock("INTC", "Intel", ["intel"]),
  stock("PLTR", "Palantir", ["palantir"]),
  stock("COIN", "Coinbase", ["coinbase"]),
  stock("ORCL", "Oracle", ["oracle"]),
  coin("BTC", "Bitcoin", "BTCUSDT", ["bitcoin", "btc"], { icon: "currency-btc" }),
  coin("ETH", "Ethereum", "ETHUSDT", ["ethereum", "ether", "eth"], { glyph: "ETH" }),
  coin("SOL", "Solana", "SOLUSDT", ["solana"], { glyph: "SOL" }),
  coin("XRP", "XRP", "XRPUSDT", ["xrp", "ripple"], { glyph: "XRP" }),
  coin("BNB", "BNB", "BNBUSDT", ["bnb"], { glyph: "BNB" }),
  coin("DOGE", "Dogecoin", "DOGEUSDT", ["dogecoin"], { glyph: "DOGE" }),
  coin("ADA", "Cardano", "ADAUSDT", ["cardano"], { glyph: "ADA" }),
  {
    id: "SPY",
    ticker: "SPY",
    name: "S&P 500",
    kind: "index",
    provider: "twelvedata",
    symbol: "SPY",
    currency: "USD",
    aliases: ["s&p 500", "s&p500", "sp500", "standard & poor's"],
    proxy: "ETF SPY",
    mark: { icon: "chart-line" }
  },
  {
    id: "QQQ",
    ticker: "QQQ",
    name: "Nasdaq 100",
    kind: "index",
    provider: "twelvedata",
    symbol: "QQQ",
    currency: "USD",
    aliases: ["nasdaq 100", "nasdaq"],
    proxy: "ETF QQQ",
    mark: { icon: "chart-line" }
  },
  {
    id: "GLD",
    ticker: "GLD",
    name: "Oro",
    kind: "commodity",
    provider: "twelvedata",
    symbol: "GLD",
    currency: "USD",
    aliases: ["oro", "gold"],
    proxy: "ETF GLD",
    mark: { icon: "coins" }
  },
  {
    id: "USO",
    ticker: "USO",
    name: "Petróleo",
    kind: "commodity",
    provider: "twelvedata",
    symbol: "USO",
    currency: "USD",
    aliases: ["petroleo", "brent", "crudo", "oil", "wti"],
    proxy: "ETF USO",
    mark: { icon: "oil" }
  },
  {
    id: "EURUSD",
    ticker: "EUR/USD",
    name: "Euro/Dólar",
    kind: "fx",
    provider: "twelvedata",
    symbol: "EUR/USD",
    currency: "USD",
    aliases: ["eur/usd", "euro dolar", "euro-dolar", "eurusd"],
    mark: { icon: "currency-eur" }
  }
];
