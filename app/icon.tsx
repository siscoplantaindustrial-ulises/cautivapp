import { currentBar } from "@/lib/brand/current";
import { iconoLuna } from "@/lib/brand/icono";

/** any: transparent moon; maskable: opaque night background with the moon inside the 80% safe zone. */
const ICONOS = {
  "192": { lado: 192, margen: 0, fondo: false },
  "512": { lado: 512, margen: 0, fondo: false },
  maskable: { lado: 512, margen: 0.12, fondo: true },
} as const;
type IconoId = keyof typeof ICONOS;

export function generateImageMetadata() {
  return (Object.keys(ICONOS) as IconoId[]).map((id) => ({
    id,
    contentType: "image/png",
    size: { width: ICONOS[id].lado, height: ICONOS[id].lado },
  }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  const { lado, margen, fondo } = ICONOS[(await id) as IconoId] ?? ICONOS["192"];
  const bar = currentBar();
  return iconoLuna(bar, lado, { margen, fondo: fondo ? bar.theme.colores.noche.bg : undefined });
}
