# Convenciones de código

Guía de estilo y prácticas del proyecto. Lo que se puede medir lo comprueban las herramientas (`npm run format:check`, `npm run lint`,
`npm run typecheck` y los tests de arquitectura y de convenciones); el resto se revisa en cada cambio. Si una regla estorba de verdad, se
cambia aquí con su motivo: no se esquiva en silencio.

## 1. Principios

1. **Comportamiento verificable.** Un refactor no cambia lo que hace el programa, y se demuestra: huellas de los planes de vídeo
   (`CMS_GOLDEN_DIR`, ver [NATIVE.md](NATIVE.md)), foto del DOM del panel (`scripts/dev/panel-snapshot.cjs`, ver [ADMIN.md](ADMIN.md)) y la
   suite completa. Lo comprobado se anota en [VERIFIED.md](VERIFIED.md).
2. **Una responsabilidad por función y por módulo.** Si para explicar qué hace hace falta un «y», se parte.
3. **Las dependencias van hacia dentro** (DDD): el dominio no conoce la composición ni la aplicación.
4. **Lo explícito gana a lo ingenioso.** El siguiente que lea el código no estaba en la conversación.

## 2. Estructura

| Dónde | Qué va |
| ----- | ------ |
| `packages/<contexto>/` | Un contexto acotado (datos de bolsa, deportes, render…). `src/index.ts` es su API pública. |
| `apps/<app>/` | Programas que se ejecutan (API, workers, CLI). Orquestan paquetes; no contienen reglas de dominio. |
| `packages/renderer/src/native/` | Capas `domain/` ← `composition/` ← `application/` (test `architecture.test.ts`). |
| `apps/api/src/admin/` | Panel: `core/` ← `features/` ← `shell/` ← `main.js` (test `admin-architecture.test.ts`). |
| `packages/domain/src/{text,num}.ts` | Utilidades compartidas sin dependencias (`@cms/domain/text`, `@cms/domain/num`). |

- **Fachadas.** Cuando un fichero crece y se reparte en una carpeta, el fichero original queda como fachada que reexporta **solo** la API
  pública de antes (nunca `export *`, que filtra internos y provoca choques de nombres). Quien lo importa no cambia.
- **Tamaño:** un fichero de código **≤ 300 líneas** (sin contar comentarios ni líneas en blanco). Excepción: catálogos de datos
  (`catalog-pro.ts`, `emoji-catalog.ts`, `land.ts`).

## 3. Nombres

| Elemento | Forma | Ejemplo |
| -------- | ----- | ------- |
| Tipos, interfaces, clases | `PascalCase` | `NativePlan`, `SceneLayout` |
| Funciones y variables | `camelCase`, verbo para funciones | `buildNativePlan`, `paintBadge`, `loadQueue` |
| Constantes de módulo inmutables | `UPPER_SNAKE` | `SCENE_LAYOUTS`, `NO_COVERS` |
| Ficheros | `kebab-case` (o `camelCase` donde la carpeta ya lo usa) | `scene-specs.ts`, `data-chart.ts` |
| Sin usar a propósito | prefijo `_` | `(_x) => …` en una estrategia que no usa su contexto |

- **Idioma:** identificadores en **inglés**; textos visibles, rutas del panel (`#/nueva`) y **comentarios en español**. Los términos de
  dominio sin traducción natural se dejan tal cual (`dossier`, `porquecae`).
- Abreviaturas solo las de uso universal o locales muy cortas (`W`, `H`, `r3`, `c` para el contexto de una etapa). Nada de `data2`, `tmp`.
- **Tablas constantes** (datos que no cambian: `MODES`, `SORTS`, `STATUS`) en `UPPER_SNAKE`, también si son locales. Las tablas de
  **etiquetas en español** del panel llevan el sufijo `_ES` (`CAT_ES`, `PUB_ES`).
- `$` solo para el selector del DOM del panel (`core/dom.js`). Nada de sufijos `_` para esquivar un nombre ocupado (`px_`, `fs_`): se elige
  un nombre que diga la diferencia (`padX`, `titleFs`).
- Sufijo **`Impl`** solo cuando un envoltorio público añade algo transversal a la implementación (p. ej. `buildNativePlan` → registro de
  huellas → `buildNativePlanImpl`).

## 4. Funciones

- **≤ 80 líneas**, **≤ 5 parámetros**, **anidamiento ≤ 4** y **complejidad ciclomática ≤ 20**. Si hacen falta más datos, un objeto de
  contexto **tipado** (`SceneCtx`, el contexto `c` de cada etapa de `buildNativePlan`).
- **Recibe solo lo que usa.** Nada de firmas «uniformes» con parámetros que se ignoran (salvo que la impone una interfaz polimórfica; entonces
  `_nombre`).
- **No reasigna sus parámetros** y no muta los de otros salvo que sea su propósito declarado (los constructores de nodos sí añaden hijos).
- **Asincronía:** una tarea devuelve su resultado; no asigna variables externas desde un `async` (es la causa de lecturas de valores viejos
  al reorganizar código).
- **Funciones que no usan su entorno** van al nivel del módulo (reutilizables y sin recrearse en cada llamada).

## 5. Polimorfismo en vez de `switch` largos

Cuando el comportamiento depende de un «tipo» (tipo de escena, modo de entrada, comando, bloque de rutas), cada variante es una función con la
**misma firma** en su propio módulo y un **registro** las reúne:

