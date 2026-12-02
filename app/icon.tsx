import { currentBar } from "@/lib/brand/current";
import { iconoTipografico } from "@/lib/brand/icono";

const ICONOS = {
  "192": { lado: 192, margen: 0 },
  "512": { lado: 512, margen: 0 },
  maskable: { lado: 512, margen: 0.12 },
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
  const { lado, margen } = ICONOS[(await id) as IconoId] ?? ICONOS["192"];
  return iconoTipografico(currentBar(), lado, margen);
}
