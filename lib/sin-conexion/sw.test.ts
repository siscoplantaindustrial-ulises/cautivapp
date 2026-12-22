import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clerkCdn } from "./sw";

const ORIGEN = "https://bar.example";
const CLERK = "https://x.clerk.accounts.dev/npm/@clerk/clerk-js@6/dist/clerk.browser.js";
const HTML = '<html><script src="/_next/static/chunks/a.js"></script><link href="/_next/static/css/b.css"></html>';

class Respuesta {
  type = "basic";
  redirected = false;
  readonly headers: { get: () => string };
  constructor(
    readonly cuerpo: string,
    readonly status = 200,
    tipo = "text/html",
  ) {
    this.headers = { get: () => tipo };
  }
  get ok() {
    return this.status < 300;
  }
  clone() {
    return this;
  }
  async text() {
    return this.cuerpo;
  }
}

/** public/sw.js against a fake cache and network. `red(url)` answers, or throws when there is no connection. */
function cargar(red: (url: string) => Promise<Respuesta>) {
  const oyentes: Record<string, (e: unknown) => void> = {};
  const guardados = new Map<string, Respuesta>();
  const clave = (r: string | { url: string }) => (typeof r === "string" ? r : r.url).replace(ORIGEN, "");
  const cache = { match: async (r: string) => guardados.get(clave(r)), put: async (r: string, v: Respuesta) => void guardados.set(clave(r), v) };
  const self = { addEventListener: (t: string, fn: (e: unknown) => void) => (oyentes[t] = fn), location: { origin: ORIGEN } };
  const pedir = (r: string | { url: string }) => red(clave(r));
  new Function("self", "caches", "fetch", "Response", readFileSync(join(process.cwd(), "public/sw.js"), "utf8"))(self, { open: async () => cache }, pedir, {
    redirect: (a: string) => new Respuesta(a, 302),
  });
  return {
    guardados,
    async preparar(archivos: string[] = []) {
      const esperas: Promise<unknown>[] = [];
      oyentes.message({ data: { tipo: "preparar-mozo", archivos }, waitUntil: (p: Promise<unknown>) => esperas.push(p) });
      await Promise.all(esperas);
    },
    /** What the browser gets when it opens `ruta`; undefined when the worker leaves it to the browser. */
    abrir(ruta: string, mode = "navigate"): Promise<Respuesta> | undefined {
      let r: Promise<Respuesta> | undefined;
      const request = { method: "GET", url: `${ORIGEN}${ruta}`, mode };
      oyentes.fetch({ request, respondWith: (p: Promise<Respuesta>) => (r = p), waitUntil: (p: Promise<unknown>) => void p.catch(() => undefined) });
      return r;
    },
  };
}

const bien = async (url: string) => (/^\/mozo/.test(url) ? new Respuesta(HTML) : new Respuesta(`archivo ${url}`, 200, "text/javascript"));

describe("public/sw.js: /mozo sin conexión", () => {
  let hayRed: boolean;
  let red: (url: string) => Promise<Respuesta>;
  beforeEach(() => {
    vi.useFakeTimers();
    hayRed = true;
    red = async (url) => {
      if (!hayRed) throw new TypeError("Failed to fetch");
      return bien(url);
    };
  });
  afterEach(() => void vi.useRealTimers());

  it("stores the page with every file it needs, and opens it on any table without connection", async () => {
    const sw = cargar((u) => red(u));
    await sw.preparar([`${ORIGEN}/_next/static/chunks/lazy.js`, CLERK, "https://otro.example/x.js"]);
    expect([...sw.guardados.keys()].sort()).toEqual(["/_next/static/chunks/a.js", "/_next/static/chunks/lazy.js", "/_next/static/css/b.css", "/mozo", CLERK]);
    hayRed = false;
    expect((await sw.abrir("/mozo/mesa/abc"))?.cuerpo).toBe(HTML);
    expect((await sw.abrir("/mozo"))?.cuerpo).toBe(HTML);
  });

  it("does not keep a page that would not start", async () => {
    red = async (url) => (url.endsWith("b.css") ? new Respuesta("", 404) : bien(url));
    const sw = cargar((u) => red(u));
    await sw.preparar();
    expect(sw.guardados.has("/mozo")).toBe(false);
  });

  it("does not store the sign-in page as if it were the waiter's", async () => {
    red = async () => Object.assign(new Respuesta("<html>ingresar</html>"), { redirected: true });
    const sw = cargar((u) => red(u));
    await sw.preparar();
    expect(sw.guardados.size).toBe(0);
  });

  it("a wifi that answers nothing does not hang the waiter: after 4 s the copy opens", async () => {
    const sw = cargar((u) => red(u));
    await sw.preparar();
    red = () => new Promise(() => undefined);
    const r = sw.abrir("/mozo")!;
    await vi.advanceTimersByTimeAsync(4000);
    expect((await r).cuerpo).toBe(HTML);
  });

  it("with the hosting down the copy opens; with connection the network's page wins", async () => {
    const sw = cargar((u) => red(u));
    await sw.preparar();
    red = async () => new Respuesta("caído", 503);
    expect((await sw.abrir("/mozo"))?.cuerpo).toBe(HTML);
    red = async (url) => (url === "/mozo" ? new Respuesta("nueva") : bien(url));
    expect((await sw.abrir("/mozo"))?.cuerpo).toBe("nueva");
  });

  it("the installed app opens on the waiter's screen only on a waiter's device", async () => {
    const sw = cargar((u) => red(u));
    hayRed = false;
    await expect(sw.abrir("/")).rejects.toThrow("Failed to fetch");
    hayRed = true;
    await sw.preparar();
    hayRed = false;
    expect(await sw.abrir("/")).toMatchObject({ status: 302, cuerpo: "/mozo" });
  });

  it("leaves every other page and the data to the browser", () => {
    const sw = cargar((u) => red(u));
    expect(sw.abrir("/panel")).toBeUndefined();
    expect(sw.abrir("/cocina")).toBeUndefined();
    expect(sw.abrir("/mozo/mesa/abc", "cors")).toBeUndefined();
  });
});

describe("clerkCdn", () => {
  it("recognizes Clerk's script and nothing else", () => {
    expect(clerkCdn(CLERK)).toBe(true);
    expect(clerkCdn("https://clerk.bar.example/v1/client?x=/npm/@clerk/a.js")).toBe(false);
  });
});
