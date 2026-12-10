/**
 * Catálogo CERRADO de clubes que el motor reconoce en una noticia deportiva. `name` es el nombre con el que se busca el equipo en
 * TheSportsDB; `aliases` (minúsculas, sin tildes) son las formas literales con las que puede aparecer en el texto.
 */
export interface Club {
  name: string;
  aliases: string[];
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
  c("Athletic Club", "athletic club", "athletic de bilbao", "athletic bilbao"),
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
  c("Alavés", "alaves", "deportivo alaves"),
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
