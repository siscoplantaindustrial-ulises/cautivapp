import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

/** Producto tal como lo lista el servidor para el panel (con disponibilidad y foto). */
export type Producto = FunctionReturnType<typeof api.products.listar>[number];
