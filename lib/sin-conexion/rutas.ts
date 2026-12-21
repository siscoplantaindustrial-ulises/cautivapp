/** modo-offline: the waiter's two screens are one page. Going from one to the other never needs the network. */

const MESA = /^\/mozo\/mesa\/([^/]+)\/?$/;

export type VistaMozo = { tipo: "mesas" } | { tipo: "mesa"; mesaId: string };

export function vistaDe(pathname: string): VistaMozo | null {
  if (/^\/mozo\/?$/.test(pathname)) return { tipo: "mesas" };
  const m = MESA.exec(pathname);
  if (m === null) return null;
  try {
    return { tipo: "mesa", mesaId: decodeURIComponent(m[1]) };
  } catch {
    return { tipo: "mesas" };
  }
}

/** For `<Link onNavigate>`: between the waiter's screens it changes the address only (Next keeps `usePathname` in sync). */
export function navegarSinRed(href: string, evento: { preventDefault: () => void }): void {
  if (vistaDe(href.split(/[?#]/)[0]) === null || vistaDe(window.location.pathname) === null) return;
  evento.preventDefault();
  if (href !== `${window.location.pathname}${window.location.search}`) window.history.pushState(null, "", href);
  window.scrollTo(0, 0);
}
