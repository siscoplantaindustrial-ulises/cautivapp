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
| `MP_ACCESS_TOKEN` | Convex | Para pago online | Access Token de Mercado Pago de la cuenta del bar (de prueba en desarrollo y staging, productivo en producción). Solo como secreto. Sin ella, o sin `SITE_URL`, el pago online no se ofrece y se paga al retirar. |
| `MP_WEBHOOK_SECRET` | Convex | Para pago online | Firma secreta del webhook (panel de Mercado Pago → Tu aplicación → Webhooks). Sin ella todo aviso se rechaza (401) y queda registrado. Solo como secreto. |
| `SITE_URL` | Convex | Para pago online | URL pública de la app (sin `/` final), a la que Mercado Pago devuelve al cliente después de pagar. En desarrollo `http://localhost:3000`. |

Los valores van en `.env.local` (ignorado por git), en las variables de Vercel o en los Environments de GitHub. Nunca en el repositorio.

## Desarrollo local

1. `npm install`
2. `npx convex dev`: crea o vincula el deployment (sin cuenta: `CONVEX_AGENT_MODE=anonymous npx convex dev` usa un backend local) y escribe `.env.local`.
3. Crear la aplicación de Clerk de desarrollo, activar la integración con Convex y cargar el issuer: `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<instancia>.clerk.accounts.dev`.
4. Agregar `BAR_ID=la-cautiva` a `.env.local`.
5. `npm run dev`.

## Mercado Pago (por deployment)

Cada bar cobra con su propia cuenta: las credenciales son del dueño y se cargan en cada deployment de Convex, nunca en el repositorio.

