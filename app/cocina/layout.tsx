import type { Metadata } from "next";
import { StaffShell } from "@/components/staff-shell";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.cocina.titulo };
}

export default function CocinaLayout({ children }: LayoutProps<"/cocina">) {
  const { cocina } = currentBar().copy;
  return (
    <StaffShell titulo={cocina.titulo} inicio="/cocina" requiere={cocina.permiso} noche>
      {children}
    </StaffShell>
  );
}
