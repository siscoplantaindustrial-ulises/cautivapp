import Link from "next/link";

/** Enlace discreto a "Quejas y reseñas", para el pie de otras pantallas del comensal. */
export function EnlaceOpinion({ texto, className = "" }: { texto: string; className?: string }) {
  return (
    <Link
      href="/opiniones"
      className={`inline-flex min-h-11 items-center self-center text-center font-semibold text-text-muted underline underline-offset-4 hover:text-text ${className}`}
    >
      {texto}
    </Link>
  );
}
