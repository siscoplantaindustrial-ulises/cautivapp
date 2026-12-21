# Producto

Sistema de gestión gastronómica en una web app instalable (PWA), con tres caras: el comensal en su celular, el personal en el suyo y el dueño en la PC. Primer establecimiento: La Cautiva, bar de estética folklórica argentina con viandas al mediodía y peñas de noche, 15 mesas.

La app es el sistema oficial del salón: el bar no usa otro.

## Roles

| Rol | Dónde | Qué hace | Cómo entra |
| --- | --- | --- | --- |
| Invitado | Celular | Carta y promos. En su mesa: cuenta en vivo, llamar al mozo, pagar todo o su parte, bajar recibo. | Sin cuenta. En la mesa, con QR y código. |
| Cliente | Celular | Lo del invitado, más viandas, puntos, historial, recibos y sus datos. | Google o código por email. |
| Mozo | Celular | Mesas, pedidos, llamados, descuentos autorizados, cobros en efectivo, validar cupones. | Usuario del establecimiento. |
| Encargado | PC o tablet | Pedidos, take away, viandas, reservas, caja, anulaciones. | Usuario del establecimiento. |
| Cocina / barra | Tablet o pantalla | Cola de su sector y estados de preparación, sin montos. | Usuario del establecimiento. |
| Dueño | PC | Todo: carta, precios, usuarios, reportes, auditoría, configuración. | Usuario del establecimiento. |

Los permisos son granulares (ver `docs/arquitectura.md`); los roles son conjuntos de permisos.

## Canales

Un solo modelo de pedido con tres canales:

- **Mesa**: lo carga el mozo. El comensal ve la cuenta en vivo y paga todo o su parte.
- **Take away**: lo arma el cliente con nombre y teléfono. Retira en el bar. Paga online o al retirar.
- **Vianda**: menú del día con guarnición a elección. Requiere cuenta. Retira en el bar. Paga online o al retirar.

## Decisiones comerciales tomadas

| Tema | Decisión | Fuente |
| --- | --- | --- |
| Sistema del salón | La app es el oficial. | Dueño, 16/11/2026 |
| Carga de pedidos en mesa | La hacen los mozos desde el celular. | Dueño |
| Mesas | 15. Sectores del salón a definir. | Dueño |
| Reservas | Franjas fijas por día de la semana con cupo en personas; confirmación siempre automática; tolerancia 15 minutos y no presentada automática; cancelación con el enlace hasta la hora; ventana 30 días; máximo 2 reservas activas por teléfono; recordatorio por push si el cliente lo aceptó. Detalle en `docs/features/reservas.md`. | Dueño, 27/11/2026 |
| Reserva de 5 o más | El anfitrión no paga nada de lo suyo. Sin tope. Vale también en noches de show. Requiere reserva y al menos 5 presentes confirmados por el mozo. | Dueño |
| Viandas | Solo retiro por ahora. Pago online o al retirar. | Dueño |
| Take away | Pago online o al retirar. | Dueño |
| Descuentos puntuales | El dueño le dice al mozo cuánto; el mozo lo carga con motivo y "autorizado por". Sin tope por defecto; límite por rol configurable, apagado. El dueño recibe aviso de cada uno. | Dueño + revisión |
| Promos | Automáticas por día, horario y producto, solo en mesa (comanda del mozo y pedido del comensal). Nunca se acumulan entre sí (gana la mayor); con un descuento puntual sí: primero la promo. 2x1 del mismo producto; límite de usos en unidades bonificadas; guardar activa al instante; se pueden borrar. El comensal las ve en Hoy. | Dueño, 30/11/2026 |
| Propina | Opcional al pagar, registrada aparte de la venta. | Dueño |
| Fotos | La carta arranca sin fotos; se suman con el trabajo de 3D. | Dueño |
| Facturación | La app no emite facturas. El recibo es un comprobante interno de pago. | Dueño |
| Cuentas y costos | Hosting, dominio y Mercado Pago a nombre del dueño del bar, que los paga. | Dueño |
| Código | Base reutilizable: cada bar nuevo es un fork del repo (ADR-008); el código es del desarrollador y el bar tiene licencia de uso. | Desarrollador |

## Decisiones pendientes

Ninguna se resuelve con supuestos durante la implementación. Mientras estén abiertas, la feature implementa el valor por defecto indicado en su spec como configuración editable.

| Decisión | Qué hay que confirmar | Afecta a |
| --- | --- | --- |
| Viandas | Hora de cierre de pedidos, cupos, franjas de retiro | viandas |
| Take away | Tiempo de preparación y anticipación mínima | take-away |
| Puntos | Tasa de suma, premios, vencimiento | puntos |
| Sectores | Sectores del salón y de producción (cocina, barra, otros) | mesas-y-sesiones, cocina-y-barra |
| Caja | Turnos reales | caja-diaria |
| Efectivo | Quién puede registrar y corregir cobros | pago-en-mesa, caja-diaria |
| Propinas | Distribución entre el personal | caja-diaria, reportes |
| Stock | Qué productos se controlan por unidades | stock |
| Internet | Procedimiento operativo ante caídas | arquitectura |
| Mercado Pago | Cuenta, credenciales y condiciones del bar | pagos-mercadopago |
| Marca | Logo en buena calidad | project-scaffold |
| Fiscal | Validación del dueño con su contador antes del lanzamiento | recibo-pdf |

## Etapas

| Etapa | Features | Resultado |
| --- | --- | --- |
| 0. Preparación | Validar pendientes, cuenta de Mercado Pago de prueba, entornos | Documentación aprobada |
| 1. Fundación | project-scaffold, roles-y-acceso, auditoria | App segura, con acceso por permisos |
| 2. Catálogo y pedidos | carta-admin, carta-publica, pedidos-core, cocina-y-barra, avisos, take-away, viandas | Carta publicada y pedidos con pago al retirar |
| 3. Pagos y caja | pagos-mercadopago, recibo-pdf, caja-diaria | Cobros online y control financiero verificable |
| 4. Salón | mesas-y-sesiones, comandas-mozo, cuenta-en-vivo, llamar-mozo, pago-en-mesa, pago-por-items, descuentos-puntuales | Operación de salón integrada |
| 5. Fidelización y gestión | reservas, promos, puntos, stock, reportes | Plataforma completa |
| 6. Piloto | Pruebas con personal real, simulación de turnos, seguridad, capacitación | Listo para operar |

## Contingencias

Ante una caída de internet: aviso visible al personal; los mozos siguen abriendo mesas y tomando comandas en el celular, que salen solas y sin duplicarse al volver la conexión (`docs/features/modo-offline.md`). La cocina y los cobros necesitan internet: lo urgente se avisa de palabra y los pagos se anotan en papel y se registran al volver. Un fallo de email o de avisos nunca impide confirmar un pago ni consultar su estado. Detalle en `docs/arquitectura.md`.

## Glosario

- **Establecimiento**: el bar. Cada bar tiene su propio repo y su propia base (ADR-008).
- **Sesión de mesa**: lo que dura una sentada, desde que el mozo abre la mesa hasta que se cobra.
- **Acceso de mesa**: credencial que recibe un dispositivo al unirse a una sesión. Vence con ella.
- **Llamado**: pedido de atención de una mesa con un motivo.
- **Libro de movimientos**: tabla de solo inserción de la que se calcula un saldo (puntos, caja, stock).
- **Venta / cobro**: una venta es lo consumido; un cobro es dinero recibido. No son el mismo evento.
