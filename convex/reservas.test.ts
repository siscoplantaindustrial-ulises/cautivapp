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
const entra = async (f: Fixture, personas: number, fecha = "2026-11-19") => (await f.t.query(reservas.disponibilidad, { fecha, personas })).entra as boolean;
/** Occupies `mesas` tables of a night with 2-person staff bookings (one table each), at distinct minutes. */
async function ocupar(f: Fixture, mesas: number, fecha = "2026-11-19") {
  for (let i = 0; i < mesas; i++) {
    await f.as("encargado").mutation(panel.crear, { ...RESERVA, fecha, hora: `20:${String(i).padStart(2, "0")}`, personas: 2, nombre: `Cupo ${i}`, telefono: tel(i) });
  }
}
const tel = (n: number) => `11 4444-${String(1000 + n)}`;
const errorDe = async (p: Promise<unknown>) =>
  (await p.then(
    () => undefined,
    (e: unknown) => e,
  )) as { data: { code: string; message: string; alternativas?: { fecha: string }[] } };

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

  it.each([1, 30])("personas %s es válido", async (personas) => {
    const f = await listo();
    await reservar(f, { personas });
    expect((await todas(f))[0].personas).toBe(personas);
  });

  it("40 personas son válidas por formato pero necesitan 20 mesas: con 15 no entran", async () => {
    const f = await listo();
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 40 }));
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
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-20", personas: 2 })).toEqual({
      fecha: "2026-11-20",
      abierta: true,
      desde: "19:30",
      hasta: "23:15",
      entra: true,
    });
  });

  it("sin configuración rige 20:00–22:00 con 15 mesas de 2 personas: reservar funciona sin ajustes", async () => {
    const f = await setup();
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas: 30 })).toEqual({
      fecha: "2026-11-19",
      abierta: true,
      desde: "20:00",
      hasta: "22:00",
      entra: true,
    });
    await reservar(f, { hora: "21:00", personas: 30 });
    await expectRejectedUnchangedConflict(f, () => reservar(f, { telefono: tel(1), personas: 1 }));
  });

  it("un documento viejo con franjas o con cupo en personas se lee con 15 mesas de 2 por defecto, ignorando lo viejo", async () => {
    const f = await setup();
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", {
        ...DEFAULT_CONFIGURACION,
        reservas: { franjas: [{ dia: 4, hora: "13:00", cupo: 5 }], cupo: 3, toleranciaMin: 30, ventanaDias: 10, limitePorTelefono: 1 },
      }),
    );
    expect(await f.as("encargado").query(panel.configuracion, {})).toEqual({
      desde: "20:00",
      hasta: "22:00",
      mesas: 15,
      personasPorMesa: 2,
      toleranciaMin: 30,
      ventanaDias: 10,
      limitePorTelefono: 1,
    });
    expect(await entra(f, 30)).toBe(true); // el cupo viejo de 3 personas se ignora
    expect(await entra(f, 31)).toBe(false);
    await reservar(f, { hora: "21:00" });
    await expectRejectedUnchanged(f, () => reservar(f, { fecha: "2026-11-20" }), "CONFLICT", MENSAJES_RESERVA.limite(1));
  });

  it("todos los días de la semana reciben reservas (no hay días cerrados)", async () => {
    const f = await listo();
    for (let d = 19; d < 26; d++) await reservar(f, { fecha: `2026-11-${d}`, personas: 1, telefono: tel(d), hora: "20:30" });
    expect(await todas(f)).toHaveLength(7);
  });
});

describe("S2 S13: disponibilidad (solo si el grupo entra, nunca cuántas mesas quedan)", () => {
  it("devuelve la ventana y si el grupo entra esa noche; no expone ningún conteo", async () => {
    const f = await listo();
    const r = await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas: 2 });
    expect(r).toEqual({ fecha: "2026-11-19", abierta: true, desde: "20:00", hasta: "22:00", entra: true });
    await ocupar(f, 14);
    const lleno = await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas: 3 });
    expect(lleno).toEqual({ fecha: "2026-11-19", abierta: true, desde: "20:00", hasta: "22:00", entra: false });
    expect(JSON.stringify(lleno)).not.toMatch(/libre|mesas|cupo|ocupad/i);
    expect(await entra(f, 20, "2026-11-20")).toBe(true); // 10 mesas de 15
  });

  it("entra según las mesas que necesita el grupo: 14 de 15 ocupadas → 1 o 2 sí, 3 no", async () => {
    const f = await listo();
    await ocupar(f, 14);
    expect(await entra(f, 1)).toBe(true);
    expect(await entra(f, 2)).toBe(true);
    expect(await entra(f, 3)).toBe(false);
    expect(await entra(f, 40)).toBe(false);
  });

  it("noche llena: abierta pero no entra; terminada o fuera de la ventana de días: cerrada", async () => {
    const f = await listo();
    await ocupar(f, 15);
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas: 1 })).toMatchObject({ abierta: true, entra: false });
    vi.setSystemTime(ar("2026-11-19T22:00"));
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas: 1 })).toMatchObject({ abierta: false, entra: false });
    for (const fecha of ["2026-11-18", "2026-12-20"]) {
      expect(await f.t.query(reservas.disponibilidad, { fecha, personas: 1 })).toEqual({ fecha, abierta: false, desde: "20:00", hasta: "22:00", entra: false });
    }
  });

  it("una fecha mal escrita o personas inválidas son INVALID_INPUT", async () => {
    const f = await listo();
    await expectError(f.t.query(reservas.disponibilidad, { fecha: "2026-13-01", personas: 2 }), "INVALID_INPUT", MENSAJES_RESERVA.fecha);
    for (const personas of [0, 41, 2.5]) {
      await expectError(f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas }), "INVALID_INPUT", MENSAJES_RESERVA.personas);
    }
  });
});

