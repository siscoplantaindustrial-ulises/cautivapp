/**
 * Corner flourishes (rediseno-ui S10): a small vintage detail for the corners of a card,
 * a menu or a receipt. Put it inside a `relative` container; it never takes space.
 * Use sparingly: one or two cards per screen.
 */
const ESQUINA = "M2 30V10C2 5 5 2 10 2h20M2 18c0-8 8-10 12-6s0 10-6 8M10 2c0 8 6 10 10 7M7 7c3 0 6 3 6 6";

const posiciones = [
  "top-1.5 left-1.5",
  "top-1.5 right-1.5 -scale-x-100",
  "bottom-1.5 left-1.5 -scale-y-100",
  "bottom-1.5 right-1.5 scale-[-1]",
];

export function Esquinas({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`pointer-events-none absolute inset-0 text-ornament ${className ?? ""}`}>
      {posiciones.map((pos) => (
        <svg
          key={pos}
          viewBox="0 0 32 32"
          className={`absolute size-7 opacity-70 ${pos}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={1}
          strokeLinecap="round"
        >
          <path d={ESQUINA} />
        </svg>
      ))}
    </span>
  );
}
