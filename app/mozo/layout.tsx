import type { Metadata } from "next";
import { StaffShell } from "@/components/staff-shell";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.mozo.titulo };
}

export default function MozoLayout({ children }: LayoutProps<"/mozo">) {
  const { mozo } = currentBar().copy;
  return (
    <StaffShell titulo={mozo.titulo} inicio="/mozo" nav={mozo.nav} requiere={mozo.permiso}>
      {children}
    </StaffShell>
  );
}
