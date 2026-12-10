/**
 * Catálogo CERRADO de clubes que el motor reconoce en una noticia deportiva. `name` es el nombre con el que se busca el equipo en
 * TheSportsDB; `aliases` (minúsculas, sin tildes) son las formas literales con las que puede aparecer en el texto.
 */
export type Sport = "Soccer" | "Basketball";
export interface Club {
  name: string;
  aliases: string[];
  /** Deporte del club (por defecto fútbol): «Real Madrid» de fútbol y de baloncesto son clubes distintos con escudos distintos. */
  sport?: Sport;
}
const c = (name: string, ...aliases: string[]): Club => ({
  name,
  aliases: [
    ...new Set([
      name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, ""),
      ...aliases
    ])
  ]
});

export const CLUBS: Club[] = [
  // España
  c("Barcelona", "fc barcelona", "barca", "fcb"),
  c("Real Madrid"),
  c("Atlético Madrid", "atletico de madrid", "atletico", "atleti"),
  c("Sevilla", "sevilla fc"),
  c("Real Sociedad", "la real"),
  c("Athletic Bilbao", "athletic club", "athletic de bilbao"),
  c("Real Betis", "betis"),
  c("Villarreal", "villarreal cf"),
  c("Valencia", "valencia cf"),
  c("Girona", "girona fc"),
  c("Celta Vigo", "celta de vigo", "celta"),
  c("Osasuna", "ca osasuna"),
  c("Getafe", "getafe cf"),
  c("Rayo Vallecano", "rayo"),
  c("Mallorca", "rcd mallorca"),
  c("Espanyol", "rcd espanyol"),
  c("Deportivo Alavés", "alaves", "alavés"),
  c("Las Palmas", "ud las palmas"),
  // Inglaterra
  c("Manchester City", "man city"),
  c("Manchester United", "man united", "man utd"),
  c("Liverpool", "liverpool fc"),
  c("Arsenal", "arsenal fc"),
  c("Chelsea", "chelsea fc"),
  c("Tottenham Hotspur", "tottenham", "spurs"),
  c("Newcastle United", "newcastle"),
  c("Aston Villa"),
  c("West Ham United", "west ham"),
  c("Brighton and Hove Albion", "brighton", "brighton & hove albion"),
  // Italia, Alemania, Francia, Portugal
  c("Juventus", "juve"),
  c("AC Milan", "rossoneri"),
  c("Inter Milan", "inter de milan", "inter"),
  c("Napoli", "nápoles", "napoles"),
  c("AS Roma", "roma"),
  c("Lazio"),
  c("Atalanta"),
  c("Bayern Munich", "bayern de munich", "bayern munich", "bayern"),
  c("Borussia Dortmund", "dortmund"),
  c("Bayer Leverkusen", "leverkusen"),
  c("RB Leipzig", "leipzig"),
  c("Paris Saint Germain", "psg", "paris saint-germain"),
  c("Marseille", "olympique de marsella", "marsella"),
  c("Monaco", "as monaco"),
  c("Lyon", "olympique de lyon"),
  c("Benfica", "sl benfica"),
  c("Porto", "fc porto"),
  c("Sporting CP", "sporting de lisboa"),
  c("Ajax", "ajax de amsterdam")
];

const b = (name: string, ...aliases: string[]): Club => ({ ...c(name, ...aliases), sport: "Basketball" });
/** Clubes de baloncesto reconocidos (nombres tal como los devuelve TheSportsDB). Liga ACB y NBA. */
export const BASKET_CLUBS: Club[] = [
  // ACB
  b("Real Madrid Baloncesto", "real madrid"),
  b("FC Barcelona Basquet", "barca", "barcelona", "fc barcelona"),
  b("Baskonia", "kirolbet baskonia", "saski baskonia"),
  b("Valencia Basket", "valencia"),
  b("Baloncesto Málaga", "unicaja", "unicaja malaga", "malaga"),
  b("Joventut Badalona", "la penya", "joventut"),
  b("CB 1939 Canarias", "gran canaria", "dreamland gran canaria", "canarias"),
  b("Bilbao Basket", "bilbao"),
  b("Basquet Manresa", "manresa", "baxi manresa"),
  b("CB Murcia", "ucam murcia", "murcia"),
  b("CB Breogan", "breogan", "rio breogan"),
  b("Basket Zaragoza", "casademont zaragoza", "zaragoza"),
  b("Bàsquet Girona", "girona", "basquet girona"),
  b("BC Andorra", "morabanc andorra", "andorra"),
  b("CB San Pablo Burgos", "burgos", "san pablo burgos"),
  b("Força Lleida CE", "lleida", "forca lleida"),
  b("Obradoiro CAB", "obradoiro"),
  b("Básquet Coruña", "coruna", "basquet coruna"),
  // NBA
  b("Los Angeles Lakers", "lakers", "los angeles lakers"),
  b("Golden State Warriors", "warriors", "golden state"),
  b("Boston Celtics", "celtics", "boston"),
  b("Miami Heat", "heat", "miami heat"),
  b("Chicago Bulls", "bulls", "chicago"),
  b("New York Knicks", "knicks", "nueva york knicks"),
  b("Brooklyn Nets", "nets", "brooklyn"),
  b("Philadelphia 76ers", "76ers", "sixers", "philadelphia"),
  b("Toronto Raptors", "raptors", "toronto"),
  b("Milwaukee Bucks", "bucks", "milwaukee"),
  b("Cleveland Cavaliers", "cavaliers", "cavs", "cleveland"),
  b("Detroit Pistons", "pistons", "detroit"),
  b("Indiana Pacers", "pacers", "indiana"),
  b("Atlanta Hawks", "hawks", "atlanta"),
  b("Charlotte Hornets", "hornets", "charlotte"),
  b("Orlando Magic", "magic", "orlando"),
  b("Washington Wizards", "wizards", "washington"),
  b("Denver Nuggets", "nuggets", "denver"),
  b("Minnesota Timberwolves", "timberwolves", "wolves", "minnesota"),
  b("Oklahoma City Thunder", "thunder", "oklahoma"),
  b("Portland Trail Blazers", "trail blazers", "blazers", "portland"),
  b("Utah Jazz", "jazz", "utah"),
  b("Dallas Mavericks", "mavericks", "mavs", "dallas"),
  b("Houston Rockets", "rockets", "houston"),
  b("Memphis Grizzlies", "grizzlies", "memphis"),
  b("New Orleans Pelicans", "pelicans", "new orleans"),
  b("San Antonio Spurs", "spurs", "san antonio"),
  b("Phoenix Suns", "suns", "phoenix"),
  b("Sacramento Kings", "sacramento"),
  b("Los Angeles Clippers", "clippers")
];
export const clubsOf = (sport: Sport = "Soccer"): Club[] => (sport === "Basketball" ? BASKET_CLUBS : CLUBS);

/** Ligas de baloncesto con jornadas (`eventsround`) en TheSportsDB. La NBA no tiene jornadas: solo marcador del último partido de cada club. */
export const BASKET_LEAGUES = [
  { id: "4408", name: "Liga ACB", aliases: ["liga acb", "acb", "liga endesa", "baloncesto espanol"] },
  { id: "4387", name: "NBA", aliases: ["nba"] }
] as const;
