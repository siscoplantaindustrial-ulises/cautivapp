# ADR-005: Decisiones técnicas del scaffold

Estado: aceptada, 16/11/2026

## Contexto
La spec `project-scaffold` pide marca por establecimiento, tema con dos climas, PWA sin modo offline, aviso de conexión y tres entornos, sin agregar dependencias sin necesidad.

## Problema
Resolver esos puntos con el menor número de piezas nuevas y sin que nada propio de un bar quede en el código.

## Alternativas
1. Paquetes dedicados: `next-pwa`/Serwist para el service worker, Fontsource para las fuentes, `next-themes` para el clima.
2. Lo que ya traen Next.js y la plataforma: `next/font`, metadatos de íconos y manifest de Next, un service worker escrito a mano, un script de clima propio.

## Decisión
Alternativa 2.

- **Marca**: `bars/<bar>/{bar,theme,copy}.ts` registrados en `bars/index.ts`. `BAR_ID` elige el bar; `lib/env.ts` lo valida desde `next.config.ts`, así fallan `dev`, `build` y `start`.
- **Tema**: los colores del bar se inyectan como variables CSS (`lib/brand/css.ts`). Tailwind solo conoce tokens semánticos (`bg`, `surface`, `text`, `text-muted`, `primary`, `on-primary`, `danger`, `success`, `info`): la paleta por defecto se elimina, así un color escrito a mano no compila a nada.
- **Clima**: `lib/clima.ts` calcula día/noche con la zona horaria del bar (`Intl`), nunca la del dispositivo. Un script inline lo aplica antes de pintar y `ClimaAuto` lo recalcula cada minuto con la página abierta. No hay selector manual (decisión del dueño, 17/11/2026). El horario por defecto (07:00 día, 19:00 noche) está en `theme.ts` hasta que exista la configuración del bar. **Reemplazado (17/11/2026):** el clima es siempre noche; se quitaron `lib/clima.ts`, el script inline, `ClimaAuto` y `horario` de `theme.ts`, y `<html>` queda con `data-clima="noche"` fijo.
- **Fuentes**: `next/font/google` descarga Archivo (eje de ancho) y Alegreya (con itálica) al compilar y las sirve desde el propio dominio.
- **Íconos**: mientras no haya logo, `app/icon.tsx` y `app/apple-icon.tsx` generan un logotipo tipográfico con las iniciales y colores del bar (`next/og`).
- **Service worker**: `public/sw.js` cachea solo `/_next/static`, íconos y manifest. Páginas y datos van siempre a la red. **Enmendado (21/12/2026, ADR-015):** también guarda una copia de la pantalla del mozo, para abrirla sin conexión.
- **Conexión**: `ConnectionBanner` combina `navigator.onLine` con el estado del WebSocket de Convex; si nunca conectó, avisa tras 5 s.
- **Clerk**: `ClerkProvider` + `ConvexProviderWithClerk`. El middleware de Clerk se agrega con `roles-y-acceso`, cuando haya rutas protegidas.
- **Entornos**: `APP_ENV` (`development`, `staging`, `production`); las claves de Clerk son obligatorias fuera de desarrollo.

## Justificación
Cero dependencias de runtime nuevas además del stack de ADR-002. Cada pieza es corta y testeable: el clima y la conexión son funciones puras con tests, el contraste y los literales de marca se verifican en Vitest.

## Consecuencias
- `next build` necesita red para bajar las fuentes.
- El service worker es responsabilidad nuestra; cambiar su estrategia exige subir `CACHE` en `sw.js`.
- Cuando llegue el logo, se agrega en `bars/<bar>/` y los íconos pasan a usarlo.
- `danger` nocturno pasó de `#E4635A` a `#E86D64`: el original daba 4,24:1 sobre `surface` (decisión del desarrollador, 16/11/2026).
