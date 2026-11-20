import type { Metadata, Viewport } from "next";
import { Alegreya, Archivo, DM_Serif_Display } from "next/font/google";
import { MarcaClienteProvider } from "@/components/marca-cliente";
import { Providers } from "@/components/providers";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { currentBar } from "@/lib/brand/current";
import { themeCss } from "@/lib/brand/css";
import "./globals.css";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
});

const alegreya = Alegreya({
  variable: "--font-alegreya",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});

const dmSerif = DM_Serif_Display({
  variable: "--font-dm-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

export function generateMetadata(): Metadata {
  const { bar, copy } = currentBar();
  return {
    title: { default: bar.nombre, template: `%s · ${bar.nombre}` },
    description: copy.marca.descripcion,
    applicationName: bar.nombre,
    appleWebApp: { capable: true, title: bar.nombre, statusBarStyle: "black-translucent" },
    formatDetection: { telephone: false },
  };
}

export function generateViewport(): Viewport {
  const { theme } = currentBar();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: theme.colores.dia.bg,
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  const { bar, theme, copy } = currentBar();

  return (
    <html
      lang={bar.idioma}
      // rediseno-ui S4: paper by default; the staff sidebar and the kitchen mark themselves noche.
      data-clima="dia"
      className={`${archivo.variable} ${alegreya.variable} ${dmSerif.variable}`}
    >
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
      </head>
      <body>
        <MarcaClienteProvider value={{ nombre: bar.nombre, errores: copy.errores }}>
          <Providers>{children}</Providers>
        </MarcaClienteProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