- Escenas: `SceneLayout` y `SCENE_LAYOUTS` (`native/composition/layouts/`).
- Modos de «Nueva publicación»: `features/editorial/create/modes/`.
- Rutas del editor de vídeo: `admin-videos/routes/` registradas por `registerAdminVideos`.

Añadir una variante = un fichero nuevo y una línea en el registro; el orquestador no cambia.

## 6. Reutilización

- Antes de escribir un ayudante, búscalo: texto y números en `@cms/domain/text` / `@cms/domain/num`; animación en `renderer/src/tween.ts`;
  pintura en `native/composition/paint.ts`; comparación de secretos en `apps/api/src/safe-eq.ts`.
- Si el mismo cuerpo aparece dos veces, se extrae; si las variantes difieren en algo, **no** se fusionan sin una prueba que lo cubra
  (p. ej. `+n.toFixed(3)` y `Math.round(x * 1000) / 1000` no dan siempre lo mismo).
- Una respuesta externa se **normaliza al recibirla** (valores por defecto en un único sitio) en vez de comprobar cada campo donde se usa.

## 7. Tipos

- Nada de `any` en producción: `unknown` y estrechamiento (o un tipo concreto). `as unknown as` solo en pruebas o en fronteras con un
  comentario que lo justifique (hoy quedan 14 `any` y 10 `as unknown as`, sobre todo en los clientes de APIs externas: a reducir).
- `import type` para lo que solo se usa como tipo.
- Tipos explícitos en las firmas exportadas; dentro, inferencia.

## 8. Errores

- Mensajes en español que digan **qué hacer** («Falta CREDENTIALS_ENCRYPTION_KEY: …»), con `cause` cuando se envuelve otro error.
- No se traga un error sin un comentario que diga por qué es seguro hacerlo.
- Lo reintentable se distingue de lo definitivo (p. ej. `AccountBusyError`).

## 9. Comentarios

- **JSDoc** en todo lo exportado y en cada módulo (`/** Qué contiene este módulo. */` en la primera línea). Hoy el 69 % de lo que exportan
  los `index.ts` de los paquetes no lo tiene (peores: `packages/ai`, `packages/renderer`): cada cambio que toque un export lo documenta.
- Explican el **porqué** (una decisión, un límite, un riesgo), no el qué que ya dice el código.
- Los `// oxlint-disable-next-line regla -- motivo` llevan siempre el motivo.

## 10. Panel (`apps/api/src/admin`, JavaScript de navegador)

- El DOM se construye con `el(...)`/`textContent`; **nunca** `innerHTML`, `eval` ni `new Function` (CSP `script-src 'self'`).
- Una pieza extraída de una vista recibe el **contexto de la vista** (`NV`, `RV`, `ED`…) como primer parámetro; las `let` compartidas van
  con getter/setter. Las secciones de un árbol `el(...)` se extraen como funciones que se evalúan en el mismo punto y orden.
- Estado de la sesión en `ui` (`core/state.js`); navegación en `core/router.js`.

## 11. Seguridad (el repositorio es público)

- Nunca tokens, ids de chat, IPs, usuarios de bots ni rutas privadas en código, tests, docs o logs.
- Peticiones a URLs de terceros con `fetchFollowing` (revalida cada redirección: SSRF); SQL siempre parametrizado; comandos con `execFile`
  (sin shell); secretos comparados con `safeEq`.
- Lo que escribe la IA no se ejecuta en el render: es un plan JSON validado.

## 12. Tests

- **Herméticos:** carpetas temporales nuevas (`mkdtemp`), nunca rutas fijas de `/tmp` que sobrevivan entre ejecuciones; sin red real; base
  de datos que acabe en `_test` y sea local.
- Un test comprueba lo que promete su nombre (si dice «no se pide…», comprueba que no se pidió).
- No se cambia un test para que pase un refactor: si falla, el refactor está mal.

## 13. Formato, lint y commits

- `npm run format` (oxfmt: ancho 120, comillas dobles, sin coma final) y `npm run lint` (oxlint): 0 errores.
- Las reglas de tamaño y estilo heredadas funcionan como **trinquete** (`tests/conventions.test.ts`): el número de infracciones por regla
  no puede subir; cuando baja, se actualiza la referencia (`UPDATE_CONVENTIONS=1 npx vitest run tests/conventions.test.ts`).
- Son **error** (no entran en el trinquete): `eqeqeq`, `no-var`, `prefer-const` y `typescript/consistent-type-imports` (los tipos se
  importan con `import type`; en tests se admite `typeof import("…")` dentro de `vi.mock`).
- Commits: Conventional Commits en español (`refactor(renderer): …`, `fix(api): …`).

## 14. Estado medido (12/12/2026)

Auditoría con la API del compilador sobre 357 ficheros de producción y 4802 funciones (`docs/VERIFIED.md`, V-317): 45 ficheros de más de
300 líneas, 153 funciones de más de 80 (la mayor, 792), 28 con más de 5 parámetros, 14 con anidamiento de más de 4, nombres de fichero sin
excepciones, tipos en PascalCase salvo `Layout_`, API exportada en inglés (4 de 2030 con palabras en español).

Tras integrar las ramas de los subagentes (V-318), el trinquete quedó en: `complexity` 87, `max-depth` 29, `max-lines` 30,
`max-lines-per-function` 137, `max-params` 28, `no-nested-ternary` 230, `no-shadow` 74, `consistent-function-scoping` 212,
`prefer-template` 81, `no-explicit-any` 14; `prefer-const` y `consistent-type-imports` en 0 y como error.
