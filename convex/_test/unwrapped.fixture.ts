import { httpAction, mutation, query } from "../_generated/server";

/** Deliberately unwrapped functions, to prove the coverage scan catches them. */
export const bareQuery = query({ args: {}, handler: async () => 1 });
export const bareMutation = mutation({ args: {}, handler: async () => 1 });
export const bareHttp = httpAction(async () => new Response("x"));
