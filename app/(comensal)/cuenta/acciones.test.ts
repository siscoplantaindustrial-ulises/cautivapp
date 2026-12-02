import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const deleteUser = vi.fn();
const fetchMutation = vi.fn();

class FakeClerkError extends Error {
  clerkError = true;
  constructor(public status: number) {
    super(`clerk ${status}`);
  }
}

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => auth(),
  clerkClient: async () => ({ users: { deleteUser } }),
}));
vi.mock("@clerk/nextjs/errors", () => ({
  isClerkAPIResponseError: (e: unknown) => e instanceof FakeClerkError,
}));
vi.mock("convex/nextjs", () => ({ fetchMutation: (...a: unknown[]) => fetchMutation(...a) }));
vi.mock("@/convex/_generated/api", () => ({
  api: { customers: { requestDeletion: "customers:requestDeletion" } },
}));

import { ConvexError } from "convex/values";
import { pedirBaja } from "./acciones";

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ userId: "user_clerk_1", getToken: async () => "tok" });
});

describe("pedirBaja", () => {
  it("esPersonal false: borra la cuenta de Clerk una vez, con el userId de auth()", async () => {
    fetchMutation.mockResolvedValue({ esPersonal: false });
    expect(await pedirBaja()).toEqual({ ok: true, cuentaBorrada: true });
    expect(deleteUser).toHaveBeenCalledTimes(1);
    expect(deleteUser).toHaveBeenCalledWith("user_clerk_1");
    expect(fetchMutation).toHaveBeenCalledWith("customers:requestDeletion", {}, { token: "tok" });
  });

  it("esPersonal true: no toca Clerk", async () => {
    fetchMutation.mockResolvedValue({ esPersonal: true });
    expect(await pedirBaja()).toEqual({ ok: true, cuentaBorrada: false });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["NOT_FOUND", new ConvexError({ code: "NOT_FOUND" })],
    ["UNAUTHENTICATED", new ConvexError({ code: "UNAUTHENTICATED" })],
    ["un error de red", new Error("network")],
  ])("error de Convex (%s): falla y no toca Clerk", async (_n, error) => {
    fetchMutation.mockRejectedValue(error);
    expect(await pedirBaja()).toEqual({ ok: false });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("Clerk 404 al borrar: ya estaba borrada, es éxito", async () => {
    fetchMutation.mockResolvedValue({ esPersonal: false });
    deleteUser.mockRejectedValue(new FakeClerkError(404));
    expect(await pedirBaja()).toEqual({ ok: true, cuentaBorrada: true });
  });

  it("otro error de Clerk: falla (se puede reintentar)", async () => {
    fetchMutation.mockResolvedValue({ esPersonal: false });
    deleteUser.mockRejectedValue(new FakeClerkError(500));
    expect(await pedirBaja()).toEqual({ ok: false });
  });

  it("sin sesión o sin token: falla sin llamar a Convex ni a Clerk", async () => {
    auth.mockResolvedValue({ userId: null, getToken: async () => null });
    expect(await pedirBaja()).toEqual({ ok: false });
    auth.mockResolvedValue({ userId: "u", getToken: async () => null });
    expect(await pedirBaja()).toEqual({ ok: false });
    expect(fetchMutation).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
