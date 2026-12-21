import { VistasMozo } from "@/components/mozo-mesas/vistas-mozo";
import { currentBar } from "@/lib/brand/current";

/** The id comes from the URL (a push can deep-link here), so there is no static shell. */
export const instant = false;

/** comandas-mozo S2: the waiter's Mesa screen. The client reads the id from the address (modo-offline). */
export default async function MesaMozoPage({ params }: PageProps<"/mozo/mesa/[id]">) {
  // Without this the build tries to prerender a page whose address it does not know, and fails.
  await params;
  const { bar, copy } = currentBar();
  return <VistasMozo copy={copy} zonaHoraria={bar.zonaHoraria} />;
}
