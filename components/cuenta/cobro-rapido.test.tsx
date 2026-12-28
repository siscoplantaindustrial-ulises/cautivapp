import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CobroRapido, type MedioManual } from "./cobro-rapido";

const nada = () => {};
const html = (elegido: MedioManual | null, pendiente = false) =>
  renderToStaticMarkup(
    <CobroRapido monto={1250000} elegido={elegido} pendiente={pendiente} alElegir={nada} alConfirmar={nada} alVolver={nada} alVerOpciones={nada} />,
  );

describe("cobro rápido", () => {
  it("muestra los tres medios con el total, y el resto detrás de un botón", () => {
    const h = html(null);
    expect(h.match(/\$ 12\.500/g)).toHaveLength(3);
    for (const m of ["Efectivo", "Tarjeta", "Transferencia", "Dividir, propina u otro monto"]) expect(h).toContain(m);
    expect(h).not.toContain("Sí, cobrar");
  });
  it("pregunta una vez, con el monto y el medio", () => {
    const h = html("tarjeta");
    expect(h).toContain("¿Cobrás $ 12.500 con tarjeta?");
    expect(h).toContain("Sí, cobrar");
  });
  it("mientras cobra no se puede volver a tocar", () => {
    expect(html("efectivo", true).match(/disabled=""/g)).toHaveLength(2);
  });
});
