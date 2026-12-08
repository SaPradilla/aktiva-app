<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Constancia architecture
- Real accounts use Supabase Auth and Postgres through `AppProvider` in `src/lib/app-store.tsx` (mounted in `__root.tsx`), and only the demo user stores app data in localStorage. Why: real accounts need cross-device access and the demo must work offline.
- `RepositorioUsuario` defines async loading and saving, and `RepositorioSupabase` stores one versioned `UserData` JSON document per user. Why: each save is atomic, concurrent writes are detected, and the stored format and domain rules stay compatible.
- Gamification values live only in `src/config/gamification.ts`; pure rule logic lives in `src/lib/engine.ts` and is computed from the completion history, never stored as totals. Why: rules must be changeable without touching logic, and stats must stay consistent.
- The app context object is kept on `globalThis` so hot reloads reuse it. Why: a re-created context splits provider and consumers and crashes every signed-in page.
- Today, all habits and goal detail share `ItemRow`; editing uses a single `EditSheet` in the authenticated layout and store edit actions. Why: completion and editing remain independent and consistent across views.
- Habit schedule revisions retain an ordered effective-day history, with a baseline for legacy habits and same-day pending revisions replaced. Changes that include today apply today; changes that drop today apply tomorrow. Why: today's completion and points are never invalidated, and past scheduling survives repeated edits and reloads.
- Keep global visual roles in CSS semantic tokens and the shared Brand component; the favicon reproduces the same supplied mark. Why: identity changes must not touch storage keys, calculation logic or navigation.
- Core is object-oriented: domain classes (`Accion` → `Tarea`, `Habito`; `Objetivo`; `RegistroCompletados`) in `src/lib/models.ts`, rules in `MotorGamificacion` (`engine.ts`), data-change rules in `CuentaUsuario` (`src/lib/cuenta.ts`) and persistence in `RepositorioLocal` (`storage.ts`) and `RepositorioSupabase` (`repositorio-supabase.ts`). Classes wrap the plain stored objects and never change the saved format; the exported functions are thin wrappers. Why: the course requires OOP and stored data must stay compatible.
