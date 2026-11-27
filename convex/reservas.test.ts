// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIGURACION } from "./_lib/configuracion";
import { MENSAJES_RESERVA } from "./_lib/reservas";
import { expectError, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { AHORA, CONFIG, RESERVA, ar, configurar, panel, reservas, todas } from "./_test/reservas.helper";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

async function listo() {
  const f = await setup();
  await configurar(f);
  return f;
}
const reservar = (f: Fixture, over: Record<string, unknown> = {}) => f.t.mutation(reservas.crear, { ...RESERVA, ...over });
const libre = async (f: Fixture, fecha: string) => (await f.t.query(reservas.disponibilidad, { fecha })).libre as number;
const tel = (n: number) => `11 4444-${String(1000 + n)}`;
const errorDe = async (p: Promise<unknown>) =>
  (await p.then(
    () => undefined,
    (e: unknown) => e,
  )) as { data: { code: string; message: string; alternativas?: { fecha: string; libre: number }[] } };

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

  it("hoy vale si el momento elegido todavía no pasó; si ya pasó se rechaza", async () => {
    const f = await listo();
    await reservar(f, { hora: "21:30" });
    vi.setSystemTime(ar("2026-11-19T21:30"));
    await expectRejectedUnchanged(f, () => reservar(f, { hora: "21:30", telefono: "11 4444-0000" }), "INVALID_INPUT", MENSAJES_RESERVA.yaPaso);
    await reservar(f, { hora: "21:31", telefono: "11 4444-0000" });
  });

  it("el día 30 vale y el día 31 se rechaza", async () => {
    const f = await listo();
    await reservar(f, { fecha: "2026-12-19" }); // sábado, hoy + 30
    expect((await todas(f))[0].fecha).toBe("2026-12-19");
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-12-20", telefono: "11 4444-0000" }), "INVALID_INPUT", MENSAJES_RESERVA.fueraDeVentana(30));
  });

  it("teléfono inválido, nombre inválido y fecha mal escrita se rechazan", async () => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => reservar(f, { telefono: "123" }), "INVALID_INPUT", MENSAJES_RESERVA.telefono);
    await expectRejectedUnchanged(f, () => reservar(f, { nombre: "A" }), "INVALID_INPUT", MENSAJES_RESERVA.nombre);
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-02-31" }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "mañana" }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
  });
});

describe("S2: una sola ventana por noche", () => {
  it("cualquier minuto de 20:00 a 22:00, los dos incluidos; antes o después se rechaza", async () => {
    const f = await listo();
    const fuera = MENSAJES_RESERVA.fueraDeHorario("20:00", "22:00");
    expect(fuera).toBe("Solo se puede reservar entre 20:00 y 22:00, ni antes ni después.");
    for (const hora of ["19:59", "22:01", "00:00", "23:59"]) {
      await expectRejectedUnchanged(f, () => reservar(f, { hora }), "INVALID_INPUT", fuera);
    }
    for (const [i, hora] of ["20:00", "21:37", "22:00"].entries()) {
      await reservar(f, { fecha: `2026-11-2${i + 1}`, hora, personas: 1, telefono: tel(i) });
    }
    expect((await todas(f)).map((r) => [r.hora, r.inicioMs])).toEqual([
      ["20:00", ar("2026-11-21T20:00")],
      ["21:37", ar("2026-11-22T21:37")],
      ["22:00", ar("2026-11-23T22:00")],
    ]);
  });

  it("una hora mal escrita se rechaza y no guarda nada", async () => {
    const f = await listo();
    for (const hora of ["", "9:00", "25:00", "20:60", "20h", "20:00:00"]) {
      await expectRejectedUnchanged(f, () => reservar(f, { hora }), "INVALID_INPUT", MENSAJES_RESERVA.hora);
    }
  });

  it("la ventana sale de la configuración", async () => {
    const f = await setup();
    await configurar(f, { ...CONFIG, desde: "19:30", hasta: "23:15" });
    const fuera = MENSAJES_RESERVA.fueraDeHorario("19:30", "23:15");
    await reservar(f, { hora: "19:30" });
    await reservar(f, { hora: "23:15", telefono: tel(1) });
    await expectRejectedUnchanged(f, () => reservar(f, { hora: "19:29", fecha: "2026-11-20" }), "INVALID_INPUT", fuera);
    await expectRejectedUnchanged(f, () => reservar(f, { hora: "23:16", fecha: "2026-11-20" }), "INVALID_INPUT", fuera);
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-20" })).toEqual({
      fecha: "2026-11-20",
      abierta: true,
      desde: "19:30",
      hasta: "23:15",
      libre: 40,
    });
  });

  it("sin configuración rige 20:00–22:00 con cupo 40: reservar funciona sin ajustes", async () => {
    const f = await setup();
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).toEqual({
      fecha: "2026-11-19",
      abierta: true,
      desde: "20:00",
      hasta: "22:00",
      libre: 40,
    });
    await reservar(f, { hora: "21:00", personas: 40 });
    await expectRejectedUnchangedConflict(f, () => reservar(f, { telefono: tel(1), personas: 1 }));
  });

  it("un documento viejo con franjas por día se lee con la ventana y el cupo por defecto, ignorando las franjas", async () => {
    const f = await setup();
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", {
        ...DEFAULT_CONFIGURACION,
        reservas: { franjas: [{ dia: 4, hora: "13:00", cupo: 5 }], toleranciaMin: 30, ventanaDias: 10, limitePorTelefono: 1 },
      }),
    );
    expect(await f.as("encargado").query(panel.configuracion, {})).toEqual({
      desde: "20:00",
      hasta: "22:00",
      cupo: 40,
      toleranciaMin: 30,
      ventanaDias: 10,
      limitePorTelefono: 1,
    });
    expect(await libre(f, "2026-11-19")).toBe(40);
    await reservar(f, { hora: "21:00" });
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-20" }), "CONFLICT", MENSAJES_RESERVA.limite(1));
  });

  it("todos los días de la semana reciben reservas (no hay días cerrados)", async () => {
    const f = await listo();
    for (let d = 19; d < 26; d++) await reservar(f, { fecha: `2026-11-${d}`, personas: 1, telefono: tel(d), hora: "20:30" });
    expect(await todas(f)).toHaveLength(7);
  });
});

