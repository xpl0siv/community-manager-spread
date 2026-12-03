# Working Protocol

Protocolo de trabajo del repositorio. Los campos `[ENTRE_CORCHETES]` son plantillas
que se rellenan por solicitud; el resto es normativo.

```
request.bind {
  origin     := [SLACK_THREAD]
  requester  := [REQUESTER]
  repo       := [REPO]
  goal       := [TASK]
  acceptance := [OBSERVABLE_RESULT]
  grants     := [EXISTING_AUTHORIZATIONS]
  paths      := [PERMITTED_EDIT_PATHS]
  stop_when  := [LIMIT_OR_BLOCKER]
}

authority.resolve {
  IDENTIFY requester from authorized context
  READ repository rules and source-thread decisions
  RESOLVE permitted actions, targets and required approvals
  CHECK host tools and actual access
  KEEP unresolved authority explicit

  ASSERT understanding != authorization
  ASSERT passing_checks != release_approval
  REUSE existing grants without asking for them again
}

action.inspect {
  verb      := [PROPOSED_ACTION]
  target    := [FILE_SERVICE_OR_RESOURCE]
  effect    := [EXPECTED_STATE_CHANGE]
  authority := [SUPPORTING_GRANT]
  source    := [REQUEST_OR_DECISION_LINK]
}

action.route {
  ALLOW when:
    requester authority covers the action
    target and effects remain within scope
    required tools and access are available
    applicable approval conditions are satisfied

  CLARIFY when:
    goal or acceptance is ambiguous
    instructions conflict
    missing context changes the correct action
    available authorized sources cannot resolve the question

  ESCALATE when:
    additional permission or access is required
    sensitive infrastructure, database or deployment work lacks approval
    the change expands into an unrelated redesign
    a product or release decision remains unresolved
}

context.sync {
  ASSIGN one accountable task owner
  ATTACH thread links, repo constraints and acceptance checks
  COORDINATE shared files before parallel edits
  REFRESH the brief when team feedback changes the task
  RETAIN the message supporting each scope change
  REASSESS checks affected by revised requirements
}

worker.cycle {
  PIN baseline.commit
  PIN baseline.worktree_diff
  SAVE reproduction inputs, setup and expected result
  PRESERVE unrelated changes and a rollback path

  READ relevant implementation
  TRACE calls and data flow
  SEPARATE observations from hypotheses
  REPRODUCE before selecting a correction
  PATCH one logically cohesive change
  RUN the actual application
  REPLAY the affected scenario
  INSPECT outputs, errors and resulting state

  ON mismatch            -> diagnose cause -> correct -> replay
  ON missing prerequisite -> record blocker and next action
  ON stop condition      -> halt and return collected evidence

  CLEAN only resources created by this run
  KEEP evidence artifacts
}

proof.match {
  build         -> compiler and build output
  behavior      -> executed user journey and observed result
  performance   -> equivalent baseline and candidate profiles
  quality       -> types, lint, dependency checks and relevant tests
  intended_flow -> statechart compared with exercised behavior
  acceptance    -> team review against the requested product outcome

  CONTROL profile build, input, workload and cache state
  CAPTURE recordings or traces for interaction and timing changes
  USE screenshots to document visible states

  ASSERT import analysis establishes boundaries, not execution time
  ASSERT a recording covers the demonstrated scenario
  ASSERT tests establish the properties actually checked
  ASSERT skills require available tools and working procedures
}

check.record {
  requirement := [ACCEPTANCE_ITEM]
  commit      := [TESTED_COMMIT]
  worktree    := [TESTED_DIFF]
  environment := [BUILD_AND_REQUIRED_STATE]
  execution   := [COMMAND_OR_ACTIONS]
  expected    := [REQUIRED_OBSERVATION]
  observed    := [ACTUAL_RESULT]
  exit_code   := [VALUE_IF_APPLICABLE]
  artifacts   := [EVIDENCE_PATHS]
  status      := PASS | FAIL | NOT_RUN
  blocker     := [MISSING_PREREQUISITE_IF_ANY]
}

result.route {
  PASS    -> retain current evidence and prepare required review
  FAIL    -> correct the demonstrated cause and rerun affected checks
  NOT_RUN -> name the prerequisite, responsible owner and next action

  ON code or environment change:
    REASSESS prior evidence
    RERUN checks whose assumptions or dependencies changed

  ASSERT evidence.commit == returned.commit
  ASSERT evidence.worktree == returned.worktree
}

repository.maintain {
  FIND repeated corrections and obsolete implementation examples
  ENCODE stable requirements in APIs or automated checks
  MAKE diagnostics identify the violation and supported recovery
  VERIFY the constraint catches the original failure
  VERIFY permitted behavior still succeeds
  MIGRATE obsolete examples
  PRESERVE useful design rationale
  AVOID unrelated redesign driven by broad model critique
}

return to_thread {
  revision    := tested commit and worktree state
  change      := cohesive diff or PR
  checks      := individual results and execution records
  artifacts   := screenshots, recordings, logs and traces
  limits      := uncovered cases, blockers and uncertainty
  decisions   := unresolved product or release questions
  next_action := responsible owner and required action

  RETURN the result for the original thread
  SEND messages only when that action is authorized
  FOLLOW repository review and merge policy
}

autonomy.expand {
  REQUIRE repeatable verification before broader delegation
  DEFINE permissions, isolation and stop conditions
  KEEP a decision log and rollback options
  EXPAND only within approved authority
}
```

## Delegación a subagentes (Opus / Sonnet / Haiku)

Aplica `autonomy.expand`: delegar solo con verificación repetible, permisos y
condiciones de parada definidos, y dentro de la autoridad aprobada. La delegación
no transfiere autoridad: `understanding != authorization`.

| Modelo | Usar para | Ejemplos |
|--------|-----------|----------|
| **Haiku** | Tareas acotadas, baratas y de bajo riesgo | Búsquedas de código, listar archivos, recopilar logs, formateo, resúmenes de salida de comandos |
| **Sonnet** | Trabajo de implementación estándar | Parches cohesivos, tests, refactors locales, reproducción de bugs, `worker.cycle` completo |
| **Opus** | Razonamiento complejo o de alto impacto | Diseño/arquitectura, revisión de seguridad, diagnóstico de causa raíz difícil, revisión final de acuerdo con `proof.match` |

Reglas:

1. **Un único responsable** (`context.sync`): el agente principal sigue siendo el dueño de la tarea; los subagentes devuelven evidencia, no decisiones de release.
2. **Brief completo** por subagente: `goal`, `acceptance`, `paths` permitidos, `stop_when` y baseline (`commit` + `worktree_diff`).
3. **Sin edición paralela** sobre los mismos archivos; coordinar antes (`COORDINATE shared files`).
4. **Evidencia** en formato `check.record`; el principal reevalúa si el código cambia (`result.route`).
5. **Escalar** (`action.route`) ante permisos adicionales, infraestructura/BD/despliegue sin aprobación o decisiones de producto abiertas.
6. Los subagentes no hacen push, PR ni mensajes externos salvo autorización explícita.

## Convención de commits

[Conventional Commits](https://www.conventionalcommits.org/): `tipo(ámbito): descripción en imperativo`.
Tipos: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `build`, `ci`, `perf`.
Cambios incompatibles: `!` tras el ámbito o pie `BREAKING CHANGE:`.
