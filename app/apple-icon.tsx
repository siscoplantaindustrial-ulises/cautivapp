import { currentBar } from "@/lib/brand/current";
import { iconoTipografico } from "@/lib/brand/icono";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return iconoTipografico(currentBar(), size.width, 0.08);
}
