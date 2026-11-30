# blindaje-qa

Full QA pass per actor (comensal, mozo, cocina, barra, panel): every option and flow tested, plus "anti-tontos" abuse/nonsense cases, and every bug found gets fixed.
Branch `feature/blindaje-qa` from main fb711b7. Phase 1 (T1-T4) writes failing tests only (new files, disjoint per actor) and reports bugs; phase 2 (T5) fixes them grouped by module; T6 is the browser walkthrough.

## Specs

- S1. Coverage per actor. User: "necesito que corras 1 (o varios) agente/s por actor de la app y pruebes absolutamente todas las funcionalidades que hay y sus flujos, para ver que todo ande bien, cliente, mozo, cocina, barra, panel."
- S2. Every option. User: "todas las opciones que tiene cada actor deben ser probadas"
- S3. Anti-tontos. User: "necesito que ademas hagas tests anti tontos, cosas que vos decis "por que el usuario haria esto?? no tiene sentido" pero que rompen o traban la app o ux, necesito que este todo blindado"
- S4. Bugs get fixed. User decision: "Encontrar y arreglar (blindar)"
- S5. Test kind. User decision: "Automatizadas + recorrida en navegador"
- S6. Data. User decision: "Convex de desarrollo hidden-elk-811" (real runs may create orders, payments, reservations and users there; Mercado Pago only with test cards).
- S7. Closing a table with unprepared items (K1, M4, M5). Question: "Si el mozo cierra una mesa que todavía tiene pedidos sin preparar en cocina o barra, ¿qué pasa con esos pedidos?" User: "Al cerrar se anulan solos" — option text: "Los ítems no preparados se anulan con motivo "mesa cerrada" y queda registrado en auditoría; desaparecen de la cola."
- S8. Kitchen and money (M9). User: "No, cocina no ve plata" — option text: "La cuenta con importes queda solo para mozo, encargado y dueño."
- S9. Rejecting a paid online take-away (P1). User: "Devolución automática por MP" — option text: "Al rechazar se devuelve el total por Mercado Pago y queda auditado."
- S10. Lowering reservation tables or window below what is booked (P6, P7). User: "no se puede hacer eso".

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S3, S5 | Comensal (`app/(comensal)/**`: carta, mesa, cuenta, pago, llamar mozo, reservar/reserva, take-away, viandas, QR entry): new `convex/qaComensal.test.ts`, RED-only, bug report. gentle-ai-worker | RED done (L4), committed with T5 fixes |
| T2 | S1-S3, S5 | Mozo (`app/mozo/**`: salón, mesa, comandas, descuentos, cobros, llamados, anulaciones): new `convex/qaMozo.test.ts`, RED-only, bug report. gentle-ai-worker | RED done (L4), committed with T5 fixes |
| T3 | S1-S3, S5 | Cocina y barra (`app/cocina/**`, sectores, cola, flujo de estados): new `convex/qaCocina.test.ts`, RED-only, bug report. gentle-ai-worker | RED done (L4), committed with T5 fixes |
| T4 | S1-S3, S5 | Panel (`app/panel/**`: carta, salón, QR, pedidos, reservas, viandas, promos, descuentos, pagos, roles, usuarios, auditoría): new `convex/qaPanel.test.ts`, RED-only, bug report. gentle-ai-worker | RED done (L4), committed with T5 fixes |
| T5a | S4, S7, S8 | Mesa y cocina: M1-M9, K1-K12, U1-U4 (orders, mesas, descuentos, cocina, comandas + mozo/cocina UI). gentle-ai-worker. Risk: item 3 (shared orders/cocina), item 2 (M9 permission) | 99251dc |
| T5b | S4 | Comensal y take-away: C2, C4-C11, P2, P15, P16 + comensal UX list (takeaway, llamados, personas, customers, _lib/pedidos, pagosMesaPago + diner UI). gentle-ai-worker. Risk: item 3 (_lib/pedidos shared with comandas) | 0975bdd |
| T5c | S4, S10 | Reservas: C1, C3, P6, P7 + reservar UI. gentle-ai-worker. Risk: item 2 (C3 push endpoint SSRF) | 65fb74d |
| T5d | S4 | Panel: P3-P5, P8-P14, P17, P18, P20 (viandasMenu, promos, products, categories, configuracion, roles + editor-menu UI). gentle-ai-worker. Risk: item 2 (P13/P14 roles) | eb14056 |
| T5e | S4, S9 | Take-away paid reject auto-refund P1 + accept audit P19 (takeawayPanel, devoluciones path). Runs after T5b and T5d. gentle-ai-worker. Risk: item 1 (money movement) | pending |
| T5f | S4 | Leftovers: staff push subscription accepts any https host (`convex/_lib/avisos.ts` validSubscription, same gap as C3); `lib/mesa-comensal/soy.ts` nombreDePersona counts UTF-16 units. gentle-ai-worker. Risk: item 2 (SSRF) | pending |
| T6 | S1-S3, S5, S6 | Browser walkthrough per actor against dev `hidden-elk-811` (parent, `browser` tool; staff screens need the user's login) | n/a |
| T7 | S1-S6 | Full suite (lint, typecheck, vitest, e2e) green; per-actor report | pending |

## Log

- L1. User request (verbatim): "necesito que corras 1 (o varios) agente/s por actor de la app y pruebes absolutamente todas las funcionalidades que hay y sus flujos, para ver que todo ande bien, cliente, mozo, cocina, barra, panel. todas las opciones que tiene cada actor deben ser probadas y necesito que ademas hagas tests anti tontos, cosas que vos decis "por que el usuario haria esto?? no tiene sentido" pero que rompen o traban la app o ux, necesito que este todo blindado"
- L2. User decisions: "Encontrar y arreglar (blindar)"; "Automatizadas + recorrida en navegador"; "Convex de desarrollo hidden-elk-811".
- L3. Agent decision: phase 1 writers only add new test files (disjoint), so four writers run in parallel without touching shared `convex/*.ts`; fixes come after triage because orders, pagosMesa and descuentos are shared across actors.
- L4. Phase 1 evidence. Three workers hit a provider rate_limit and were relaunched on their partial files. Results: qaComensal 133 tests / 11 BUG failing (C1-C11); qaMozo 115 / 9 (M1-M9); qaCocina 39 / 6 (K1-K6); qaPanel 223 / 19 (P1-P19). Parent spot check `npx vitest run convex/qaComensal.test.ts convex/qaMozo.test.ts convex/qaCocina.test.ts`: 26 failed, all `BUG:` tests. Read-only UX findings: K7-K12, U1-U4, P20-P21, plus the comensal UX list (pagar-mesa guards, reservar personas input and stuck submit, llamar-mozo maxLength, viandas qty NaN, seguimiento pay guards). Overlaps: K1=M4 (closed table stays in kitchen queue), M5 related. Needs owner decision before fixing: K1/M4/M5, M9, P1, P6/P7.
- L5. Owner decisions (verbatim answers): closed table → "Al cerrar se anulan solos"; kitchen bill → "No, cocina no ve plata"; paid take-away reject → "Devolución automática por MP"; reservation capacity below booked → "no se puede hacer eso". Agent decisions: P10/P11 block deleting a product/category used by a non-deleted promo with a clear message; K7 adds a confirm only to the bulk "Todo listo", single "Listo" stays one tap (kitchen speed). Fix waves of two writers to avoid the rate_limit seen in L4.
- L6. T5a-T5d evidence: workers report GREEN on their QA files; parent spot checks: typecheck clean after T5a/T5b; `npx vitest run convex/qaComensal.test.ts convex/qaPanel.test.ts convex/reservasPanel.test.ts` → 376 passed, 2 failed (P1, P19 only). Worker full `npm test` after T5d: 2994 passed, 2 failed (P1, P19). Agent decisions by workers: C1 rejects the duplicate (returning the existing token would leak the link to anyone with the phone); K3 marks pending items listo on manual order-ready; paid-but-unprepared items on a closed table are hidden, not voided (voiding needs a refund). Slice: 4 commits, ~6.5k authored lines (tests are most of it); delivery shape chosen at publish time.
