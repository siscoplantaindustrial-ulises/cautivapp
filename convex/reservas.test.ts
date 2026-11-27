// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJES_RESERVA } from "./_lib/reservas";
import { expectError, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { AHORA, CONFIG, RESERVA, ar, configurar, panel, reservas, todas } from "./_test/reservas.helper";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA); // jueves 19/11/2026 12:00, hora del bar
});
afterEach(() => vi.useRealTimers());

async function listo() {
  const f = await setup();
  await configurar(f);
  return f;
}
const reservar = (f: Fixture, over: Record<string, unknown> = {}) => f.t.mutation(reservas.crear, { ...RESERVA, ...over });
const libre = async (f: Fixture, fecha: string, hora: string) =>
  (await f.t.query(reservas.disponibilidad, { fecha })).franjas.find((x: { hora: string }) => x.hora === hora)?.libre ?? 0;

describe("S1: formulario y validaciones", () => {
  it("reserva confirmada: devuelve solo el token y guarda los datos normalizados", async () => {
    const f = await listo();
    const res = await reservar(f, { nombre: "  Ana   Pérez ", observaciones: " cumpleaños " });
    expect(Object.keys(res)).toEqual(["token"]);
    expect(res.token).toMatch(/^[0-9a-f]{32}$/);
    const rows = await todas(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      fecha: "2026-11-19",
      hora: "20:00",
      inicioMs: ar("2026-11-19T20:00"),
      personas: 4,
      nombre: "Ana Pérez",
      telefono: "+541155551234",
      observaciones: "cumpleaños",
      estado: "confirmada",
      origen: "publico",
      token: res.token,
    });
  });

  it.each([0, 41, -1, 2.5])("personas %s se rechaza y no guarda nada", async (personas) => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => reservar(f, { personas }), "INVALID_INPUT", MENSAJES_RESERVA.personas);
  });

  it.each([1, 40])("personas %s es válido", async (personas) => {
    const f = await listo();
    await reservar(f, { personas });
    expect((await todas(f))[0].personas).toBe(personas);
  });

  it("una fecha pasada se rechaza", async () => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-18" }), "INVALID_INPUT", MENSAJES_RESERVA.fueraDeVentana(30));
  });

  it("hoy vale si la franja todavía no empezó; si ya empezó se rechaza", async () => {
    const f = await listo();
    await reservar(f, { hora: "21:30" });
    vi.setSystemTime(ar("2026-11-19T21:30"));
    await expectRejectedUnchanged(f, () => reservar(f, { hora: "21:30", telefono: "11 4444-0000" }), "INVALID_INPUT", MENSAJES_RESERVA.yaEmpezo);
  });

  it("el día 30 vale y el día 31 se rechaza", async () => {
    const f = await listo();
    await reservar(f, { fecha: "2026-12-19" }); // sábado, hoy + 30
    expect((await todas(f))[0].fecha).toBe("2026-12-19");
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-12-20", telefono: "11 4444-0000" }), "INVALID_INPUT", MENSAJES_RESERVA.fueraDeVentana(30));
  });

  it("un día sin franjas no recibe reservas", async () => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-23" }), "INVALID_INPUT", MENSAJES_RESERVA.franja); // lunes
    await expectRejectedUnchanged(f, () => reservar(f, { hora: "20:30" }), "INVALID_INPUT", MENSAJES_RESERVA.franja);
  });

  it("sin configuración no hay franjas: nada se puede reservar", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => reservar(f), "INVALID_INPUT", MENSAJES_RESERVA.franja);
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).toEqual({ fecha: "2026-11-19", franjas: [] });
  });

  it("teléfono inválido, nombre inválido y fecha mal escrita se rechazan", async () => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => reservar(f, { telefono: "123" }), "INVALID_INPUT", MENSAJES_RESERVA.telefono);
    await expectRejectedUnchanged(f, () => reservar(f, { nombre: "A" }), "INVALID_INPUT", MENSAJES_RESERVA.nombre);
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-02-31" }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "mañana" }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
  });
});

