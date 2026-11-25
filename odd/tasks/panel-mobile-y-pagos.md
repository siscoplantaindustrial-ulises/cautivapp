# panel-mobile-y-pagos

Make the panel usable on a phone, and let staff resolve a payment under review using a plain-language explanation. Branch `feature/panel-mobile-y-pagos`, stacked on `feature/panel-contadores` (d8ac3fe, PR #19).
Source: the owner's report with a phone screenshot of /panel/pagos (L1). Two independent units: T1 (shell and nav) and T2 (payment review).

## Specs

- S1. "claramente el panel no esta hecho para mobile pq se ve horrible, no es tu culpa, lo definimos asi desde el comienzo no hay problema, pero habria que ajustarlo".
  - Below `md`, the panel uses a bottom bar ("Barra abajo con las 4 principales + "Más" (Recomendado)"). The bar holds the member's first 4 visible tabs of Salón, Take away, Viandas and Pagos, each with its counter, plus "Más". "Más" opens the rest of the tabs and shows the sum of their counters.
  - The push preferences card no longer sits above the content on the phone; it moves inside "Más" (L3).
  - At about 380px wide, no panel page overflows or cuts text.
  - Desktop (`md+`) keeps the sidebar.
- S2. "en pagos habia un circulito pq habia una revision ... no tenemos ningun boton disponible para marcar como solucionado". A payment under review gets "Marcar como solucionado" with a mandatory short motivo ("Sí, motivo corto obligatorio (Recomendado)"). Resolving clears the review, which drops the Pagos counter. The action is audited with who, when, the motivo and the previous review. Permission `payments.refund`.
- S3. "el texto que muestra la tarjeta es bastante tecnico y puede dejar confundidos a los empleados, una explicacion corta y conciza de cual es la revision bastara". Each review kind shows one short sentence in plain Spanish that says what happened and what to do. The Mercado Pago id and the technical detail stay available but secondary. Existing reviews without a code still get a plain sentence.
- S4. The owner's case is a payment that had expired and that Mercado Pago later cancelled, with no money involved. Owner's choice: "Sí, que no generen revisión (Recomendado)". A "canceled" status from Mercado Pago on an already expired payment is ignored, with no review and no aviso. Every other review cause stays as it is.

- S5. "esta seccion en cocina se va, la cocina se usa SI O SI en pc asiq es al pedo los avisos ahi". The "Avisos" push preferences card is removed from /cocina.

## Tasks

- T1 [S1] Panel shell on mobile: bottom bar with the 4 main tabs plus "Más" (sheet with the rest, the push preferences and the summed counter), and overflow fixes on the panel pages except Pagos. Route: gentle-ai-worker, in parallel with T2. Done, commit bb7c4d4. Owner checked it on the phone (L6).
- T2 [S2-S4] Payment review:
  - Store a review code.
  - Write a plain-language text per code, with a fallback for existing rows.
  - Add a `resolverRevision` mutation with motivo and audit.
  - Ignore "canceled" on an expired payment.
  - Pagos card: the button and form, plus its mobile overflow fix.
  Route: gentle-ai-worker, in parallel with T1. Risk: item 1 (payment processing state, and what gets flagged). Done, commit a7ce120 (its own commit for review).
- T3 [S2 S4] Independent verification of T2. Route: gentle-ai-verify. PASS on S2, S3 and S4, with no blockers (203 focused tests). Non-blocking: if Mercado Pago sends the same bad cause again after a resolve, the payment is flagged again. Possible follow-up: remember resolved causes per MP id.
- T4 Docs, full checks, and the owner's phone check. Route: inline. Full checks: suite 1381/1381; lint, typecheck and `next build` clean. Docs: `docs/features/pagos-mercadopago.md` R5. Owner phone check passed (L6).
- T5 [S5] Remove the push preferences section from /cocina (`app/cocina/page.tsx`). Who receives pushes does not change. Route: inline. Risk: none. Done, commit 8ab29cf.

## Log

- L1 (25/11/2026, user, with a screenshot of /panel/pagos on a phone): "claramente el panel no esta hecho para mobile pq se ve horrible, no es tu culpa, lo definimos asi desde el comienzo no hay problema, pero habria que ajustarlo. antes de hacerlo hace los prs correspondientes a lo que terminaste recien, en prs separados para que no sean tan gigantes. otra cosa a hacer despues es en pagos habia un circulito pq habia una revision, en este caso era un pago que vencio por time out, no tenemos ningun boton disponible para marcar como solucionado, ademas el texto que muestra la tarjeta es bastante tecnico y puede dejar confundidos a los empleados, una explicacion corta y conciza de cual es la revision bastara". The PRs were opened as #16-#19, stacked to main.
- L2 (25/11/2026, user decisions): Menú celular: "Barra abajo con las 4 principales + "Más" (Recomendado)". Solucionado: "Sí, motivo corto obligatorio (Recomendado)". Vencidos: "Sí, que no generen revisión (Recomendado)".
- L3 (exploration and agent decisions):
  - Mobile overflow:
    - `components/staff-marco.tsx:52` `main` has `overflow-hidden`, so content is cut.
    - `components/nav/navegacion.tsx:30-34` lateral items lack `whitespace-nowrap`.
    - The push block is mounted above children (`components/acceso/cuerpo-staff.tsx:144`).
    - The Pagos card (`components/pagos-panel/pantalla-pagos.tsx:77-91`) has no `min-w-0` or `break-words`.
  - Reviews:
    - `payments.revision` is `{motivo, en}` with free text (`convex/schema.ts:462`).
    - The only writer is `marcarRevision` (`convex/_lib/pagosProceso.ts:49-63`). Its causes are at `pagosProceso.ts:127-182` and `convex/_lib/pagosOrden.ts:199-201`.
    - There is no resolver.
    - The owner's case is the `pagosProceso.ts:162` mismatch, "canceled" on "expired".
    - The audit catalog is in `convex/_lib/auditCatalog.ts`.
  - Agent decisions:
    - Add an optional `codigo` to `revision`, with text fallback by motivo prefix for old rows.
    - Resolving clears `revision`; the audit keeps the previous value.
    - The push preferences move into "Más".
    - With fewer than 4 main tabs visible, the bar fills with the next visible tabs.
- L4 (25/11/2026, user, with a screenshot of the Avisos card on /cocina): "esta seccion en cocina se va, la cocina se usa SI O SI en pc asiq es al pedo los avisos ahi"
- L5 (workers):
  - T1 and T2 were built in parallel.
  - T1's RED for `lib/panel/barra` was not observed (test and code were written together), and neither was T2's RED for `explicarRevision`. RED was observed for the review codes, S4, and `resolverRevision`.
  - T1 restored 5 of its own files after a corrupting patch script.
  - S4 guard: `aplicarPago` returns early when `pago.status === "canceled"` and the attempt is `expired`, leaving `TRANSICIONES` untouched.
  - The parent added the `payments.revisionResolve` audit label to copy.ts, because that file was T1's surface.
- L6 (25/11/2026, user): "listo todo, funciona de 10, commit push y merge, los pr por separados para mejor lectura". Delivery: separate stacked PRs, then merge in order.
