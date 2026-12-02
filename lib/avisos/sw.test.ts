import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Runs public/sw.js against a fake service-worker global and returns its listeners. */
function loadSw() {
  const listeners: Record<string, (event: unknown) => void> = {};
  const self = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners[type] = fn;
    },
    registration: { showNotification: vi.fn(async () => undefined) },
    clients: {
      matchAll: vi.fn(async () => [] as { url: string; focus: () => Promise<unknown>; navigate: (u: string) => Promise<unknown> }[]),
      openWindow: vi.fn(async () => undefined),
      claim: vi.fn(),
    },
    location: { origin: "https://bar.example" },
    skipWaiting: vi.fn(),
  };
  const source = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
  new Function("self", "caches", "fetch", source)(self, {}, vi.fn());
  return { listeners, self };
}

function event(extra: Record<string, unknown>) {
  const waits: Promise<unknown>[] = [];
  return { waits, ev: { waitUntil: (p: Promise<unknown>) => waits.push(p), ...extra } };
}

describe("public/sw.js push (S2)", () => {
  let sw: ReturnType<typeof loadSw>;
  beforeEach(() => {
    sw = loadSw();
  });

  it("shows the aviso with its title, body and link", async () => {
    const { waits, ev } = event({ data: { json: () => ({ titulo: "Pedido nuevo", cuerpo: "Mesa · 2 ítems", url: "/cocina" }) } });
    sw.listeners.push(ev);
    await Promise.all(waits);
    expect(sw.self.registration.showNotification).toHaveBeenCalledWith("Pedido nuevo", {
      body: "Mesa · 2 ítems",
      icon: "/icon",
      badge: "/icon",
      data: { url: "/cocina" },
    });
  });

  it("a push without readable data still shows a generic aviso", async () => {
    const { waits, ev } = event({ data: { json: () => { throw new Error("not json"); } } });
    sw.listeners.push(ev);
    await Promise.all(waits);
    expect(sw.self.registration.showNotification).toHaveBeenCalledWith("Aviso", expect.objectContaining({ data: { url: "/" } }));
  });

  it("clicking opens the aviso's link, focusing an open window of the app first", async () => {
    const close = vi.fn();
    const open = { url: "https://bar.example/panel", focus: vi.fn(async () => undefined), navigate: vi.fn(async () => undefined) };
    sw.self.clients.matchAll.mockResolvedValueOnce([open]);
    const { waits, ev } = event({ notification: { close, data: { url: "/cocina" } } });
    sw.listeners.notificationclick(ev);
    await Promise.all(waits);
    expect(close).toHaveBeenCalled();
    expect(open.navigate).toHaveBeenCalledWith("/cocina");
    expect(open.focus).toHaveBeenCalled();
    expect(sw.self.clients.openWindow).not.toHaveBeenCalled();
  });

  it("clicking with no open window opens a new one", async () => {
    const { waits, ev } = event({ notification: { close: vi.fn(), data: { url: "/cocina" } } });
    sw.listeners.notificationclick(ev);
    await Promise.all(waits);
    expect(sw.self.clients.openWindow).toHaveBeenCalledWith("/cocina");
  });

  it("keeps the assets-only fetch handler", () => {
    expect(typeof sw.listeners.fetch).toBe("function");
  });
});
