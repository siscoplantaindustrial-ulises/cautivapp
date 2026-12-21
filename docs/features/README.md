# Features

Una spec por feature. Es la fuente funcional del desarrollo. ODD arma sus tareas a partir de ella.

Cada spec tiene: objetivo, alcance, fuera de alcance, requisitos funcionales, reglas de negocio, validaciones, permisos, estados y transiciones, manejo de errores, criterios de aceptación, escenarios de prueba, dependencias, riesgos conocidos y decisiones pendientes.

| Etapa | Feature | Riesgo | Estado |
| --- | --- | --- | --- |
| 1 | project-scaffold | medio | Hecho |
| 1 | roles-y-acceso | alto | Hecho |
| 1 | auditoria | alto | Hecho |
| 2 | carta-admin | medio | Pendiente |
| 2 | carta-publica | bajo | Hecho |
| 2 | pedidos-core | alto | Hecho |
| 2 | cocina-y-barra | medio | Hecho |
| 2 | avisos | bajo | Hecho |
| 2 | take-away | medio | Hecho |
| 2 | viandas | medio | Hecho |
| 3 | pagos-mercadopago | alto | Hecho |
| 3 | recibo-pdf | medio | Hecho |
| 3 | caja-diaria | alto | Pendiente (en pausa) |
| 4 | mesas-y-sesiones | alto | Hecho |
| 4 | comandas-mozo | medio | Hecho |
| 4 | cuenta-en-vivo | alto | Hecho |
| 4 | llamar-mozo | bajo | Hecho |
| 4 | pago-en-mesa | alto | Hecho |
| 4 | pago-por-items | alto | Hecho |
| 4 | descuentos-puntuales | alto | Hecho |
| 4 | modo-offline | alto | Pendiente (implementada, sin mergear) |
| 4 | venta-rapida | medio | Hecho (en la rama `feature/venta-rapida`) |
| 5 | reservas | medio | Hecho |
| 5 | promos | alto | Hecho |
| 5 | puntos | alto | Pendiente (en pausa) |
| 5 | stock | alto | Pendiente (en pausa) |
| 5 | reportes | medio | Pendiente (en pausa) |

**Estado:** `Hecho` = implementada y mergeada en `main` con todas sus tareas ODD cerradas. `Pendiente` = sin implementar o con tareas abiertas; está en la cola del dueño (decisión 24/11/2026: "el resto se hace TODO"): solo `carta-admin`, con el código mergeado pero la T4 abierta. `Pendiente (en pausa)` = el dueño la dejó afuera por ahora: stock, caja-diaria, puntos y reportes. `Reemplazada` = descartada por una decisión posterior.

Notas: `carta-admin` queda como Pendiente: el código está mergeado en `main`, pero su tarea T4 (cargar la carta real en staging) sigue abierta, a la espera de la carta del dueño (decisión del dueño: "dejalo en pendiente"). `reservas` suma la vista del mes y la exportación a CSV (`odd/tasks/reservas-historial.md`): sigue como Hecho, y esa ampliación se mergea en `main` con la rama `feature/reservas-historial`. `caja-diaria` se pausó antes de empezar: no tiene tareas ODD ni código. `venta-rapida` (contador de la barra, sin cobro) es independiente de `caja-diaria`; está implementada en la rama `feature/venta-rapida`, todavía sin mergear a `main`. `tenancy` no figura en la tabla: fue reemplazada por ADR-008 (un bar por repo, ver `docs/decisiones/`) y su spec se conserva solo como historial.

## Dependencias entre features

Una flecha va de la dependencia a la feature que la necesita (apartado 12 de cada spec). El color indica el estado.

![Dependencias entre features](dependencias.svg)

Fuente de la imagen (Mermaid). Para regenerar `dependencias.svg`, copiá este bloque a `deps.mmd` en una carpeta temporal y corré desde ahí: `npx -y @mermaid-js/mermaid-cli -i deps.mmd -o <ruta-del-repo>/docs/features/dependencias.svg -b white`.

