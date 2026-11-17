import type { Metadata, Viewport } from "next";
import { Alegreya, Archivo } from "next/font/google";
import { ClimaAuto } from "@/components/clima/clima-auto";
import { MarcaClienteProvider } from "@/components/marca-cliente";
import { Providers } from "@/components/providers";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { currentBar } from "@/lib/brand/current";
import { themeCss } from "@/lib/brand/css";
import { climaScript } from "@/lib/clima";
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
    themeColor: [
      { media: "(prefers-color-scheme: dark)", color: theme.colores.noche.bg },
      { media: "(prefers-color-scheme: light)", color: theme.colores.dia.bg },
    ],
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  const { bar, theme, copy } = currentBar();
  const clima = { zonaHoraria: bar.zonaHoraria, ...theme.horario };

  return (
    <html
      lang={bar.idioma}
      data-clima="noche"
      suppressHydrationWarning
      className={`${archivo.variable} ${alegreya.variable}`}
    >
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCss(theme) }} />
        <script dangerouslySetInnerHTML={{ __html: climaScript(clima) }} />
      </head>
      <body>
        <MarcaClienteProvider value={{ nombre: bar.nombre, errores: copy.errores }}>
          <Providers>{children}</Providers>
        </MarcaClienteProvider>
        <ClimaAuto config={clima} />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