describe("S2: disponibilidad", () => {
  it("lista las franjas del día con lugar y descuenta lo reservado", async () => {
    const f = await listo();
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).toEqual({
      fecha: "2026-11-19",
      franjas: [
        { hora: "20:00", libre: 40 },
        { hora: "21:30", libre: 40 },
        { hora: "23:00", libre: 40 },
      ],
    });
    await reservar(f, { personas: 15 });
    expect(await libre(f, "2026-11-19", "20:00")).toBe(25);
    expect(await libre(f, "2026-11-19", "21:30")).toBe(40);
  });

  it("no ofrece franjas llenas, ya empezadas, ni fechas fuera de la ventana", async () => {
    const f = await listo();
    await reservar(f, { personas: 40 });
    vi.setSystemTime(ar("2026-11-19T21:45"));
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).franjas).toEqual([{ hora: "23:00", libre: 40 }]);
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-18" })).franjas).toEqual([]);
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-12-20" })).franjas).toEqual([]);
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-23" })).franjas).toEqual([]);
  });

  it("una fecha mal escrita es INVALID_INPUT", async () => {
    const f = await listo();
    await expectError(f.t.query(reservas.disponibilidad, { fecha: "2026-13-01" }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
  });
});

describe("S3 R1 R2: cupo", () => {
  it("sin cupo no guarda nada y ofrece las franjas cercanas con lugar (mismo día primero, hasta 3)", async () => {
    const f = await listo();
    await reservar(f, { personas: 40, telefono: "11 4444-0001" });
    await reservar(f, { hora: "23:00", personas: 38, telefono: "11 4444-0002" });
    const antes = await f.snapshot();
    const error = (await reservar(f, { personas: 5, telefono: "11 4444-0003" }).then(
      () => undefined,
      (e: unknown) => e,
    )) as { data: unknown };
    expect(error.data).toEqual({
      code: "CONFLICT",
      message: MENSAJES_RESERVA.sinCupo,
      alternativas: [
        { fecha: "2026-11-19", hora: "21:30", libre: 40 },
        // 23:00 tiene 2 libres: no alcanza para 5
        { fecha: "2026-11-20", hora: "20:00", libre: 40 },
        { fecha: "2026-11-21", hora: "20:00", libre: 40 },
      ],
    });
    expect(await f.snapshot()).toEqual(antes);
  });

  it("una reserva que supera el cupo de la franja entera nunca entra", async () => {
    const f = await listo();
    await f.as("dueno").mutation(panel.guardarConfiguracion, { ...CONFIG, franjas: [{ dia: 4, hora: "20:00", cupo: 10 }] });
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 11 }));
  });

  it("Cancelar libera cupo: el lugar vuelve a estar disponible", async () => {
    const f = await listo();
    const { token } = await reservar(f, { personas: 40 });
    expect(await libre(f, "2026-11-19", "20:00")).toBe(0);
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 1, telefono: "11 4444-0009" }));
    expect(await f.t.mutation(reservas.cancelar, { token })).toBeNull();
    expect(await libre(f, "2026-11-19", "20:00")).toBe(40);
    await reservar(f, { personas: 40, telefono: "11 4444-0009" });
    expect(await libre(f, "2026-11-19", "20:00")).toBe(0);
  });

  it("cada franja tiene su propio cupo", async () => {
    const f = await listo();
    await reservar(f, { personas: 40 });
    await reservar(f, { hora: "21:30", personas: 40 });
    expect(await todas(f)).toHaveLength(2);
  });
});

async function expectRejectedUnchangedConflict(f: Fixture, call: () => Promise<unknown>) {
  const antes = await f.snapshot();
  const error = (await call().then(
    () => undefined,
    (e: unknown) => e,
  )) as { data?: { code?: string; message?: string } } | undefined;
  expect(error?.data?.code).toBe("CONFLICT");
  expect(error?.data?.message).toBe(MENSAJES_RESERVA.sinCupo);
  expect(await f.snapshot()).toEqual(antes);
}

