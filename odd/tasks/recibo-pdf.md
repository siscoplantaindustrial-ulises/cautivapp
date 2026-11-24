# recibo-pdf

Downloadable internal payment receipt (PDF) for every approved or manually registered payment, scoped to what exists today: take-away, viandas and manual payments. Source spec: `docs/features/recibo-pdf.md`. Branch `feature/recibo-pdf` from main aa30586.
Mesa receipts, "cuenta completa", tips, discounts, per-item partial payments and email are out of scope until their features exist (L2).

## Specs

- S1. Spec 2: "PDF con establecimiento, fecha y hora, número de operación, canal, consumos pagados, descuentos, propina, total, medio y estado." Today: establishment = bar name plus optional address and CUIT (L2); "número de operación" = Mercado Pago order/transaction id for online payments, the receipt number for manual ones; "canal" = take-away or viandas; discounts and tip are not shown while no data exists for them.
- S1b. Visual reference from the owner (L4, image "algo asi tenia en mente para el ticket que saldria"): a narrow paper till-receipt look, monospaced type. Top, centered: SHOP NAME in bold caps, then "Address: …" and "Telp. …" lines. Rows of asterisks (`* * * * *`) separate the blocks. Centered title ("CASH RECEIPT" in the reference). Two columns "Description" / "Price" with one row per item. "Total" in big bold with the amount right-aligned, then the payment method and amounts. A block with the card / "Approval Code #123456" (here: medio and número de operación). Centered "THANK YOU!", then a barcode at the bottom. Today's adaptation: Spanish copy taken from the bar config, an optional phone next to address and CUIT, no cash given or change (not stored), the S2 legend always visible, and the barcode encodes the receipt number.
- S1c. L8: "dale estetica de papel cortado y la tinta medio gastada como si fuese realmente impreso tipo asi" (reference image: a till receipt floating on a light background, with serrated/scalloped top and bottom cut edges, a crumpled paper texture and a soft shadow). The PDF draws the paper as a serrated sheet with facets and a shadow, and the ink slightly worn: dark gray, with varying strength and small specks of missing ink. Everything stays legible (S13), and the S2 legend and the barcode included.
- S2. Leyenda: "Comprobante interno de pago. No válido como factura." visible on every receipt (spec 13: "Que se lo tome como factura: leyenda visible.").
- S3. Spec 2: "Descarga al terminar de pagar, desde el enlace de seguimiento y desde Mi cuenta." Today: the take-away tracking page (also the Mercado Pago return page), the viandas page / Mi cuenta for the customer who ordered the vianda.
- S4. RF1: "Recibo por pago y recibo de cuenta completa." Today only "recibo por pago"; "cuenta completa" (R3) waits for mesas-y-sesiones / pago-en-mesa.
- S5. RF2: "Numeración correlativa." One global sequence, no gaps or duplicates, refund receipts included.
- S6. R1: "Solo se genera para pagos aprobados o registrados manualmente."
- S7. R2: "Un pago parcial lista solo lo que cubre." Today a payment covers its whole order; per-item coverage waits for pago-por-items.
- S8. R4: "Un recibo de mesa solo se descarga con acceso válido de esa sesión o desde la cuenta de quien pagó." Today's equivalent: a receipt is only readable with the order's tracking token, from the account of the customer who owns the order, or by staff with `payments.register`. Spec 11: "Recibo de otra mesa con id alterado → no encontrado." (an altered token or id returns not found, never another order's receipt).
- S9. R5: "Los importes salen del pago registrado, no de la carta actual." Spec 11: "Cambio de precio posterior no altera un recibo." The receipt is an immutable snapshot taken when it is issued.
- S10. R6: "Una devolución posterior se refleja en un recibo nuevo; el original no cambia."
- S11. Spec 7: "el personal con `payments.register` puede reimprimir."
- S12. Spec 9: "Si falla la generación, el pago sigue aprobado y se reintenta."
- S13. Spec 10: "Reglas con test; PDF legible en celular."
- S14. Spec 3: "Factura electrónica." is out of scope; email sending is out of scope for now (L2).

## Tasks

- T1 [S1 S4-S10 S12] Backend: `recibos` table + correlative counter, idempotent issuing on approved online payment, manual payment and approved refund, immutable snapshot, token/customer/staff read queries, tests. Route: gentle-ai-worker. Risk: item 2 (receipt access). Done, commit db5387d (suite 1157/1157).
- T2 [S1 S1b S2 S3 S11 S13] Bar `direccion`/`cuit`/`telefono` optional config, ticket-style layout per S1b, PDF rendering (new dependency), download buttons on take-away tracking, viandas / Mi cuenta and panel pagos (reprint). Route: gentle-ai-worker after T1. Risk: item 5 (dependency). Done, commits e61daf2, 869fe2b, 7d05093.
- T5 [S1c S13] Printed-paper look: serrated cut, crumpled texture, shadow, worn ink. Route: inline. Done in the commit closing L9.
- T3 [S5 S6 S8-S10 S12] Independent verify of T1. Route: gentle-ai-verify. Done: PASS on every S#, no blockers (L6).
- T4 [S2 S13 S14] Docs (spec alcance, entornos/bar config) and phone check of the PDF. Route: inline. Docs done in the commit closing this log; phone check pending (owner).

## Log

- L1 (24/11/2026, user): "mergeame las ramas pendientes y arranca con la feat recibo-pdf"
- L2 (24/11/2026, user decisions): alcance "Lo que existe hoy (recomendado)" — recibos de take-away, viandas y cobros manuales, con numeración correlativa, snapshot inmutable y recibo nuevo por devolución; mesa, cuenta completa, propina y descuentos se suman cuando lleguen esas features. Email: "Afuera por ahora (recomendado)". Datos del bar: "Nombre, dirección y CUIT" — dirección y CUIT quedan vacíos hasta que el dueño los pase.
- L3 (exploration): payments have no operation-number field, no tip/discount data, no payment-to-item link; mesa sessions do not exist; no PDF or email dependency; take-away orders have no customerId (token only), viandas have `vianda.customerId`. Pending branch delivery: feature/carta-pildoras-scroll committed b023e19, PR #13.
- L4 (24/11/2026, user, with a reference image): "algo asi tenia en mente para el ticket que saldria" — see S1b.
- L5: PR #13 (pildoras scroll) merged into main as 6a003cc after CI `checks` passed (Vercel preview fails for the known missing CONVEX_DEPLOY_KEY). T1 backend done in db5387d: tables `recibos` and `recibosContador`; public API `recibos:porToken {token}`, `recibos:misRecibos {}`, `recibos:delPedido {orderId}` and `recibos:delPago {paymentId}` (payments.register); amounts in integer cents.
- L6: T3 verify PASS (S5, S6, S8, S9, S10, S11, S12; suite 1157/1157, tsc clean). Non-blocking notes: (1) `reintentarRecibos` filters out mesa orders after `.take(50)` (`convex/_lib/recibos.ts:187-196`), which may starve take-away retries once mesa payments exist; fix that when mesas-y-sesiones lands. (2) A refund receipt repeats the original lines, so the PDF must label it clearly as a refund and show `montoDevuelto`. (3) Missed receipts older than 7 days are not retried, by design. T2 technical decision: render client-side with `pdf-lib` using the built-in Courier font (monospaced like S1b; WinAnsi covers Spanish accents), on an 80 mm-wide page whose height follows the content, with a Code128 barcode drawn as rectangles.
- L7: T2 done. e61daf2 adds the PDF builder (`lib/recibos/pdf.ts`, `code128.ts`) and the bar copy. 869fe2b adds downloads in take-away tracking, viandas and Mi cuenta. 7d05093 adds "Reimprimir recibo" in panel pagos, gated by payments.register. New dependency `pdf-lib`. Suite 1174/1174, tsc clean, `npm run build` ok. The download and reprint buttons have no component tests. T4: docs/modelo-datos.md (`recibos`, `recibosContador`, `reciboId`) and docs/features/recibo-pdf.md §14-15 updated. Sample PDFs were generated, but no PDF renderer is available to the agent, so the visual check on a phone is still pending (owner).
- L8 (24/11/2026, user, after seeing the PDF, with a reference image): "listo ta genial, pero dale estetica de papel cortado y la tinta medio gastada como si fuese realmente impreso tipo asi" — see S1c, T5.
- L9: T5 done. The new pure `lib/recibos/papel.ts` is seeded by the receipt number: the paper floats on a 14 pt background, has teeth 8×5 pt on the cut edges, a jittered-grid crumple of facets with opacity ≤ 0.08, a two-layer shadow, and ink rgb(0.16) with opacity 0.72–0.95 (a slow band plus noise) and paper-colored specks over the text. The page is now 80 mm + 2×14 pt wide. RED was observed (module missing); 6 new tests, suite 1180/1180, tsc and eslint clean. Rendered with pdf.js to PNG and checked visually, for both the payment and the refund receipt.
- L10 (24/11/2026, user, after testing in the app): "listo anda de 10" — owner's manual check passed. Still pending from the owner: address, CUIT and phone.
