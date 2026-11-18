/** Beep corto sintetizado con Web Audio (sin archivo de audio). */
export function crearContextoAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

export function beep(ctx: AudioContext): void {
  void ctx.resume();
  const osc = ctx.createOscillator();
  const ganancia = ctx.createGain();
  const t = ctx.currentTime;
  osc.type = "sine";
  osc.frequency.value = 880;
  ganancia.gain.setValueAtTime(0.0001, t);
  ganancia.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
  ganancia.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  osc.connect(ganancia).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.45);
}
