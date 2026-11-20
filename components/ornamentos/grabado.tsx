/**
 * Pampa landscape engravings (rediseno-ui S10): hand-built SVG line art in `currentColor`,
 * meant for the bottom edge of heroes, cards and panels at low opacity. Decorative only.
 *
 * - `llanura`: rolling plain, ombú tree, windmill, wire fence and grass strokes.
 * - `rancho`: adobe rancho with a thatched roof, a tree and a short fence.
 *
 * The drawing fills the width of its container and keeps its aspect ratio, anchored to the
 * bottom: `<Grabado variante="llanura" className="absolute inset-x-0 bottom-0" />`.
 */

export type VarianteGrabado = "llanura" | "rancho";

const W = 800;
const H = 200;

const r = (n: number) => Math.round(n * 10) / 10;

/** Ground line: gentle swell, `base` is its mean height, `fase` shifts it. */
const suelo = (x: number, base: number, fase = 0) =>
  base + 6 * Math.sin((x + fase) / 95) + 3.5 * Math.sin((x + fase) / 33);

function linea(base: number, fase = 0): string {
  const pts: string[] = [];
  for (let x = 0; x <= W; x += 10) pts.push(`${pts.length ? "L" : "M"}${x} ${r(suelo(x, base, fase))}`);
  return pts.join("");
}

/** Short hatching strokes under a ground line: the engraver's shading. */
function sombreado(base: number, fase: number, paso: number, largo: number): string {
  let d = "";
  for (let x = 3; x < W; x += paso) {
    const y = suelo(x, base, fase) + 3;
    const l = largo * (0.55 + 0.45 * Math.abs(Math.sin(x * 1.7)));
    d += `M${x} ${r(y)}l${r(-l * 0.18)} ${r(l)}`;
  }
  return d;
}

/** Fan of grass blades rooted at (x, y). */
function pasto(x: number, y: number, alto: number): string {
  const hojas: Array<[number, number]> = [
    [-5, 0.7],
    [-2.5, 1],
    [0.5, 0.85],
    [3, 1],
    [5.5, 0.6],
  ];
  return hojas.map(([dx, k]) => `M${r(x)} ${r(y)}q${r(dx * 0.3)} ${r(-alto * k * 0.6)} ${r(dx)} ${r(-alto * k)}`).join("");
}

function pastos(base: number, fase: number, xs: number[], alto: number): string {
  return xs.map((x) => pasto(x, suelo(x, base, fase) + 2, alto)).join("");
}

/** Scalloped crown of a big umbrella tree around (cx, cy). */
function copa(cx: number, cy: number, rx: number, ry: number, bultos = 13): string {
  let d = "";
  for (let i = 0; i <= bultos; i++) {
    const a = Math.PI + (Math.PI * i) / bultos;
    const x = cx + rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    const a2 = Math.PI + (Math.PI * (i - 0.5)) / bultos;
    const ex = cx + rx * 1.08 * Math.cos(a2);
    const ey = cy + ry * 1.25 * Math.sin(a2);
    d += i === 0 ? `M${r(x)} ${r(y)}` : `Q${r(ex)} ${r(ey)} ${r(x)} ${r(y)}`;
  }
  // slightly drooping underside back to the start
  d += `Q${r(cx)} ${r(cy + ry * 0.55)} ${r(cx - rx)} ${r(cy)}`;
  return d;
}

/** Curved leafy strokes inside a crown (engraving texture). */
function follaje(cx: number, cy: number, rx: number, ry: number): string {
  let d = "";
  for (let row = 0; row < 4; row++) {
    const y = cy - ry * 0.55 + row * ry * 0.42;
    const ancho = rx * (0.95 - Math.abs(row - 1.2) * 0.14);
    for (let x = cx - ancho; x < cx + ancho; x += 9 + row * 1.5) {
      d += `M${r(x)} ${r(y)}q4 -4 8 0`;
    }
  }
  return d;
}

