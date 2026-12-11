# recibo-mesa

Recibo de los pagos de mesa: después de pagar aparece el recibo con opción de descargarlo, con el mismo formato que el recibo de take-away (`recibo-000007.pdf`).
Rama: `feature/recibo-mesa` (desde `origin/main` 6ddaf5c). Spec madre: `docs/features/recibo-pdf.md` (R1–R6); cierra V2-02 de `docs/roadmap-v2.md`.

## Specs

- **S1** — Pedido del usuario (L1): "luego de pagar debe salir el recibo con opcion de descargarlo, tiene que salir igual a este". "Este" es `recibo-000007.pdf`, el recibo que ya genera la app (`lib/recibos/pdf.ts`, ticket de 80 mm). Su texto:
  ```
  LA CAUTIVA
  RECIBO DE PAGO
  Recibo N° 000007
  Fecha                 24/11/2026 13:48
  Canal                             Take away
  Descripción                     Precio
  1 x Ravioles                    $ 14.000
  Total                       $ 14.000
  Medio                           Efectivo
  Estado                          Aprobado
  Operación N°
  7
  Comprobante interno de pago. No válido como factura.
  ¡Gracias!
  000007
  ```
  Todo pago de mesa aprobado o registrado (R1 de recibo-pdf) emite un recibo con ese mismo formato, numeración correlativa compartida y nombre de archivo `recibo-NNNNNN.pdf`. El canal dice la mesa (por ejemplo "Mesa 5"). Los importes salen del pago registrado, no de la carta actual (R5). Una devolución posterior genera un recibo nuevo (R6), como hoy.
- **S2** — Pago parcial por partes iguales o monto suelto (L2, respuesta 1): "Una línea con su parte". Vista elegida:
  ```
  Descripción          Precio
  ----------------------------
  Parte 1 de 4 · Mesa 5
                     $ 12.000
  ----------------------------
  Total              $ 12.000
  ```
  Pago por ítems o por persona: lista solo los ítems que cubrió (texto de la pregunta, L2; R2 de recibo-pdf). Pago de la cuenta entera: lista todos los consumos.
- **S3** — Quién lo ve (L2, respuesta 2): "Solo el celular que pagó". Los otros celulares de la mesa no ven ni descargan ese recibo. Pedirlo con otro acceso o con un id alterado → no encontrado (escenario de recibo-pdf §11). El personal con `payments.register` lo reimprime desde panel → Pagos, como hoy.
- **S4** — Cobro del mozo (L2, respuesta 3): "Sí, en su pantalla". Cuando el mozo cobra en efectivo o con transferencia, al comensal le aparece el recibo para descargar, igual que si hubiera pagado él. Se entiende como el celular que pidió ese cobro (ver S3).
- **S5** — Cuenta completa (L2, respuesta 4): "Sí, ahora". Cuando el saldo de la mesa llega a cero se emite además un recibo de la cuenta completa: todos los consumos de la mesa y cómo se pagó (R3 de recibo-pdf). Mismo formato que S1.
- **S6** — Después de pagar (S1), la pantalla de pago del comensal muestra el recibo y un botón para descargarlo, en todas las vías: Mercado Pago (al volver), y cobro del mozo (S4). Si la emisión falla, el pago sigue aprobado y se reintenta (recibo-pdf §9).

## Tasks

| ID | Specs | Ruta | Commit |
| --- | --- | --- | --- |
| T1 | S1, S2, S3, S4 (backend), S6 (reintento) | writer · Risk: item 2 (acceso al recibo por celular) | d455b1d (hecho) |
| T2 | S1, S2, S4, S6 (pantalla del comensal + PDF) | writer | a49f35b (hecho) |
| T3 | S5 | writer | 32cdc89 (hecho) |
| T4 | docs: recibo-pdf §15, pago-por-items, pago-en-mesa, modelo-datos (roadmap-v2 V2-02 queda afuera: tiene cambios ajenos sin commitear) | writer | ver L9 (hecho) |

## Log

- **L1** (11/12/2026, usuario): "lo que quiero implementar ahora que veo que no hicimos al final es que luego de pagar debe salir el recibo con opcion de descargarlo, tiene que salir igual a este" (adjunto: `C:\Users\PC\Downloads\recibo-000007.pdf`).
- **L2** (11/12/2026, respuestas del usuario):
  1. ¿Qué lista el recibo de un pago parcial (partes iguales o monto suelto)? → "Una línea con su parte" (vista: "Parte 1 de 4 · Mesa 5 / $ 12.000 / Total $ 12.000").
  2. ¿Quién puede ver y descargar el recibo de un pago de mesa? → "Solo el celular que pagó".
  3. Cuando el mozo cobra en efectivo o transferencia, ¿al comensal le aparece el recibo? → "Sí, en su pantalla".
  4. ¿Recibo de cuenta completa cuando el saldo llega a cero? → "Sí, ahora".