describe("S13 S3 R1 R2: cupo en mesas por noche", () => {
  it("mesas por cantidad de personas con el valor por defecto: 1–2 → 1, 3–4 → 2, 5–6 → 3", async () => {
    for (const [personas, mesas] of [[1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [6, 3]]) {
      const g = await listo();
      await ocupar(g, 15 - mesas); // quedan justo las que necesita
      expect(await entra(g, personas), `${personas} entra con ${mesas} libres`).toBe(true);
      await reservar(g, { personas, telefono: tel(99) });
      expect((await todas(g)).find((r) => r.nombre === "Ana Pérez")?.mesas).toBe(mesas);
      expect(await entra(g, 1)).toBe(false); // ocuparon justo lo libre
      if (mesas > 1) {
        const h = await listo();
        await ocupar(h, 15 - mesas + 1); // falta una
        expect(await entra(h, personas), `${personas} no entra con ${mesas - 1} libres`).toBe(false);
      }
    }
  });

  it("con personas por mesa 4: 1–4 → 1 mesa, 5–8 → 2, 9 → 3", async () => {
    for (const [personas, mesas] of [[1, 1], [4, 1], [5, 2], [8, 2], [9, 3]]) {
      const f = await setup();
      await configurar(f, { ...CONFIG, mesas: 3, personasPorMesa: 4 });
      await reservar(f, { personas });
      expect((await todas(f))[0].mesas).toBe(mesas);
      const libres = 3 - mesas;
      expect(await entra(f, 1)).toBe(libres > 0);
      if (libres > 0) {
        expect(await entra(f, 4 * libres)).toBe(true);
        expect(await entra(f, 4 * libres + 1)).toBe(false);
      }
    }
  });

  it("Con 15 mesas, si ya se reservaron 14, entra una reserva de 1 o 2 personas pero no una de 3", async () => {
    const f = await listo();
    await ocupar(f, 14);
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 3, telefono: tel(50) }));
    await reservar(f, { personas: 1, telefono: tel(51) });
    expect(await todas(f)).toHaveLength(15);
    const g = await listo();
    await ocupar(g, 14);
    await reservar(g, { personas: 2, telefono: tel(52) });
    expect(await todas(g)).toHaveLength(15);
  });

  it("el cupo es uno por noche: suma las mesas de reservas de cualquier minuto y la que lo supera no entra", async () => {
    const f = await listo();
    await reservar(f, { hora: "20:00", personas: 10, telefono: tel(1) }); // 5
    await reservar(f, { hora: "21:37", personas: 12, telefono: tel(2) }); // 6
    await reservar(f, { hora: "22:00", personas: 7, telefono: tel(3) }); // 4 → 15
    expect(await entra(f, 1)).toBe(false);
    await expectRejectedUnchangedConflict(f, () => reservar(f, { hora: "20:01", personas: 1, telefono: tel(4) }));
    expect(await todas(f)).toHaveLength(3);
  });

  it("sin lugar no guarda nada y ofrece las noches más cercanas donde ESE grupo entra (hasta 3, sin conteos)", async () => {
    const f = await listo();
    await ocupar(f, 15);
    await ocupar(f, 14, "2026-11-20"); // 1 libre: entran 1–2 personas, no 3
    const antes = await f.snapshot();
    const error = await errorDe(reservar(f, { personas: 3, hora: "21:00", telefono: tel(60) }));
    expect(error.data).toEqual({
      code: "CONFLICT",
      message: MENSAJES_RESERVA.sinCupo,
      alternativas: [{ fecha: "2026-11-21" }, { fecha: "2026-11-22" }, { fecha: "2026-11-23" }],
    });
    expect(await f.snapshot()).toEqual(antes);
    // un grupo de 2 sí entra el 20/11: esa noche es alternativa para él
    const dos = await errorDe(reservar(f, { personas: 2, hora: "21:00", telefono: tel(61) }));
    expect(dos.data.alternativas).toEqual([{ fecha: "2026-11-20" }, { fecha: "2026-11-21" }, { fecha: "2026-11-22" }]);
  });

  it("las alternativas son otras noches: nunca la misma, y también anteriores si todavía se puede reservar", async () => {
    const f = await listo();
    await ocupar(f, 15, "2026-11-20");
    const error = await errorDe(reservar(f, { fecha: "2026-11-20", personas: 2, telefono: tel(62) }));
    expect(error.data.alternativas).toEqual([{ fecha: "2026-11-19" }, { fecha: "2026-11-21" }, { fecha: "2026-11-22" }]);
  });

  it("una noche que ya terminó no se ofrece; sin ninguna noche con lugar la lista va vacía", async () => {
    const f = await setup();
    await configurar(f, { ...CONFIG, ventanaDias: 1, mesas: 5 });
    await ocupar(f, 5);
    await ocupar(f, 5, "2026-11-20");
    expect((await errorDe(reservar(f, { personas: 1, telefono: tel(63) }))).data.alternativas).toEqual([]);
    vi.setSystemTime(ar("2026-11-19T22:30"));
    await f.as("encargado").mutation(panel.guardarConfiguracion, { ...CONFIG, ventanaDias: 1, mesas: 5 });
    expect((await errorDe(reservar(f, { fecha: "2026-11-20", telefono: tel(64), personas: 1 }))).data.alternativas).toEqual([]);
  });

  it("una reserva que necesita más mesas que el total nunca entra", async () => {
    const f = await listo();
    await f.as("dueno").mutation(panel.guardarConfiguracion, { ...CONFIG, mesas: 5 });
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 11 })); // 6 mesas
    await reservar(f, { personas: 10 }); // 5 mesas
  });

  it("Cancelar libera mesas: el lugar vuelve a estar disponible", async () => {
    const f = await listo();
    const { token } = await reservar(f, { personas: 30 }); // 15 mesas
    expect(await entra(f, 1)).toBe(false);
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 1, hora: "21:00", telefono: tel(9) }));
    expect(await f.t.mutation(reservas.cancelar, { token })).toBeNull();
    expect(await entra(f, 30)).toBe(true);
    await reservar(f, { personas: 30, hora: "21:00", telefono: tel(9) });
    expect(await entra(f, 1)).toBe(false);
  });

  it("una reserva finalizada (el grupo ya llegó) sigue ocupando sus mesas: la noche llena no admite otra y no se guarda nada", async () => {
    const f = await listo();
    await ocupar(f, 15);
    const [primera] = await todas(f);
    await f.as("encargado").mutation(panel.marcarLlegada, { reservationId: primera._id });
    expect((await todas(f)).filter((r) => r.estado === "finalizada")).toHaveLength(1);
    expect(await entra(f, 1)).toBe(false);
    await expectRejectedUnchangedConflict(f, () => reservar(f, { personas: 1, hora: "21:00", telefono: tel(70) }));
    await expectRejectedUnchangedConflict(f, () => f.as("encargado").mutation(panel.crear, { ...RESERVA, personas: 1, hora: "21:00", telefono: tel(71) }));
    expect(await todas(f)).toHaveLength(15);
  });

  it("cada noche tiene su propio cupo", async () => {
    const f = await listo();
    await reservar(f, { personas: 30 });
    await reservar(f, { fecha: "2026-11-20", personas: 30 });
    expect(await todas(f)).toHaveLength(2);
  });

  it("las mesas se guardan al reservar: cambiar personas por mesa después no cambia lo ya reservado", async () => {
    const f = await listo();
    await reservar(f, { personas: 4 }); // 2 mesas con 2 por mesa
    expect((await todas(f))[0].mesas).toBe(2);
    await f.as("encargado").mutation(panel.guardarConfiguracion, { ...CONFIG, mesas: 3, personasPorMesa: 4 });
    expect((await todas(f))[0].mesas).toBe(2); // sigue ocupando 2 mesas
    expect((await f.as("encargado").query(panel.agenda, { fecha: "2026-11-19" })).mesasOcupadas).toBe(2);
    expect(await entra(f, 4)).toBe(true); // 1 mesa libre
    expect(await entra(f, 5)).toBe(false); // 2 mesas con 4 por mesa
  });

  it("una reserva vieja sin mesas guardadas ocupa ceil(personas / personas por mesa) actuales", async () => {
    const f = await listo();
    await f.t.run((ctx) =>
      ctx.db.insert("reservations", { fecha: "2026-11-19", hora: "20:00", inicioMs: ar("2026-11-19T20:00"), personas: 5, nombre: "Vieja Uno", telefono: "+541144440009", estado: "confirmada", token: "a".repeat(32), origen: "publico" }),
    );
    expect(await entra(f, 24)).toBe(true); // 3 + 12 = 15
    expect(await entra(f, 25)).toBe(false);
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
