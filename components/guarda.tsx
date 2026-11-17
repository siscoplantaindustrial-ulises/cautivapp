import { useId } from "react";

/**
 * Guarda pampa: the only ornament, and it always informs something
 * (docs/diseno.md): a cut between sections, or progress (order, points).
 * Stepped rhombus with a hollow center, joined by a thin bar.
 */
const ROMBO = "M11 1h2v2h2v2h2v4h-2v2h-2v2h-2v-2H9v-2H7V5h2V3h2zM11 6h2v2h-2z";
const UNION = "M0 6.5h7v1H0zM17 6.5h7v1h-7z";
const CELDA = { w: 24, h: 14 };

type Props =
  | { variante?: "corte"; className?: string }
  | { variante: "progreso"; valor: number; total: number; etiqueta: string; className?: string };

export function Guarda(props: Props) {
  const id = useId();
  if (props.variante === "progreso") return <GuardaProgreso {...props} />;

  return (
    <svg
      role="separator"
      aria-hidden="true"
      className={`block h-3.5 w-full ${props.className ?? ""}`}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <pattern id={id} width={CELDA.w} height={CELDA.h} patternUnits="userSpaceOnUse" x="50%">
          <path d={UNION} className="fill-text-muted" />
          <path d={ROMBO} fillRule="evenodd" className="fill-ornament" />
        </pattern>
      </defs>
      <rect width="100%" height={CELDA.h} fill={`url(#${id})`} />
    </svg>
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
