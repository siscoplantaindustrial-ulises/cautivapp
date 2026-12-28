"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import { OPINIONES_MSG, OPINION_MAX } from "@/convex/_lib/opiniones";

export function FormularioOpinion({ t, erroresApi }: { t: BarCopy["opiniones"]; erroresApi: MensajesApi }) {
  const enviarOpinion = useMutation(api.opiniones.enviar);
  const { error, hecho, pendiente, correr } = useAccion(erroresApi);
  const [texto, setTexto] = useState("");
  const [vacia, setVacia] = useState(false);
  const [enviada, setEnviada] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (pendiente) return;
    if (texto.trim() === "") {
      setVacia(true);
      return;
    }
    if (await correr(() => enviarOpinion({ texto }), t.gracias)) {
      setTexto("");
      setEnviada(true);
    }
  }

  if (enviada) {
    return (
      <div className={`${tarjeta} flex flex-col items-start gap-4`}>
        <Avisos error={null} hecho={hecho} />
        <button type="button" className={botonSecundario} onClick={() => setEnviada(false)}>
          {t.otra}
        </button>
      </div>
    );
  }

  return (
    <form className={`${tarjeta} flex flex-col gap-4`} onSubmit={enviar}>
      <label className={etiqueta}>
        {t.campo}
        <textarea
          className={`${campo} min-h-40 py-2`}
          maxLength={OPINION_MAX}
          autoComplete="off"
          aria-describedby="opinion-anonimo"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setVacia(false);
          }}
        />
      </label>
      <p id="opinion-anonimo">{t.anonimo}</p>
      <Avisos error={vacia ? OPINIONES_MSG.vacia : error} hecho={null} />
      <button type="submit" className={`${botonPrincipal} sm:self-start`} disabled={pendiente}>
        {pendiente ? t.enviando : t.enviar}
      </button>
    </form>
  );
}
