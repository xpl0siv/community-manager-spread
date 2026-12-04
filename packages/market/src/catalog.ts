/**
 * Catálogo CERRADO de instrumentos que el motor sabe graficar con datos reales. La IA nunca inventa un instrumento ni un precio:
 * solo se reconoce lo que figura aquí (por alias literal en la noticia) y la serie se descarga de un proveedor.
 * `proxy`: el instrumento es un ETF que sigue al índice/materia prima (se rotula como tal en el vídeo para no engañar).
 */
export type Provider = "twelvedata" | "binance";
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
}

const stock = (ticker: string, name: string, aliases: string[]): Instrument => ({
  id: ticker,
  ticker,
  name,
  kind: "stock",
  provider: "twelvedata",
  symbol: ticker,
  currency: "USD",
  aliases
});
const coin = (ticker: string, name: string, pair: string, aliases: string[]): Instrument => ({
  id: ticker,
  ticker,
  name,
  kind: "crypto",
  provider: "binance",
  symbol: pair,
  currency: "USDT",
  aliases
});

export const INSTRUMENTS: Instrument[] = [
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
  coin("BTC", "Bitcoin", "BTCUSDT", ["bitcoin", "btc"]),
  coin("ETH", "Ethereum", "ETHUSDT", ["ethereum", "ether", "eth"]),
  coin("SOL", "Solana", "SOLUSDT", ["solana"]),
  coin("XRP", "XRP", "XRPUSDT", ["xrp", "ripple"]),
  coin("BNB", "BNB", "BNBUSDT", ["bnb"]),
  coin("DOGE", "Dogecoin", "DOGEUSDT", ["dogecoin"]),
  coin("ADA", "Cardano", "ADAUSDT", ["cardano"]),
  {
    id: "SPY",
    ticker: "SPY",
    name: "S&P 500",
    kind: "index",
    provider: "twelvedata",
    symbol: "SPY",
    currency: "USD",
    aliases: ["s&p 500", "s&p500", "sp500", "standard & poor's"],
    proxy: "ETF SPY"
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
    proxy: "ETF QQQ"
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
    proxy: "ETF GLD"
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
    proxy: "ETF USO"
  },
  {
    id: "EURUSD",
    ticker: "EUR/USD",
    name: "Euro/Dólar",
    kind: "fx",
    provider: "twelvedata",
    symbol: "EUR/USD",
    currency: "USD",
    aliases: ["eur/usd", "euro dolar", "euro-dolar", "eurusd"]
  }
];
