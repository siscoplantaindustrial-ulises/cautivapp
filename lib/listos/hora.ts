/** "hh:mm" on the clock of `zona` (the bar's, never the device's). */
export function formatearHora(ms: number, zona: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const p = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
  return `${String(Number(p("hour")) % 24).padStart(2, "0")}:${p("minute")}`;
}
