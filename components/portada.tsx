import type { CSSProperties, ReactNode } from "react";

/**
 * Hero band over an ambience photo (rediseno-ui S11). The photo is a decorative CSS background
 * (`cover`, its own layer) under a warm dark gradient (`.portada` in app/globals.css) that keeps cream text
 * at 4.5:1 or better where it sits (the lower part). The band is `data-clima="noche"`, so it
 * paints dark wood and cream text on its own: when the photo file is missing the background
 * image simply does not load and the wood stays. The caller passes the real heading level.
 *
 * `foto` is a public path, usually `currentBar().theme.fotos.portada`.
 * Text sits at the bottom by default; `centrado` puts it mid-band and darkens the middle instead; extra content (buttons, a Grabado) goes in `children`.
 */
export function Portada({
  foto,
  titulo,
  subtitulo,
  nivel = 1,
  centrado = false,
  children,
  className,
}: {
  foto?: string;
  titulo?: string;
  subtitulo?: string;
  /** Heading level of `titulo`, so the page keeps one logical outline. */
  nivel?: 1 | 2 | 3;
  /** Text block sits mid-band (Hoy): the overlay darkens the middle band instead of the bottom. */
  centrado?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const Titulo = `h${nivel}` as const;
  const style: CSSProperties | undefined = foto ? { backgroundImage: `url("${foto}")` } : undefined;

  return (
    <section
      data-clima="noche"
      className={`portada ${centrado ? "portada-centro " : ""}flex min-h-56 flex-col justify-end gap-2 rounded-2xl px-6 pt-24 pb-6 text-text shadow-md sm:min-h-72 ${className ?? ""}`}
    >
      {style && <span aria-hidden="true" style={style} className="portada-foto" />}
      {titulo && <Titulo className="cartel text-4xl text-text [text-shadow:0_1px_3px_rgb(0_0_0/0.55),0_2px_16px_rgb(0_0_0/0.5)] sm:text-5xl">{titulo}</Titulo>}
      {subtitulo && <p className="font-serif text-xl text-text italic [text-shadow:0_1px_3px_rgb(0_0_0/0.55),0_1px_12px_rgb(0_0_0/0.5)]">{subtitulo}</p>}
      {children}
    </section>
  );
}
