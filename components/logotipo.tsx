/**
 * Typographic logotype, used until the bar has a real logo (spec §14).
 * The name always comes from bars/<bar>/bar.ts.
 */
export function Logotipo({ nombre, tamano = "md" }: { nombre: string; tamano?: "sm" | "md" | "xl" }) {
  const [articulo, ...resto] = nombre.split(" ");
  const tieneArticulo = resto.length > 0 && articulo.length <= 3;
  const size = { sm: "text-2xl", md: "text-4xl", xl: "text-7xl sm:text-8xl" }[tamano];

  return (
    <span className={`cartel inline-flex flex-col items-center ${size}`}>
      {tieneArticulo && (
        <span className="font-serif text-[0.38em] font-normal normal-case italic tracking-normal text-primary">
          {articulo}
        </span>
      )}
      <span>{tieneArticulo ? resto.join(" ") : nombre}</span>
    </span>
  );
}
