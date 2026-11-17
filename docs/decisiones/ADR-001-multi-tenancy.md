# ADR-001: Multi-tenancy

Estado: reemplazada por ADR-008 (17/11/2026)

## Contexto
La app se construye para La Cautiva y después se va a ofrecer a otros bares. El dueño de cada bar paga su hosting y sus cuentas quedan a su nombre.

## Problema
Cómo preparar la base para varios bares sin pagar ya la complejidad de una plataforma compartida.

## Alternativas
1. Código de un solo bar, copiado para cada cliente nuevo.
2. Una sola instalación compartida por todos los bares desde el inicio.
3. Código multi-tenant (tenant en todos los datos y en cada verificación), desplegado en una instancia por bar.

## Decisión
Alternativa 3.

## Justificación
- El aislamiento por tenant queda probado desde el día uno y no depende de que existan instancias separadas.
- Cada bar tiene sus cuentas a nombre de su dueño, que las paga, como pidió La Cautiva.
- Pasar a una instalación compartida más adelante no exige reescribir el modelo.
- La copia por cliente se descarta porque multiplica el mantenimiento.

## Consecuencias
- Toda tabla de negocio lleva `tenantId` y todas las funciones pasan por los wrappers de tenancy.
- Las pruebas usan siempre dos tenants.
- Las credenciales de integraciones se guardan por tenant.
- Un panel global de establecimientos queda fuera de alcance; si existe, no tendrá acceso a datos operativos.