- **L3** (agente, a confirmar en la prueba del dueño):
  - El recibo de cuenta completa (S5) lo ven todos los celulares con acceso a la sesión, porque es la cuenta de la mesa y la cuenta en vivo ya es visible para todos. No muestra quién pagó, solo los medios (cuenta-en-vivo R3).
  - El monto suelto usa la línea "Pago parcial · Mesa N".
  - La propina y los descuentos o promos aparecen como filas propias, con el mismo estilo, solo cuando existen (alcance de recibo-pdf §2).
  - Un cobro del mozo sin pedido previo desde un celular no tiene a quién mostrarse: queda solo para reimprimir en el panel.
- **L5** (agente, hallazgo de T1): un pago `todo` que salda el resto después de pagos anteriores lista todos los consumos y guarda `pagadoAntes`, la suma de lo ya pagado sin propinas y neto de devoluciones. Así se cumple: líneas − descuento − promo − pagadoAntes + propina = total.
  - Se agregó `payments.forma` para distinguir la cuenta entera de un monto suelto.
  - El vínculo con el celular es `payments.accesoId`. Si el comensal vuelve a pedir ingreso a la mesa, obtiene un acceso nuevo y deja de ver los recibos anteriores.
  - En los pagos por ítems o por persona, los importes van netos y sin fila de descuento, porque los descuentos no se reparten entre los pagos.
  - Verificación T1: `npx vitest run convex` 94 archivos, 2337 tests OK; `npm run lint` 0 errores.
  - `npm run typecheck` falla en `components/recibos/lista-recibos.tsx:62`, porque `DatosRecibo.canal` no admite "mesa". Lo corrige T2.
- **L6** (agente, T2): el PDF imprime "Mesa N" y, solo cuando existen, las filas Promo, Descuento, "Pagado antes" y Propina.
  - En `/mesa` ("Mi mesa"), tarjeta `PagarMesa`: después de un pago aprobado por MP o cobrado por el mozo a pedido del celular, aparece "Tu recibo" con "Descargar recibo". Si el recibo todavía no se emitió, se ve un estado de espera.
  - "Tus recibos de esta mesa" lista los recibos de este celular en la sesión.
  - Checks: `npm test` 175 archivos, 3253 tests OK; `npm run typecheck` OK; `npm run lint` 0 errores. Spot check del coordinador: typecheck OK, `vitest lib/recibos` 29 OK.
  - Riesgo: `PagarMesa` importa `laCautiva` directo, como ya hacía con `TEXTOS_PAGO_MESA`. No hay test de componente de `PagarMesa`.
  - El tramo de commits ya pasa las ~400 líneas (831 en T1 + T2): al publicar, separar en PRs encadenados, uno por tarea.
- **L7** (11/12/2026, pausa): el usuario reinicia la PC. Retomar en T3 (S5, recibo de cuenta completa), después T4 (docs) y al final el verificador independiente (Risk item 2) y la prueba del dueño en celulares.
- **L8** (agente, T3): un solo recibo "CUENTA COMPLETA" por sesión, inmutable. Se emite dentro de `recibos.emitirPago` cuando lo cobrado neto cubre la cuenta. Usa `recibos.tipo` "cuenta" y agrega `sessionId` y `pagos` por medio. El comensal lo lee con `recibos:deCuentaMesa` y el personal con `recibos:delaCuenta`, que todavía no tiene botón en el panel.
  - Regla de devoluciones: nunca se emite un segundo recibo de cuenta completa. Las devoluciones van en recibos R6.
  - Límites: no se emite si el saldo llega a cero porque se anuló un ítem; el comensal pierde el acceso cuando se cierra la sesión.
  - Checks: `npm test` 175 archivos, 3266 tests OK; typecheck OK; lint 0 errores.
- **L9** (verificación independiente, Risk item 2): S1–S6 PASS, sin bloqueantes ni mayores. 92 tests focalizados OK y typecheck OK.
  - Menor 1: el recibo `todo` se arma cuando corre el job programado. En un reintento tardío pueden aparecer consumos cargados después del pago. Sin reproducir.
  - Menor 2: con la sesión cerrada, el comensal ya no lee sus recibos; el personal sí los reimprime.
  - Sin probar directamente: la lectura con la sesión cerrada y con el acceso vencido (por el código, devuelven null).
- **L4** (agente): la rama sale de `origin/main`. Los cambios ajenos que estaban en el árbol (README.md y docs/solucion-de-problemas.md en staging, docs/roadmap-v2.md sin stagear) se trajeron con stash/pop y no entran en los commits de esta feature.
