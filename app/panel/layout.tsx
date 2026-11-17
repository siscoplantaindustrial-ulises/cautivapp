import type { Metadata } from "next";
import { StaffShell } from "@/components/staff-shell";
import { currentBar } from "@/lib/brand/current";

export function generateMetadata(): Metadata {
  return { title: currentBar().copy.panel.titulo };
}

export default function PanelLayout({ children }: LayoutProps<"/panel">) {
  const { panel } = currentBar().copy;
  return (
    <StaffShell titulo={panel.titulo} inicio="/panel" nav={panel.nav} lateral>
      {children}
    </StaffShell>
  );
}
