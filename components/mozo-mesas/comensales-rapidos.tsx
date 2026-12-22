import { TEXTOS_MOZO_MESAS as t } from "@/bars/la-cautiva/textos-mozo-mesas";
import { botonSecundario } from "@/components/acceso/estilos";

const CANTIDADES = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Opens the table with one tap on the number of people, without the keyboard. */
export function ComensalesRapidos({ deshabilitado, alElegir }: { deshabilitado: boolean; alElegir: (n: number) => void }) {
  return (
    <div role="group" aria-label={t.abrir.rapido} className="flex flex-col gap-2">
      <p className="font-semibold">{t.abrir.rapido}</p>
      <div className="grid grid-cols-4 gap-2">
        {CANTIDADES.map((n) => (
          <button
            key={n}
            type="button"
            aria-label={t.abrir.abrirPara(n)}
            className={`${botonSecundario} cifras min-h-14 px-0 text-2xl`}
            disabled={deshabilitado}
            onClick={() => alElegir(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="text-sm text-text-muted">{t.abrir.rapidoAyuda}</p>
    </div>
  );
}
