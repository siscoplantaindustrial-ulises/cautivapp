import { useEffect, useState } from "react";

/** The client's current minute (`Math.floor(Date.now() / 60000)`), advanced every 60 s: a query argument that re-runs a time-dependent subscription. */
export function useMinuto(): number {
  const [minuto, setMinuto] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    const id = setInterval(() => setMinuto(Math.floor(Date.now() / 60000)), 60000);
    return () => clearInterval(id);
  }, []);
  return minuto;
}
