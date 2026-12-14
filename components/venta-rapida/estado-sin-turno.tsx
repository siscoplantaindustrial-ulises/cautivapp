import { botonPrincipal } from "@/components/acceso/estilos";

/** S9: no hay venta abierta; "Abrir" empieza una. */
export function EstadoSinTurno({
  t,
  abriendo,
  onAbrir,
}: {
  t: { titulo: string; texto: string; abrir: string; abriendo: string };
  abriendo: boolean;
  onAbrir: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-ornament p-8 text-center">
      <h2 className="cartel text-2xl">{t.titulo}</h2>
      <p className="max-w-md text-text-muted">{t.texto}</p>
      <button type="button" className={botonPrincipal} disabled={abriendo} onClick={onAbrir}>
        {abriendo ? t.abriendo : t.abrir}
      </button>
    </div>
  );
}
