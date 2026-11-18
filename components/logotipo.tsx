/**
 * Typographic logotype, used until the bar has a real logo (spec §14).
 * The name always comes from bars/<bar>/bar.ts.
 */
export function Logotipo({
  nombre,
  tamano = "md",
  enLinea = false,
}: {
  nombre: string;
  /** `hero` grows with the screen (height and width), capped so it always fits. */
  tamano?: "sm" | "md" | "xl" | "hero";
  /** Article and name on one line, for compact staff headers. */
  enLinea?: boolean;
}) {
  const [articulo, ...resto] = nombre.split(" ");
  const tieneArticulo = resto.length > 0 && articulo.length <= 3;
  const size = {
    sm: "text-2xl",
    md: "text-4xl",
    xl: "text-7xl sm:text-8xl",
    hero: "text-[clamp(4.5rem,min(9.5dvh,22vw),8rem)]",
  }[tamano];
  // Stacked article relative to the name: small logotypes need a bigger ratio to stay legible.
  const articuloSize = enLinea ? "text-[0.7em]" : tamano === "sm" ? "text-[0.6em]" : "text-[0.38em]";

  return (
    <span className={`cartel inline-flex items-center ${enLinea ? "flex-row items-baseline gap-1" : "flex-col"} ${size}`}>
      {tieneArticulo && (
        <span
          className={`font-serif font-normal normal-case italic tracking-normal text-primary ${articuloSize}`}
        >
          {articulo}
        </span>
      )}
      <span>{tieneArticulo ? resto.join(" ") : nombre}</span>
    </span>
  );
}