describe("S5: límite por teléfono", () => {
  it("la tercera reserva activa con el mismo teléfono se rechaza, también escrito distinto", async () => {
    const f = await listo();
    await reservar(f);
    await reservar(f, { fecha: "2026-11-20", telefono: "+54 9 11 5555 1234" });
    await expectRejectedUnchanged(
      f,
      () => reservar(f, { fecha: "2026-11-21", telefono: "011 15 5555-1234" }),
      "CONFLICT",
      MENSAJES_RESERVA.limite(2),
    );
    expect(await todas(f)).toHaveLength(2);
  });

  it("otro teléfono no tiene el límite; cancelar o pasar la franja libera el lugar del límite", async () => {
    const f = await listo();
    const a = await reservar(f);
    await reservar(f, { fecha: "2026-11-20" });
    await reservar(f, { telefono: "11 4444-0001" });
    await f.t.mutation(reservas.cancelar, { token: a.token });
    await reservar(f, { fecha: "2026-11-21" });
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-22" }), "CONFLICT", MENSAJES_RESERVA.limite(2));
    // empezada la franja del 20/11 deja de ser activa: queda 1 activa y entra otra
    vi.setSystemTime(ar("2026-11-20T20:30"));
    await reservar(f, { fecha: "2026-11-22" });
  });

  it("usa el límite configurado", async () => {
    const f = await setup();
    await configurar(f, { ...CONFIG, limitePorTelefono: 1 });
    await reservar(f);
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-20" }), "CONFLICT", MENSAJES_RESERVA.limite(1));
  });
});

describe("S4: enlace propio", () => {
  it("el token muestra solo esa reserva, sin teléfono ni token", async () => {
    const f = await listo();
    const { token } = await reservar(f, { observaciones: "ventana" });
    await reservar(f, { fecha: "2026-11-20", nombre: "Otra Persona", telefono: "11 4444-0001" });
    const vista = await f.t.query(reservas.porToken, { token });
    expect(vista).toEqual({
      fecha: "2026-11-19",
      hora: "20:00",
      inicioEn: ar("2026-11-19T20:00"),
      personas: 4,
      nombre: "Ana Pérez",
      observaciones: "ventana",
      estado: "confirmada",
      cancelable: true,
    });
  });

  it("un token incorrecto, mal formado o alterado no encuentra nada", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    const alterado = (token[0] === "a" ? "b" : "a") + token.slice(1);
    for (const t of [alterado, "", "x", token.toUpperCase(), "0".repeat(32)]) {
      expect(await f.t.query(reservas.porToken, { token: t })).toBeNull();
      await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token: t }), "NOT_FOUND");
    }
    expect((await todas(f))[0].estado).toBe("confirmada");
  });

  it("cancela con el token antes de empezar la franja", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    vi.setSystemTime(ar("2026-11-19T19:59"));
    await f.t.mutation(reservas.cancelar, { token });
    const [r] = await todas(f);
    expect(r).toMatchObject({ estado: "cancelada", canceladaEn: ar("2026-11-19T19:59") });
    expect(await f.t.query(reservas.porToken, { token })).toMatchObject({ estado: "cancelada", cancelable: false });
  });

  it("a la hora de la franja (o después) ya no se puede cancelar", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    vi.setSystemTime(ar("2026-11-19T20:00"));
    expect(await f.t.query(reservas.porToken, { token })).toMatchObject({ estado: "confirmada", cancelable: false });
    await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token }), "CONFLICT", MENSAJES_RESERVA.yaEmpezoCancelar);
  });

  it("S8: una reserva ya cancelada no se cancela de nuevo", async () => {
    const f = await listo();
    const { token } = await reservar(f);
    await f.t.mutation(reservas.cancelar, { token });
    await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token }), "INVALID_TRANSITION", MENSAJES_RESERVA.noCancelable);
  });
});
