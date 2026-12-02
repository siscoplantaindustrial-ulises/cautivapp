/**
 * Ornaments that always inform something (docs/diseno.md):
 * `corte` is a double-hairline filete with a rhombus and scrolls between sections (rediseno-ui S1, S10);
 * `progreso` is the guarda pampa (stepped rhombus) counting steps (order, points).
 */
const ROMBO = "M11 1h2v2h2v2h2v4h-2v2h-2v2h-2v-2H9v-2H7V5h2V3h2zM11 6h2v2h-2z";
const UNION = "M0 6.5h7v1H0zM17 6.5h7v1h-7z";
const CELDA = { w: 24, h: 14 };

type Props =
  | { variante?: "corte"; className?: string }
  | { variante: "progreso"; valor: number; total: number; etiqueta: string; className?: string };

export function Guarda(props: Props) {
  if (props.variante === "progreso") return <GuardaProgreso {...props} />;

  return (
    <div role="separator" aria-hidden="true" className={`flex w-full items-center gap-2 text-ornament ${props.className ?? ""}`}>
      {/* a hairline over a finer one, like a printed filete */}
      <span className="flex flex-1 flex-col gap-[2px]">
        <span className="h-px bg-current opacity-70" />
        <span className="h-px bg-current opacity-35" />
      </span>
      <svg viewBox="0 0 64 14" className="h-3.5 w-16 shrink-0" fill="none" stroke="currentColor" strokeWidth={1} strokeLinecap="round" strokeLinejoin="round">
        <path d="M32 2l5 5-5 5-5-5zM32 5l2 2-2 2-2-2zM24 7c-3-4-7-4-10-1-2 2-5 2-8-1M40 7c3-4 7-4 10-1 2 2 5 2 8-1M3 7h2M59 7h2" />
        <circle cx="12" cy="9.5" r="0.8" />
        <circle cx="52" cy="9.5" r="0.8" />
      </svg>
      <span className="flex flex-1 flex-col gap-[2px]">
        <span className="h-px bg-current opacity-70" />
        <span className="h-px bg-current opacity-35" />
      </span>
    </div>
  );
}

function GuardaProgreso({
  valor,
  total,
  etiqueta,
  className,
}: {
  valor: number;
  total: number;
  etiqueta: string;
  className?: string;
}) {
  const hechos = Math.max(0, Math.min(total, Math.round(valor)));
  return (
    <div
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={hechos}
      className={`flex ${className ?? ""}`}
    >
      {Array.from({ length: total }, (_, i) => (
        <svg key={i} viewBox={`0 0 ${CELDA.w} ${CELDA.h}`} className="h-3.5 flex-1" aria-hidden="true">
          <path d={UNION} className="fill-text-muted" />
          <path
            d={ROMBO}
            fillRule="evenodd"
            className={i < hechos ? "fill-ornament" : "fill-rule"}
          />
        </svg>
      ))}
    </div>
  );
}
