"use client";

/** Casillas de sectores de producción; el servidor valida la asignación. */
export function SelectorSectores({
  sectores,
  valor,
  onCambio,
  legend,
  ayuda,
}: {
  sectores: readonly { _id: string; nombre: string }[];
  valor: readonly string[];
  onCambio: (ids: string[]) => void;
  legend: string;
  ayuda: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-text-muted">{legend}</legend>
      <p className="text-sm text-text-muted">{ayuda}</p>
      <div className="grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
        {sectores.map((s) => (
          <label key={s._id} className="flex min-h-11 items-center gap-3 border-b border-rule py-1">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={valor.includes(s._id)}
              onChange={() => onCambio(valor.includes(s._id) ? valor.filter((x) => x !== s._id) : [...valor, s._id])}
            />
            <span>{s.nombre}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
