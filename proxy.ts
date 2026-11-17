import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { clerkConfigurado, RUTA_CONTINUAR, RUTA_INGRESO } from "@/lib/acceso/clerk";

/**
 * Next 16 proxy (antes `middleware`). Lleva a /ingresar a quien entra sin sesión
 * a /mozo, /cocina o /panel (ADR-005). Es comodidad: el permiso real lo exige
 * Convex en cada llamada (ADR-007). Sin Clerk configurado (build local de CI e2e,
 * odd/tasks/project-scaffold.md L6) no hace nada y las pantallas se ven como antes.
 */
const esDePersonal = createRouteMatcher(["/mozo(.*)", "/cocina(.*)", "/panel(.*)", `${RUTA_CONTINUAR}(.*)`]);

const conClerk = clerkMiddleware(
  async (auth, request) => {
    if (esDePersonal(request)) await auth.protect();
  },
  { signInUrl: RUTA_INGRESO },
);

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!clerkConfigurado()) return NextResponse.next();
  return conClerk(request, event);
}

export const config = {
  matcher: ["/mozo/:path*", "/cocina/:path*", "/panel/:path*", "/continuar/:path*", "/ingresar/:path*"],
};