describe("S2: disponibilidad", () => {
  it("devuelve la ventana y los lugares libres de la noche, y descuenta lo reservado", async () => {
    const f = await listo();
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).toEqual({
      fecha: "2026-11-19",
      abierta: true,
      desde: "20:00",
      hasta: "22:00",
      libre: 40,
    });
    await reservar(f, { personas: 15, hora: "20:10" });
    await reservar(f, { personas: 5, hora: "21:59", telefono: tel(1) });
    expect(await libre(f, "2026-11-19")).toBe(20);
    expect(await libre(f, "2026-11-20")).toBe(40);
  });

  it("noche llena: abierta con 0 libres; ya terminada o fuera de la ventana de días: cerrada", async () => {
    const f = await listo();
    await reservar(f, { personas: 40 });
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).toMatchObject({ abierta: true, libre: 0 });
    vi.setSystemTime(ar("2026-11-19T21:00"));
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).toMatchObject({ abierta: true, libre: 0 });
    vi.setSystemTime(ar("2026-11-19T22:00"));
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).toMatchObject({ abierta: false, libre: 0 });
    for (const fecha of ["2026-11-18", "2026-12-20"]) {
      expect(await f.t.query(reservas.disponibilidad, { fecha })).toEqual({ fecha, abierta: false, desde: "20:00", hasta: "22:00", libre: 0 });
    }
  });

  it("una fecha mal escrita es INVALID_INPUT", async () => {
    const f = await listo();
    await expectError(f.t.query(reservas.disponibilidad, { fecha: "2026-13-01" }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
  });
});

