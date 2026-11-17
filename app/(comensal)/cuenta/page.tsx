import type { Metadata } from "next";
import { Cuenta } from "@/components/acceso/cuenta";
import { clerkConfigurado } from "@/lib/acceso/clerk";
import { currentBar } from "@/lib/brand/current";

const item = () => currentBar().copy.comensal.nav.find((i) => i.href === "/cuenta")!;

export function generateMetadata(): Metadata {
  return { title: item().label };
}

/** Mi cuenta (RF3, R6, R7): registro con consentimiento, datos propios y baja. */
export default function CuentaPage() {
  const { bar, copy } = currentBar();
  return (
    <>
      <h1 className="cartel text-5xl">{item().label}</h1>
      <Cuenta
        activo={clerkConfigurado()}
        textos={copy.cuenta}
        idioma={bar.idioma}
        erroresApi={copy.erroresApi}
      />
    </>
  );
}
