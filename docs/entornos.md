# Entornos

Tres entornos, cada uno con su deployment de Convex, su instancia de Clerk y sus variables. Sin datos reales fuera de producción.

| Entorno | Rama | `APP_ENV` | Convex | Clerk | Vercel |
| --- | --- | --- | --- | --- | --- |
| Desarrollo | `feature/*` (local) | `development` | Local (`npx convex dev`) | Instancia de desarrollo o modo keyless | — |
| Staging | `staging` | `staging` | Deployment de staging | Instancia de desarrollo | Preview de la rama `staging` |
| Producción | `main` | `production` | Deployment de producción | Instancia de producción | Producción |

## Variables

Se validan al arrancar (`lib/env.ts`, llamado desde `next.config.ts`): `next dev`, `next build` y `next start` fallan con un mensaje que nombra la variable que falta. Los mensajes nunca muestran valores.

| Variable | Dónde | Obligatoria | Qué es |
| --- | --- | --- | --- |
| `BAR_ID` | Next | Siempre | Carpeta de marca en `bars/<bar>/` registrada en `bars/index.ts`. Un valor inexistente impide arrancar. |
| `APP_ENV` | Next | No (default `development`) | `development`, `staging` o `production`. |
| `NEXT_PUBLIC_CONVEX_URL` | Next | Siempre | URL del deployment de Convex. `npx convex dev` la escribe en `.env.local`. |
| `CONVEX_DEPLOYMENT` | CLI de Convex | En desarrollo | La escribe `npx convex dev`. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next | Staging y producción | Clave pública de Clerk. En desarrollo, sin clave, Clerk usa modo keyless. |
| `CLERK_SECRET_KEY` | Next (servidor) | Staging y producción | Clave secreta de Clerk. Solo como secreto. |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex (`npx convex env set`) | En cada deployment | Issuer del template JWT "convex" de Clerk. Sin ella Convex rechaza el push de `convex/auth.config.ts`. |
| `VAPID_PUBLIC_KEY` | Convex | Para avisos push | Clave pública VAPID. Se genera una vez por deployment con `npx web-push generate-vapid-keys`. |
| `VAPID_PRIVATE_KEY` | Convex | Para avisos push | Clave privada VAPID del mismo par. Solo como secreto. |
| `VAPID_SUBJECT` | Convex | Para avisos push | Contacto del remitente push, p. ej. `mailto:avisos@<dominio>`. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Next | Para avisos push | El mismo valor que `VAPID_PUBLIC_KEY`. Sin ella la tarjeta de avisos dice "sin configurar". Se lee en el build. |
| `RESEND_API_KEY` | Convex | Para avisos por email | API key de Resend. Sin ella cada email de aviso termina `fallido` tras los reintentos; el pedido no se ve afectado. |
| `AVISOS_FROM` | Convex | No (default `onboarding@resend.dev`) | Remitente de los emails de aviso. El sandbox de Resend solo entrega a la dirección de la cuenta de Resend; para el resto hace falta un dominio verificado. |

Los valores van en `.env.local` (ignorado por git), en las variables de Vercel o en los Environments de GitHub. Nunca en el repositorio.

## Desarrollo local

1. `npm install`
2. `npx convex dev`: crea o vincula el deployment (sin cuenta: `CONVEX_AGENT_MODE=anonymous npx convex dev` usa un backend local) y escribe `.env.local`.
3. Crear la aplicación de Clerk de desarrollo, activar la integración con Convex y cargar el issuer: `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<instancia>.clerk.accounts.dev`.
4. Agregar `BAR_ID=la-cautiva` a `.env.local`.
5. `npm run dev`.

## Checks

| Comando | Qué corre |
| --- | --- |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript) |
| `npm run typecheck` | `tsc --noEmit` estricto |
| `npm test` | Vitest: dominio, marca, contraste, literales y `convex-test` |
| `npm run test:e2e` | Playwright contra un build de producción, en celular y escritorio |

## CI (GitHub Actions)

`.github/workflows/ci.yml` corre en cada PR y en cada push a `staging` y `main`: lint, typecheck, Vitest + convex-test, un build con `BAR_ID` inexistente que debe fallar y Playwright. En `staging` y `main` además compila con las variables del Environment de GitHub correspondiente (`staging`, `production`): `BAR_ID`, `NEXT_PUBLIC_CONVEX_URL` y `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` como variables, `CLERK_SECRET_KEY` como secreto. Hasta cargarlos, ese job falla a propósito.

## Deploy (Vercel)

`vercel.json` cambia el build a `npx convex deploy --cmd 'npm run build'`: cada deploy publica primero las funciones de Convex en el deployment de la clave `CONVEX_DEPLOY_KEY` y después compila Next. La clave se genera en el dashboard de Convex (Settings → Deploy keys) de cada deployment y se carga en Vercel como variable sensible: la de producción en Production, la de staging en Preview. Sin ella el build de Vercel falla.

## Cuentas (estado al 17/11/2026)

| Pieza | Desarrollo | Staging | Producción |
| --- | --- | --- | --- |
| Convex (proyecto `cautivapp`) | `hidden-elk-811` | `sleek-warbler-625` | `adorable-dogfish-541` (default prod) |
| Clerk | instancia de desarrollo `unique-goose-2184` | la misma | **pendiente**: instancia de producción (requiere dominio propio) |
| Vercel (proyecto `cautivapp`, conectado a GitHub) | Development | Preview (todas las ramas) | Production |
| GitHub (`ulisao/cautivapp`) | — | Environment `staging` | Environment `production` |

`CLERK_JWT_ISSUER_DOMAIN` está cargada en los tres deployments de Convex. Producción usa por ahora la instancia de desarrollo de Clerk.

Pendiente:

- Secretos `CLERK_SECRET_KEY` (GitHub y Vercel) y `CONVEX_DEPLOY_KEY` (Vercel), cargados por una persona, nunca en el repositorio.
- Instancia de producción de Clerk y su `pk_live`/`sk_live`.
- Plan pago de Vercel antes de uso comercial (ADR-002).
- Las cuentas se crearon a nombre del desarrollador; deben pasar al dueño del bar (ver `docs/producto.md`).
