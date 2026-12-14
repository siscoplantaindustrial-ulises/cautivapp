# Design system — cautivapp

Synced read-only from `app/globals.css`, `lib/brand/css.ts` (maps `theme.colores[clima]` to `--c-<token>`) and `bars/<bar>/theme.ts`. Only values found in those sources are listed. Tailwind semantic tokens (`bg-bg`, `text-primary`, …) point to the `--c-*` variables; the default Tailwind palette is removed.

Two fixed climas: `dia` (page default, warm paper, wine primary) and `noche` (`data-clima="noche"`: staff sidebar, kitchen; dark quebracho, amber). A nested `[data-clima]` paints its own bg/text.

## Colors — dia (`:root`, `[data-clima="dia"]`; source `bars/<bar>/theme.ts`)

| Token | Value | Usage |
|---|---|---|
| `--c-bg` | `#EDE2CC` | Page background (papel) |
| `--c-surface` | `#F8F1E3` | Cards (.papel / .filete) |
| `--c-text` | `#2A1A12` | Body text |
| `--c-text-muted` | `#6B5443` | Secondary text, .rotulo |
| `--c-primary` | `#6E1F1F` | Vino: focus ring, selection, key actions |
| `--c-on-primary` | `#F8F1E3` | Text on primary |
| `--c-accion` | `#6E1F1F` | Buttons and active selection (bordó) |
| `--c-on-accion` | `#F8F1E3` | Text on accion |
| `--c-danger` | `#A3261F` | Destructive / error |
| `--c-success` | `#2C6449` | Success |
| `--c-info` | `#285F8F` | Info |
| `--c-ornament` | `#8C6A4A` | Decorative flourishes, textures (non-text) |
| `--c-accent` | `#935B05` | Amber for states/details (insignia) |
| `--c-on-accent` | `#FBF5E8` | Text on accent |

## Colors — noche (`[data-clima="noche"]`; source `bars/<bar>/theme.ts`)

| Token | Value | Usage |
|---|---|---|
| `--c-bg` | `#1F1511` | Quebracho background (staff sidebar) |
| `--c-surface` | `#2E211A` | Dark wood panels, active nav item |
| `--c-text` | `#EFE4D0` | Text |
| `--c-text-muted` | `#C4AD8C` | Secondary text, inactive nav |
| `--c-primary` | `#E0A040` | Ámbar: focus ring |
| `--c-on-primary` | `#1F1511` | Text on primary |
| `--c-accion` | `#9B2F2F` | Buttons on dark wood |
| `--c-on-accion` | `#F8F1E3` | Text on accion |
| `--c-danger` | `#EC7A70` | Error |
| `--c-success` | `#6FBF8F` | Success |
| `--c-info` | `#7DB3E3` | Info |
| `--c-ornament` | `#B08A5E` | Flourishes |
| `--c-accent` | `#E0A040` | Lamp amber; active nav icon |
| `--c-on-accent` | `#1F1511` | Text on accent |

## Derived color

| Token | Value | Usage |
|---|---|---|
| `--color-rule` | `color-mix(in oklab, var(--c-text) 22%, transparent)` | Hairline borders (`border-rule`); source `app/globals.css` |

## Typography (source `app/globals.css`)

| Token | Value | Usage |
|---|---|---|
| `--font-sans` | `var(--font-archivo), ui-sans-serif, system-ui, sans-serif` | UI and body (Archivo) |
| `--font-display` | `var(--font-dm-serif), "DM Serif Display", ui-serif, Georgia, serif` | Titles (`.cartel`), logotype |
| `--font-serif` | `var(--font-alegreya), ui-serif, Georgia, serif` | Descriptive italics (Alegreya) |

- Base: `html{font-size:106.25%}` (17px); everything in rem.
- `.cartel`: display font, weight 400, line-height 1.08, letter-spacing 0, `text-wrap: balance` on h1–h3.
- `.rotulo`: sans 0.75rem / 600, letter-spacing 0.14em, uppercase, `--c-text-muted`.
- `.cifras`: `font-variant-numeric: tabular-nums` (prices, totals).
- Logotype (`components/logotipo.tsx`): display font, uppercase, tracking 0.16em; `sm`= text-xl.

## Radius (source `app/globals.css`)

| Token | Value | Usage |
|---|---|---|
| `--radius-sm` | `0.5rem` | Small chips |
| `--radius-md` | `0.75rem` | App default (`rounded-md`) |
| `--radius-lg` | `1rem` | Large controls |
| `--radius-xl` | `1.25rem` | Buttons (`rounded-xl`) |
| `--radius-2xl` | `1.5rem` | Cards (.papel, .kraft) |

## Shadows (source `app/globals.css`)

| Token | Value | Usage |
|---|---|---|
| `--shadow-sm` | `0 1px 2px color-mix(in oklab, var(--c-text) 10%, transparent)` | Active nav item |
| `--shadow-md` | `0 6px 16px -8px color-mix(in oklab, var(--c-text) 30%, transparent)` | Cards, buttons |
| `--shadow-lg` | `0 14px 32px -12px color-mix(in oklab, var(--c-text) 40%, transparent)` | Overlays |

## Spacing

No custom spacing tokens in `app/globals.css`; the app uses Tailwind v4's default scale (`--spacing` 0.25rem, framework default, not overridden). Touch targets: `min-h-11` (nav, pill tabs), `min-h-12` (buttons), `min-h-16` (bottom bar).

## Component rules (source `app/globals.css`, `components/nav/navegacion.tsx`, `components/staff-shell.tsx`)

- **Focus**: `:focus-visible{outline:3px solid var(--c-primary);outline-offset:3px;border-radius:4px}`.
- **Reduced motion**: animation/transition duration forced to 0.01ms.
- **Cream card `.papel`/`.filete`**: surface bg, `rounded-2xl`, 1px `--color-rule` border, inner edge shadow of ornament 34% + `--shadow-md`, paper grain. In noche: dark wood panel.
- **`.kraft`**: bg = bg 85% + ornament; ornament 40% border; `rounded-2xl`.
- **`.insignia`**: `bg-accent text-on-accent` amber badge.
- **Primary button**: `bg-accion text-on-accion`, `min-h-12`, `rounded-xl`, `font-semibold`, `active:scale-[0.97]`, `disabled:opacity-50`.
- **Danger button**: `border border-danger bg-surface/70 text-danger`, `min-h-12 rounded-xl px-5`.
- **Pill tab (staff)**: `min-h-11 rounded-full border border-rule px-4 font-semibold text-text-muted`; active = `border-accion bg-accion text-on-accion`.
- **Sidebar nav (`lateral`, noche)**: `min-h-11 rounded-lg px-3 text-[0.95rem] font-medium text-text-muted`; active = `bg-surface text-text shadow-sm ring-1 ring-rule` with icon `text-accent`. Icons: 24px grid, 1.8 stroke, flat line.
- **Counter dot**: `bg-danger text-white rounded-full h-5 min-w-5 text-xs font-bold`.
- **Staff header (mobile)**: noche, `border-b-2 border-accent/40`, `shadow-md`, logotype + `·` + title in `.cartel text-2xl`.
- **Section kicker**: `.rotulo`; sidebar header title `.rotulo text-accent`.
- **Print**: only `[data-imprimible]` stays, dark on white.
