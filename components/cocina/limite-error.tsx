"use client";

import { Component, type ReactNode } from "react";

/**
 * blindaje-qa K10: `useQuery` throws when the queue query fails; without a boundary the whole
 * route falls to the generic error page. This one keeps the failure local, with a retry.
 */
export class LimiteError extends Component<
  { mensaje: string; reintentar: string; children: ReactNode },
  { fallo: boolean }
> {
  state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  render() {
    if (!this.state.fallo) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-4 md:p-6">
        <p className="font-semibold text-danger">{this.props.mensaje}</p>
        <button
          type="button"
          className="min-h-12 rounded-full border border-ornament px-6"
          onClick={() => this.setState({ fallo: false })}
        >
          {this.props.reintentar}
        </button>
      </div>
    );
  }
}
