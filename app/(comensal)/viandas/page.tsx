import type { Metadata } from "next";
import { Viandas } from "@/components/viandas/viandas";
import { currentBar } from "@/lib/brand/current";

export const metadata: Metadata = { title: "Viandas" };

/** S3 S6 S7 S13: customer viandas — today and tomorrow, order and cancel. */
export default function ViandasPage() {
  return <Viandas zona={currentBar().bar.zonaHoraria} />;
}
