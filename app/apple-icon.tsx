import { currentBar } from "@/lib/brand/current";
import { iconoLuna } from "@/lib/brand/icono";

/** iOS fills transparent pixels, so the touch icon is opaque: the moon over the night background. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const bar = currentBar();
  return iconoLuna(bar, size.width, { margen: 0.08, fondo: bar.theme.colores.noche.bg });
}
