# ADR-002: Stack

Estado: aceptada, 16/11/2026

## Contexto
El criterio pedido es lo más rápido de desarrollar y mantener. La cuenta en vivo, los llamados y la cola de cocina necesitan tiempo real.

## Problema
Elegir el stack del proyecto.

## Alternativas
1. Next.js + Convex + Clerk.
2. Django + DRF + PostgreSQL + React.

## Decisión
Next.js + Convex + Clerk, con Tailwind, Mercado Pago Checkout Pro, Resend y Vercel. *(La parte de hosting fue reemplazada por Netlify en ADR-014.)*

## Justificación
- El desarrollador ya lo tiene en producción en otro proyecto.
- Convex da tiempo real, transacciones, tareas programadas, archivos y endpoints de webhook sin infraestructura propia.
- Un solo lenguaje de punta a punta.
- Django gana en reportes con SQL pero exige armar el tiempo real.

## Consecuencias
- Los reportes pesados se resuelven con agregados mantenidos en mutaciones o exportando datos.
- Prueba técnica previa obligatoria: Checkout Pro + webhook en una HTTP action de Convex + verificación del pago.
- El plan gratuito de Vercel no admite uso comercial: el bar usa un plan pago. *Superado por ADR-014: el hosting pasa a Netlify (plan pago).*
