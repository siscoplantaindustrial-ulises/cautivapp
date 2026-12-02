/**
 * Typographic logotype, used until the bar sends its final logo (rediseno-ui S3).
 * This component is the single swap point: every screen draws the brand through it.
 * The name always comes from bars/<bar>/bar.ts.
 *
 * Placeholder look: the name in display serif caps with generous tracking, flanked by thin
 * rules that end in an arrow, and a small flourish underneath.
 */
export function Logotipo({
  nombre,
  tamano = "md",
  enLinea = false,
}: {
  nombre: string;
  /** `hero` grows with the screen (height and width), capped so it always fits. */
  tamano?: "sm" | "md" | "xl" | "hero";
  /** Compact single line, without flanks or flourish, for headers and the staff sidebar. */
  enLinea?: boolean;
}) {
  const size = {
    sm: "text-xl",
    md: "text-3xl",
    xl: "text-5xl sm:text-6xl",
    hero: "text-[clamp(1.6rem,min(4.6dvh,7.4vw),3.4rem)]",
  }[tamano];
  const adornado = !enLinea && tamano !== "sm";

  return (
    <span className={`font-display inline-flex max-w-full flex-col items-center leading-none uppercase ${size}`}>
      <span className="flex items-center gap-[0.45em]">
        {adornado && <Flecha />}
        {/* trailing tracking is pulled back so the name stays optically centered */}
        <span className="whitespace-nowrap tracking-[0.16em] [margin-right:-0.16em]">{nombre}</span>
        {adornado && <Flecha invertida />}
      </span>
      {adornado && (
        <svg
          viewBox="0 0 120 10"
          aria-hidden="true"
          className="mt-[0.3em] h-[0.2em] w-[4.4em] text-ornament"
          fill="none"
          stroke="currentColor"
          strokeWidth={1}
          strokeLinecap="round"
        >
          <path d="M2 5h44M74 5h44" />
          <path d="M60 1l4 4-4 4-4-4zM50 5c3-3 5-3 6 0M70 5c-3-3-5-3-6 0" />
        </svg>
      )}
    </span>
  );
}

/** Thin rule ending in an arrow head that points at the name. */
function Flecha({ invertida = false }: { invertida?: boolean }) {
  return (
    <svg
      viewBox="0 0 40 10"
      aria-hidden="true"
      className={`h-[0.3em] w-[1em] shrink text-ornament ${invertida ? "-scale-x-100" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M0 5h38M33 1.5L38 5l-5 3.5" />
    </svg>
  );
}
