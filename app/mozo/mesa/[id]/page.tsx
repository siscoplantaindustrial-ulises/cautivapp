import { PantallaMesa } from "@/components/comandas/pantalla-mesa";
import { currentBar } from "@/lib/brand/current";

/** The id comes from the URL (a push can deep-link here), so there is no static shell. */
export const instant = false;

/** comandas-mozo S2: the waiter's Mesa screen. */
export default async function MesaMozoPage({ params }: PageProps<"/mozo/mesa/[id]">) {
  const { id } = await params;
  return <PantallaMesa mesaId={id} copy={currentBar().copy} />;
}
