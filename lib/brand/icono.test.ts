import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { bars } from "@/bars";

const PUBLIC = join(__dirname, "..", "..", "public");

describe("bar images referenced by the theme exist on disk", () => {
  it.each(Object.values(bars).map(({ bar }) => bar.id))("%s", (id) => {
    const { theme } = Object.values(bars).find(({ bar }) => bar.id === id)!;
    const rutas = [...Object.values(theme.fotos), theme.icono];
    const faltan = rutas.filter((ruta) => !existsSync(join(PUBLIC, ruta)));
    expect(faltan).toEqual([]);
  });
});

describe("brand icon (icono-luna.png)", () => {
  it("is a square PNG with transparent corners and a fully opaque moon centre", async () => {
    const theme = Object.values(bars)[0].theme;
    const { data, info } = await sharp(join(PUBLIC, theme.icono)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(info.height);
    expect(info.channels).toBe(4);
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    const w = info.width - 1;
    const h = info.height - 1;
    expect([alpha(0, 0), alpha(w, 0), alpha(0, h), alpha(w, h)]).toEqual([0, 0, 0, 0]);
    expect(alpha(info.width >> 1, info.height >> 1)).toBe(255);
  });

  it("has no black fringe on the rim: opaque pixels are never the black backdrop", async () => {
    const theme = Object.values(bars)[0].theme;
    const { data, info } = await sharp(join(PUBLIC, theme.icono)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let fringe = 0;
    for (let p = 0; p < data.length; p += 4) {
      // Pixels that are nearly opaque must not be the black backdrop (pure black, i.e. luminance below 20).
      if (data[p + 3] > 200 && data[p] < 20) fringe++;
    }
    expect(fringe).toBeLessThan(info.width * info.height * 0.001);
  });
});
