import { ConvexError } from "convex/values";
import { Component, type ReactNode } from "react";

/** The server's Spanish message as is (S13); a generic one for anything else. */
export function mensajeDeError(error: unknown): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "object" && data !== null) {
      const { message } = data as { message?: unknown };
      if (typeof message === "string" && message !== "") return message;
    }
  }
  return "No pudimos completar la operación. Probá de nuevo en un momento.";
}

/** Shows `fallback` when a child query throws (e.g. the account row does not exist yet). */
export class Limite extends Component<{ children: ReactNode; fallback: ReactNode }, { fallo: boolean }> {
  state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  render() {
    return this.state.fallo ? this.props.fallback : this.props.children;
  }
}