1. En [Tus integraciones](https://www.mercadopago.com.ar/developers/panel/app), en la aplicación del bar, copiar el Access Token (credenciales de prueba para desarrollo y staging, productivas para producción) y cargarlo: `npx convex env set MP_ACCESS_TOKEN <token>`.
2. En Webhooks, configurar la URL `https://<deployment>.convex.site/mercadopago/webhook` ("URL de prueba" o "URL de producción") con el único evento **Order (Mercado Pago)**. No marcar "Pagos (legacy)": esos avisos se ignoran.
3. Copiar la firma secreta (el ojo, no el botón de regenerar) y cargarla: `npx convex env set MP_WEBHOOK_SECRET <firma>`. Regenerarla invalida la anterior: hay que volver a cargarla.
4. Cargar la URL pública: `npx convex env set SITE_URL <url>`.

Para probar: entrar a Mercado Pago con un **comprador de prueba** (Cuentas de prueba del panel; si pide un código por mail, son los últimos 6 dígitos de su User ID) y pagar con las [tarjetas de prueba](https://www.mercadopago.com.ar/developers/es/docs/your-integrations/test/cards): titular `APRO` aprobado, `OTHE` rechazado, `CONT` pendiente, DNI `12345678`. Un rechazo `high_risk` es el antifraude de Mercado Pago: probar con un pedido nuevo, en una cuota.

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

## Salida a producción

### A) Ahora: producción en `*.vercel.app` (sin dominio)

Clerk no acepta `*.vercel.app` en una instancia de producción, así que por ahora Producción usa la instancia de **desarrollo** de Clerk (`pk_test`/`sk_test`). Reemplazar `<proyecto>` por el nombre del proyecto en Vercel.

1. **Vercel**: pasar a plan Pro (Hobby no permite uso comercial, ADR-002); confirmar que Production sigue a la rama `main`; configurar Spend Management.
2. **Convex de producción** (`adorable-dogfish-541`):
   1. Generar la deploy key de producción (Settings → Deploy keys) y cargarla en Vercel como `CONVEX_DEPLOY_KEY` (sensible, scope Production).
   2. Cargar las variables con `--prod` (`npx convex env set --prod NOMBRE valor`; sin valor lo pide por stdin y no queda en el historial):

      | Variable | Valor |
      | --- | --- |
      | `SITE_URL` | `https://<proyecto>.vercel.app`, sin `/` final. Sin ella el pago online queda deshabilitado |
      | `MP_ACCESS_TOKEN` | Access Token productivo de la cuenta del bar |
      | `MP_WEBHOOK_SECRET` | Firma secreta del webhook de producción (paso 5) |
      | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Un par nuevo: `npx web-push generate-vapid-keys` (una sola vez; `web-push` es dependencia del proyecto) |
      | `VAPID_SUBJECT` | `mailto:avisos@<dominio o mail del bar>` |
      | `CLERK_JWT_ISSUER_DOMAIN` | Confirmar con `npx convex env list --prod` que está y es el issuer de la instancia de desarrollo de Clerk |
3. **Vercel, variables de entorno (scope Production)**:

   | Variable | Valor |
   | --- | --- |
   | `BAR_ID` | Carpeta de marca, p. ej. `la-cautiva` |
   | `APP_ENV` | `production` |
   | `NEXT_PUBLIC_CONVEX_URL` | URL `.convex.cloud` del deployment de producción |
   | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_test` por ahora |
   | `CLERK_SECRET_KEY` | `sk_test` por ahora (sensible) |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | El mismo valor que `VAPID_PUBLIC_KEY` de Convex |
   | `CONVEX_DEPLOY_KEY` | La del paso 2 (sensible) |

   `lib/env.ts` exige las dos variables de Clerk cuando `APP_ENV` no es `development`: sin ellas el build falla.
4. **Clerk (instancia de desarrollo)**: verificar que existe la integración / JWT template "convex". Tener presente que esta instancia muestra el banner de desarrollo, tiene tope de usuarios y que sus usuarios **no migran** a la instancia de producción.
5. **Mercado Pago**: usar credenciales productivas de la cuenta del bar. En Webhooks, URL de producción `https://adorable-dogfish-541.convex.site/mercadopago/webhook` con solo el evento **Order (Mercado Pago)**. Copiar la firma secreta a `MP_WEBHOOK_SECRET` (sin ella todo webhook responde 401). Validar con un pago real chico.
6. **GitHub**: completar el Environment `production` con las variables `BAR_ID`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` y el secreto `CLERK_SECRET_KEY` que usa `ci.yml`, para que el job `build` quede verde.
7. **Deploy**: PR de la rama de trabajo a `main`; Vercel despliega Production. Smoke test: ingresar con un usuario del personal, carta pública, pedido, pago de prueba, aviso push. El deployment de producción de Convex es nuevo: crear ahí los usuarios y roles del personal.

### B) Cuando haya dominio

1. Conectar el dominio en Vercel.
2. Crear la instancia de producción de Clerk con ese dominio y cargar los CNAME que pida.
3. Si hay login social, configurar credenciales OAuth propias en Clerk.
4. En Vercel cambiar `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` y `CLERK_SECRET_KEY` a `pk_live`/`sk_live` (y las del Environment `production` de GitHub).
5. Actualizar `CLERK_JWT_ISSUER_DOMAIN` en Convex de producción al issuer de la instancia de producción.
6. Actualizar `SITE_URL` en Convex de producción al dominio.
7. Volver a crear los usuarios del personal (no migran).
8. El webhook de Mercado Pago no cambia: apunta a `convex.site`.

## Cuentas (estado al 17/11/2026)

| Pieza | Desarrollo | Staging | Producción |
| --- | --- | --- | --- |
| Convex (proyecto `cautivapp`) | `hidden-elk-811` | `sleek-warbler-625` | `adorable-dogfish-541` (default prod) |
| Clerk | instancia de desarrollo `unique-goose-2184` | la misma | **pendiente**: instancia de producción (requiere dominio propio) |
| Vercel (proyecto `cautivapp`, conectado a GitHub) | Development | Preview (todas las ramas) | Production |
| GitHub (`ulisao/cautivapp`) | — | Environment `staging` | Environment `production` |

`CLERK_JWT_ISSUER_DOMAIN` está cargada en los tres deployments de Convex. Producción usa por ahora la instancia de desarrollo de Clerk.

Pendiente:

- Secretos `CLERK_SECRET_KEY` (GitHub y Vercel) y `CONVEX_DEPLOY_KEY` (Vercel), cargados por una persona, nunca en el repositorio (ver "Salida a producción", A.2, A.3 y A.6).
- Instancia de producción de Clerk y su `pk_live`/`sk_live`: requiere dominio propio (ver B). Hasta entonces, Producción usa la instancia de desarrollo.
- Plan Pro de Vercel antes de uso comercial (ADR-002): es el primer paso de A.
- Mercado Pago: cargado solo en desarrollo (`hidden-elk-811`, credenciales de prueba, webhook de prueba). Staging y producción necesitan `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` y `SITE_URL`, y la URL de producción del webhook, con la cuenta del dueño (A.2 y A.5).
- Variables VAPID de producción y `NEXT_PUBLIC_VAPID_PUBLIC_KEY` en Vercel: verificar si ya están cargadas (A.2 y A.3).
- Usuarios y roles del personal en el Convex de producción (A.7).
- Las cuentas se crearon a nombre del desarrollador; deben pasar al dueño del bar (ver `docs/producto.md`).
