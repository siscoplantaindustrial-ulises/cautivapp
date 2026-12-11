# promos-2x1-claro

Make the 2x1 promo explicit for bar staff: they found the panel preview hard to read. Rewrite the copy where the 2x1 shows up (panel form, waiter comanda, the staff and diner bills, diner Hoy). Behavior and prices stay the same. Copy lives in `bars/la-cautiva/copy.ts`.
Planned 11/12/2026 on branch `docs/planificacion-reservas-y-promos`. Implement on a feature branch from main. Related: `odd/tasks/promos.md` (engine, S6 2x1), `docs/features/promos.md`. Owner decisions: L2. Agent decisions: L3. Do this feature before `promo-libre`, because both touch `components/promos-panel/formulario-promo.tsx`.

## Specs

- S1. Problem. User (L1): "otra cosa que me han comentado es que para ellos se ve poco intuitivo el tema del 2x1 [Image #1] en la imagen te muestro como lo ven ellos, yo entiendo que se trata de la promocion porque la programe yo xd asique lo tengo claro, pero hay que dejarlo explicito para los empleados del bar." The photo shows `/panel/promos`, block "Así quedarían los precios", for a 2x1 on "Fernet Jarra": "1 unidad: $ 14.000 → $ 14.000" and "2 unidades: $ 28.000 → $ 14.000".
- S2. Panel form. Owner (L2): "Formulario de promos del panel (nombre del tipo + vista previa de la foto)". Both the 2x1 type name in the selector and the "Así quedarían los precios" preview must say what the promo does.
- S3. Preview format. Owner (L2) picked the phrase format: "Frases: 'Pide 1 → paga $14.000 (sin promo todavía)' / 'Pide 2 → paga $14.000 en vez de $28.000: la 2.ª sale gratis'". Not chosen: "Tabla: Cantidad | Precio normal | Paga | Ahorra".
- S4. Waiter comanda. Owner (L2): "Comanda del mozo al cargar (ej. '2x1: la 2.ª sale gratis')".
- S5. Bills. Owner (L2): "Cuenta del mozo y del comensal (línea 'Promo 2x1 −$14.000')". Owner (L5): "las demas promos tambien llevan su propia linea": percent and amount promos also get their own discount line in the waiter and diner bill (overrides promos S12 for every promo type).
- S6. Diner Hoy. Owner (L2): "Sección Hoy del comensal".
- S7. Out of scope: any change to how promo prices are computed (`odd/tasks/promos.md` S6, L3c). Percent and amount promos change only in the bill line (S5, L5).

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S3 | Panel: 2x1 type label and the "Así quedarían los precios" preview in phrases (S3), keeping the existing preview for percent and amount. Update `components/promos-panel/promos-panel.test.tsx`. Surfaces: `components/promos-panel/`, `convex/_lib/promos.ts` (only `vistaPrevia` if it needs the data), `bars/la-cautiva/copy.ts`. gentle-ai-worker. Risk: none | e9afe9a (selector-only key `tiposSelector`; list line keeps the short "2x1", see L4) |
| T2 | S4-S6 | Staff and diner surfaces: the comanda hint when a product being loaded has an active 2x1 (S4), the bill line in the waiter and diner bill for every promo type (S5, L5), and the 2x1 wording in Hoy (S6). Surfaces: the comanda, cuenta and Hoy components (`components/promos/`, the waiter comanda and bill components), `bars/la-cautiva/copy.ts`, their tests. gentle-ai-worker. Risk: item 3 if it changes shared bill rendering used by pago-por-items | — |
| T3 | S1-S7 | Docs: `docs/features/promos.md` (copy and what the diner now sees in the bill), `docs/guia-de-uso.md` if it describes promos. gentle-ai-worker | — |

## Log

- L1. User request (11/12/2026), verbatim: "Tenemos varios cambios a implementar asiq necesito que bajemos todo a documentacion para hacerlo en varias sesiones. Primero que nada me piden ver las mesas reservadas en el mes, un historial quizas podria servirnos, luego tenemos un tema con las promos, lo que es por ejemplo "pizza libre" no podemos hacerla pq no esta la opcion, solo hemos puesto 2x1 y descuentos, falta la opcion esta de x comida libre, donde se marcan las comidas que entran dentro de esto y solo se cobra un monton fijo por este. ojo como lo implementamos te cuento por que: supongamos que hoy hay pizza libre como dije en el ejemplo, por lo que marcamos todas las pizzas como que entran en la promo, pero que pasa si alguien pide una pizza normal por fuera de esta promo, digamos solo quiere comer una pizza y ya, tiene que poder pagar el monto real de la pizza y no la promocion, porque el precio varia. otra cosa que me han comentado es que para ellos se ve poco intuitivo el tema del 2x1 [Image #1] en la imagen te muestro como lo ven ellos, yo entiendo que se trata de la promocion porque la programe yo xd asique lo tengo claro, pero hay que dejarlo explicito para los empleados del bar. organizamos todo y luego mando las tareas para arrancar a trabajar"
- L2. Owner decisions (gentle_ui form "Decisiones: historial de reservas, promo libre y 2x1 claro", 11/12/2026):
  - Where: "Formulario de promos del panel (nombre del tipo + vista previa de la foto)", "Comanda del mozo al cargar (ej. '2x1: la 2.ª sale gratis')", "Cuenta del mozo y del comensal (línea 'Promo 2x1 −$14.000')", "Sección Hoy del comensal".
  - Format: "Frases: 'Pide 1 → paga $14.000 (sin promo todavía)' / 'Pide 2 → paga $14.000 en vez de $28.000: la 2.ª sale gratis'".
  - Docs: "Rama nueva desde main solo para los docs y commit ahí".
- L3. Agent decisions, which the owner can override:
  - (a) S5 overrides promos S12 ("no per-item display in the diner's bill") for 2x1 only. Percent and amount promos keep their current display. Open question for the owner: should they get the same line?
  - (b) The preview shows 1 and 2 units (S3), using the real menu price of each affected product, like today's preview.
  - (c) Amounts use the existing money format of the app (`$ 14.000`); the owner's examples are wording, not number formatting.
- L4. T1 done (feature/promos-2x1-claro, e9afe9a). Agent decision: the selector shows "2x1 (la 2.ª sale gratis)" through a new `tiposSelector` copy key; `tipos.dosPorUno` stays "2x1" so the promo list line (`{tipo} · 2x1`) does not repeat it. New keys in `bars/types.ts` (`PromosPanelCopy`). Evidence: `npx vitest run components/promos-panel`: RED 2 failed, then GREEN 18 passed; eslint clean; tsc only reports pre-existing missing Next `LayoutProps`/`PageProps` types in `app/**`.
- L5. Owner (session 2), verbatim: "avanza con la T2, y las demas promos tambien llevan su propia linea". Answers L3a: every promo type (2x1, percent, amount) gets its own discount line in the waiter and diner bill. S5, S7 and T2 updated.
