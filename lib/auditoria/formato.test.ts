import { describe, expect, it } from "vitest";
import { findBar } from "@/bars";
import { AUDIT_ACCIONES, AUDIT_ENTIDADES } from "@/convex/_lib/auditCatalog";
import { filasDetalle, formatearFecha, humanizar, type TextosDetalle } from "./formato";

const t: TextosDetalle = {
  claves: { estado: "Estado", permisosExtra: "Permisos extra" },
  valores: { activa: "Activa", "orders.read": "Ver pedidos" },
  si: "Sí",
  no: "No",
  sinValor: "—",
};

describe("formatearFecha", () => {
  it("renders on the zone's clock", () => {
    const ms = Date.UTC(2025, 2, 10, 2, 5, 9); // 23:05:09 of the 9th in UTC-3
    expect(formatearFecha(ms, "America/Argentina/Buenos_Aires")).toBe("09/03/2025 23:05:09");
    expect(formatearFecha(ms, "UTC")).toBe("10/03/2025 02:05:09");
  });
  it("shows midnight as 00, not 24", () => {
    expect(formatearFecha(Date.UTC(2025, 0, 1), "UTC")).toBe("01/01/2025 00:00:00");
  });
});

describe("filasDetalle", () => {
  it("gives nothing for null", () => {
    expect(filasDetalle(null, t)).toEqual([]);
  });

  it("labels fields, translates known values and hides ids and secrets", () => {
    const rows = filasDetalle(
      {
        userId: "k17abc",
        roleId: "j57xyz",
        estado: "activa",
        permisosExtra: ["orders.read", "otro.permiso"],
        email: null,
        accessToken: "s3cr3t",
        rolClave: "mozo",
      },
      t,
    );
    expect(rows).toEqual([
      { clave: "Estado", texto: "Activa" },
      { clave: "Permisos extra", texto: "Ver pedidos, otro.permiso" },
      { clave: "Email", texto: "—" },
      { clave: "Rol clave", texto: "mozo" },
    ]);
  });

  it("renders booleans, empty lists and nested objects", () => {
    expect(filasDetalle({ anonimizado: false, permisosExtra: [], interno: { activo: true } }, t)).toEqual([
      { clave: "Anonimizado", texto: "No" },
      { clave: "Permisos extra", texto: "—" },
      { clave: "Interno › Activo", texto: "Sí" },
    ]);
  });

  it("humanizes unknown names", () => {
    expect(humanizar("rolClave")).toBe("Rol clave");
    expect(humanizar("some_field-name")).toBe("Some field name");
  });
});

describe("audit labels (copy)", () => {
  const { copy } = findBar(process.env.BAR_ID ?? "la-cautiva")!;
  it.each(AUDIT_ACCIONES)("action %s has a Spanish label", (accion) => {
    expect(copy.auditoria.acciones[accion]?.trim()).toBeTruthy();
  });
  it.each(AUDIT_ENTIDADES)("entity %s has a Spanish label", (entidad) => {
    expect(copy.auditoria.entidades[entidad]?.trim()).toBeTruthy();
  });
  it("has no label for something outside the catalog", () => {
    expect(Object.keys(copy.auditoria.acciones).sort()).toEqual([...AUDIT_ACCIONES].sort());
    expect(Object.keys(copy.auditoria.entidades).sort()).toEqual([...AUDIT_ENTIDADES].sort());
  });
});