```mermaid
flowchart TB
  subgraph E1["Etapa 1"]
    project_scaffold["project-scaffold"]:::hecho
    roles_y_acceso["roles-y-acceso"]:::hecho
    auditoria["auditoria"]:::hecho
    tenancy["tenancy"]:::reemplazada
  end
  subgraph E2["Etapa 2"]
    carta_admin["carta-admin"]:::pendiente
    carta_publica["carta-publica"]:::hecho
    pedidos_core["pedidos-core"]:::hecho
    cocina_y_barra["cocina-y-barra"]:::hecho
    avisos["avisos"]:::hecho
    take_away["take-away"]:::hecho
    viandas["viandas"]:::hecho
  end
  subgraph E3["Etapa 3"]
    pagos_mercadopago["pagos-mercadopago"]:::hecho
    recibo_pdf["recibo-pdf"]:::hecho
    caja_diaria["caja-diaria"]:::pausa
  end
  subgraph E4["Etapa 4"]
    mesas_y_sesiones["mesas-y-sesiones"]:::hecho
    comandas_mozo["comandas-mozo"]:::hecho
    cuenta_en_vivo["cuenta-en-vivo"]:::hecho
    llamar_mozo["llamar-mozo"]:::hecho
    pago_en_mesa["pago-en-mesa"]:::hecho
    pago_por_items["pago-por-items"]:::hecho
    descuentos_puntuales["descuentos-puntuales"]:::hecho
    venta_rapida["venta-rapida"]:::hecho
  end
  subgraph E5["Etapa 5"]
    reservas["reservas"]:::hecho
    promos["promos"]:::hecho
    puntos["puntos"]:::pausa
    stock["stock"]:::pausa
    reportes["reportes"]:::pausa
  end
  roles_y_acceso --> auditoria
  roles_y_acceso --> venta_rapida
  carta_admin --> venta_rapida
  roles_y_acceso --> carta_admin
  auditoria --> carta_admin
  carta_admin --> carta_publica
  carta_admin --> pedidos_core
  auditoria --> pedidos_core
  pedidos_core --> cocina_y_barra
  pedidos_core --> avisos
  pedidos_core --> take_away
  cocina_y_barra --> take_away
  avisos --> take_away
  pedidos_core --> viandas
  roles_y_acceso --> viandas
  avisos --> viandas
  pedidos_core --> pagos_mercadopago
  auditoria --> pagos_mercadopago
  avisos --> pagos_mercadopago
  pagos_mercadopago --> recibo_pdf
  pagos_mercadopago --> caja_diaria
  auditoria --> caja_diaria
  roles_y_acceso --> mesas_y_sesiones
  avisos --> mesas_y_sesiones
  mesas_y_sesiones --> comandas_mozo
  pedidos_core --> comandas_mozo
  cocina_y_barra --> comandas_mozo
  mesas_y_sesiones --> cuenta_en_vivo
  comandas_mozo --> cuenta_en_vivo
  mesas_y_sesiones --> llamar_mozo
  avisos --> llamar_mozo
  pagos_mercadopago --> pago_en_mesa
  cuenta_en_vivo --> pago_en_mesa
  caja_diaria --> pago_en_mesa
  pago_en_mesa --> pago_por_items
  cuenta_en_vivo --> descuentos_puntuales
  auditoria --> descuentos_puntuales
  avisos --> descuentos_puntuales
  avisos --> reservas
  mesas_y_sesiones --> reservas
  pedidos_core --> promos
  pagos_mercadopago --> puntos
  roles_y_acceso --> puntos
  pedidos_core --> stock
  auditoria --> stock
  caja_diaria --> reportes
  pagos_mercadopago --> reportes
  descuentos_puntuales --> reportes
  promos --> reportes
  project_scaffold --> tenancy
  classDef hecho fill:#c8e6c9,stroke:#2e7d32,color:#000
  classDef pendiente fill:#fff9c4,stroke:#f9a825,color:#000
  classDef pausa fill:#e0e0e0,stroke:#757575,color:#000,stroke-dasharray: 4 4
  classDef reemplazada fill:#ffcdd2,stroke:#c62828,color:#000,stroke-dasharray: 2 2
```

Pedido sugerido a ODD: "Implementá la feature `<nombre>` según `docs/features/<nombre>.md`". Para riesgo alto: "Proponé cómo implementarías `<nombre>` según su spec; no cambies nada".