describe("S3 R1 R2: cupo por noche", () => {
  it("el cupo es uno por noche: suma reservas de cualquier minuto y la que lo supera no entra", async () => {
    const f = await listo();
    await reservar(f, { hora: "20:00", personas: 15, telefono: tel(1) });
    await reservar(f, { hora: "21:37", personas: 20, telefono: tel(2) });
    await reservar(f, { hora: "22:00", personas: 5, telefono: tel(3) });
    expect(await libre(f, "2026-11-19")).toBe(0);
    await expectRejectedUnchangedConflict(f, () => reservar(f, { hora: "20:01", personas: 1, telefono: tel(4) }));
    expect(await todas(f)).toHaveLength(3);
  });

  it("sin cupo no guarda nada y ofrece las noches más cercanas con lugar (hasta 3, con lugares libres)", async () => {
    const f = await listo();
    await reservar(f, { personas: 40, telefono: tel(1) });
    await reservar(f, { fecha: "2026-11-20", personas: 38, hora: "21:00", telefono: tel(2) });
    const antes = await f.snapshot();
    const error = await errorDe(reservar(f, { personas: 5, hora: "21:00", telefono: tel(3) }));
    expect(error.data).toEqual({
      code: "CONFLICT",
      message: MENSAJES_RESERVA.sinCupo,
      alternativas: [
        // el 20/11 tiene 2 libres: no alcanza para 5
        { fecha: "2026-11-21", libre: 40 },
        { fecha: "2026-11-22", libre: 40 },
        { fecha: "2026-11-23", libre: 40 },
      ],
    });
    expect(await f.snapshot()).toEqual(antes);
  });

  it("las alternativas son otras noches: nunca la misma, y también anteriores si todavía se puede reservar", async () => {
    const f = await listo();
    await reservar(f, { fecha: "2026-11-20", personas: 40, telefono: tel(1) });
    const error = await errorDe(reservar(f, { fecha: "2026-11-20", personas: 2, telefono: tel(2) }));
    expect(error.data.alternativas).toEqual([
      { fecha: "2026-11-19", libre: 40 },
      { fecha: "2026-11-21", libre: 40 },
      { fecha: "2026-11-22", libre: 40 },
    ]);
  });

  it("una noche que ya terminó no se ofrece; sin ninguna noche con lugar la lista va vacía", async () => {
    const f = await setup();
    await configurar(f, { ...CONFIG, ventanaDias: 1, cupo: 10 });
    await reservar(f, { personas: 10, telefono: tel(1) });
    await reservar(f, { fecha: "2026-11-20", personas: 10, telefono: tel(2) });
    expect((await errorDe(reservar(f, { personas: 1, telefono: tel(3) }))).data.alternativas).toEqual([]);
    vi.setSystemTime(ar("2026-11-19T22:30"));
    await f.as("encargado").mutation(panel.guardarConfiguracion, { ...CONFIG, ventanaDias: 1, cupo: 10 });
    expect((await errorDe(reservar(f, { fecha: "2026-11-20", telefono: tel(4), personas: 1 }))).data.alternativas).toEqual([]);
  });

  it("una reserva que supera el cupo de la noche entera nunca entra", async () => {
    const f = await listo();
    await f.as("dueno").mutation(panel.guardarConfiguracion, { ...CONFIG, cupo: 10 });
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 11 }));
    await reservar(f, { personas: 10 });
  });

  it("Cancelar libera cupo: el lugar vuelve a estar disponible", async () => {
    const f = await listo();
    const { token } = await reservar(f, { personas: 40 });
    expect(await libre(f, "2026-11-19")).toBe(0);
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 1, hora: "21:00", telefono: tel(9) }));
    expect(await f.t.mutation(reservas.cancelar, { token })).toBeNull();
    expect(await libre(f, "2026-11-19")).toBe(40);
    await reservar(f, { personas: 40, hora: "21:00", telefono: tel(9) });
    expect(await libre(f, "2026-11-19")).toBe(0);
  });

  it("cada noche tiene su propio cupo", async () => {
    const f = await listo();
    await reservar(f, { personas: 40 });
    await reservar(f, { fecha: "2026-11-20", personas: 40 });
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

  it("otro teléfono no tiene el límite; cancelar o pasar la hora libera el lugar del límite", async () => {
    const f = await listo();
    const a = await reservar(f);
    await reservar(f, { fecha: "2026-11-20" });
    await reservar(f, { telefono: "11 4444-0001" });
    await f.t.mutation(reservas.cancelar, { token: a.token });
    await reservar(f, { fecha: "2026-11-21" });
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-22" }), "CONFLICT", MENSAJES_RESERVA.limite(2));
    // pasada la hora del 20/11 deja de ser activa: queda 1 activa y entra otra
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
    const { token } = await reservar(f, { hora: "21:37", observaciones: "ventana" });
    await reservar(f, { fecha: "2026-11-20", nombre: "Otra Persona", telefono: "11 4444-0001" });
    const vista = await f.t.query(reservas.porToken, { token });
    expect(vista).toEqual({
      fecha: "2026-11-19",
      hora: "21:37",
      inicioEn: ar("2026-11-19T21:37"),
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

  it("cancela con el token hasta la hora elegida", async () => {
    const f = await listo();
    const { token } = await reservar(f, { hora: "21:37" });
    vi.setSystemTime(ar("2026-11-19T21:36"));
    await f.t.mutation(reservas.cancelar, { token });
    const [r] = await todas(f);
    expect(r).toMatchObject({ estado: "cancelada", canceladaEn: ar("2026-11-19T21:36") });
    expect(await f.t.query(reservas.porToken, { token })).toMatchObject({ estado: "cancelada", cancelable: false });
  });

  it("a la hora elegida (o después) ya no se puede cancelar", async () => {
    const f = await listo();
    const { token } = await reservar(f, { hora: "21:37" });
    vi.setSystemTime(ar("2026-11-19T21:37"));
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
