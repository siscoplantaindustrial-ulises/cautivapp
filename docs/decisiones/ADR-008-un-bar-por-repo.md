# ADR-008: Un bar por repo

Estado: aceptada, 17/11/2026. Reemplaza a ADR-001 y ADR-006.

## Contexto
ADR-001 había elegido código multi-tenant (tenant en todos los datos y en cada verificación), desplegado en una instancia por bar. ADR-006 lo implementó con wrappers, `tenantId` en las tablas y controles automáticos. Ese trabajo quedó archivado en el tag `archive/tenancy` (82ba8f9); el código vigente no tiene tenancy.

El dueño pidió quitarla: "vamos a quitar el tenancy. cuando otra empresa lo necesite se clona el repo y listo, usamos este como main y desps solo es cambiar la estetica y credenciales".

## Problema
Cómo ofrecer la app a otros bares sin cargar desde ya con la complejidad de compartir datos entre establecimientos, cuando hoy hay un solo bar.

## Alternativas
1. Mantener tenancy: un solo código con tenant en todos los datos, una instancia por bar.
2. Mismo repo con un despliegue por bar: sin tenant en los datos, y la marca y las credenciales se eligen por despliegue.
3. Fork del repo por cliente: cada bar tiene su copia del repo, su base y sus credenciales.

## Decisión
Alternativa 3. Un bar por repo: cuando otra empresa lo necesite se hace un fork, este repo sigue siendo el `main` y en el fork solo se cambian la estética y las credenciales.

## Justificación
- Es la decisión del dueño, tomada sabiendo el costo (se le planteó la alternativa 2 como recomendada y eligió el fork).
- Hoy hay un solo bar: se evita pagar en cada feature el costo de `tenantId`, wrappers, fixtures de dos tenants y controles de aislamiento.
- Los datos y las cuentas de cada bar quedan separados por construcción, en su propia base y a nombre de su dueño.

## Consecuencias
- Cada arreglo o mejora del `main` se porta a mano a cada fork. Es la razón por la que ADR-001 había descartado la copia por cliente (multiplica el mantenimiento); se acepta a conciencia.
- `bars/<bar>/` y `BAR_ID` siguen siendo el lugar donde se cambia la marca del bar.
- Las credenciales de integraciones son por fork (por despliegue), no por establecimiento dentro de la base.
- No hay `tenantId`, ni tabla `tenants`, ni wrappers de tenancy, ni selección de tenant activo. La configuración del bar vive en una tabla de una sola fila (`configuracion`, ver `docs/modelo-datos.md`).
- Siguen siendo obligatorias las verificaciones de identidad y permiso en el servidor; las define `roles-y-acceso` (ADR-007), que pasa a ser dueña de los wrappers de identidad.
- Un panel global de establecimientos o una instalación compartida quedan fuera de alcance; volver a un modelo multi-bar exigiría recuperar el trabajo del tag `archive/tenancy` y migrar los datos.