function Ombu({ x, y, escala = 1 }: { x: number; y: number; escala?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${escala})`}>
      {/* trunk with flared roots */}
      <path d="M-13 -34c3 14 2 26-4 34M13 -34c-3 14-2 26 5 34M-17 0c8-3 26-3 35 0M-6 -34c1 12 0 22-3 32M6 -34c-1 12 0 22 3 32M0 -34v34" />
      <path d={copa(0, -64, 66, 34)} />
      <path d={follaje(0, -64, 58, 30)} opacity={0.8} />
      {/* hanging shade strokes under the crown */}
      <path d="M-50 -46l-3 8M-30 -34l-2 9M30 -34l2 9M50 -46l3 8M-14 -31l-1 6M14 -31l1 6" opacity={0.7} />
    </g>
  );
}

function Molino({ x, y }: { x: number; y: number }) {
  const aspas = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI * 2) / 16;
    return `M${r(Math.cos(a) * 5)} ${r(Math.sin(a) * 5)}L${r(Math.cos(a) * 25)} ${r(Math.sin(a) * 25)}`;
  }).join("");
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-13 0L-3 -78M13 0L3 -78M-9 -18h18M-7.5 -34h15M-6 -50h12M-4.5 -64h9M-9 -18l15 -16M9 -18l-15 -16M-7.5 -34l13 -16M7.5 -34l-13 -16M-6 -50l10.5 -14M6 -50l-10.5 -14" />
      <g transform="translate(0 -84)">
        <circle r="26" />
        <circle r="4" />
        <path d={aspas} opacity={0.85} />
        {/* tail vane */}
        <path d="M5 2h40M45 -7v14h14v-14z" />
      </g>
    </g>
  );
}

function Alambrado({ desde, hasta, base, paso = 34 }: { desde: number; hasta: number; base: number; paso?: number }) {
  const postes: number[] = [];
  for (let x = desde; x <= hasta; x += paso) postes.push(x);
  let hilos = "";
  postes.forEach((x, i) => {
    const sig = postes[i + 1];
    if (sig === undefined) return;
    [26, 17, 8].forEach((alto, k) => {
      const y1 = suelo(x, base) - alto;
      const y2 = suelo(sig, base) - alto;
      hilos += `M${x} ${r(y1)}Q${r((x + sig) / 2)} ${r((y1 + y2) / 2 + 3 + k * 0.5)} ${sig} ${r(y2)}`;
    });
  });
  const palos = postes.map((x) => `M${x} ${r(suelo(x, base) + 2)}V${r(suelo(x, base) - 30)}`).join("");
  return (
    <g>
      <path d={palos} strokeWidth={1.6} />
      <path d={hilos} strokeWidth={0.8} />
    </g>
  );
}

function Llanura() {
  return (
    <>
      {/* far horizon and nearer plain, each with hatched shading */}
      <path d={linea(150, 40)} opacity={0.65} />
      <path d={sombreado(150, 40, 11, 7)} opacity={0.4} />
      <path d={linea(172)} />
      <path d={sombreado(172, 0, 8, 12)} opacity={0.55} />
      {/* distant tiny trees on the horizon */}
      <path d="M330 148c-4-6 3-9 6-5 4-4 9 1 5 5M333 148v4M640 150c-3-5 3-8 5-4 3-3 8 1 4 4M643 150v3" opacity={0.6} />
      <Ombu x={170} y={Math.round(suelo(170, 172))} />
      <Molino x={520} y={Math.round(suelo(520, 172)) + 1} />
      <Alambrado desde={610} hasta={780} base={172} />
      <path d={pastos(172, 0, [40, 78, 250, 300, 372, 430, 480, 590, 700, 760], 13)} strokeWidth={0.9} />
    </>
  );
}

function Rancho() {
  const baseY = Math.round(suelo(330, 172));
  return (
    <>
      <path d={linea(150, 90)} opacity={0.6} />
      <path d={sombreado(150, 90, 11, 7)} opacity={0.4} />
      <path d={linea(172)} />
      <path d={sombreado(172, 0, 8, 12)} opacity={0.55} />
      <g transform={`translate(330 ${baseY})`}>
        {/* adobe walls */}
        <path d="M-88 0V-46H88V0M-88 -2h176" />
        {/* wall texture: irregular horizontal hatch */}
        <path d="M-80 -34h24M-48 -26h20M-20 -36h22M16 -28h26M52 -34h24M-74 -16h18M30 -14h20M60 -20h18" opacity={0.55} />
        {/* thatched roof with hatching */}
        <path d="M-102 -44L-62 -88H62L102 -44M-102 -44c-4 3-4 5 0 6M102 -44c4 3 4 5 0 6" />
        <path d="M-90 -50l8 -34M-72 -50l9 -34M-52 -50l7 -34M-32 -50l5 -34M-12 -50l3 -34M8 -50l-1 -34M28 -50l-3 -34M48 -50l-6 -34M68 -50l-8 -34M88 -50l-10 -30" opacity={0.7} />
        {/* door and window */}
        <path d="M-46 0V-32h24V0M-46 -32c0-6 24-6 24 0M-34 0V-30" />
        <path d="M28 -34h22v18H28zM39 -34v18M28 -25h22" />
        {/* chimney and smoke */}
        <path d="M54 -80V-100h10V-72M56 -108c-6-6 6-10 0-16s6-10 0-16" opacity={0.7} />
      </g>
      <Ombu x={560} y={Math.round(suelo(560, 172))} escala={0.85} />
      <Alambrado desde={30} hasta={200} base={172} />
      <path d={pastos(172, 0, [215, 250, 440, 470, 640, 700, 750], 13)} strokeWidth={0.9} />
    </>
  );
}

export function Grabado({ variante = "llanura", className }: { variante?: VarianteGrabado; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
      className={`pointer-events-none block h-auto w-full text-ornament opacity-30 ${className ?? ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.1}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {variante === "rancho" ? <Rancho /> : <Llanura />}
    </svg>
  );
}
