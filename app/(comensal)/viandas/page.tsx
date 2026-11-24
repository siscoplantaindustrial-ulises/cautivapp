import type { Metadata } from "next";
import { Viandas } from "@/components/viandas/viandas";
import { currentBar } from "@/lib/brand/current";
import { configRecibo } from "@/lib/recibos/config";

export const metadata: Metadata = { title: "Viandas" };

/** S3 S6 S7 S13: customer viandas — today and tomorrow, order and cancel. */
export default function ViandasPage() {
  const actual = currentBar();
  const { bar, theme } = actual;
  return <Viandas zona={bar.zonaHoraria} foto={theme.fotos.bodegon} recibo={configRecibo(actual)} />;
}
