/** A pretend printer to try the bridge without hardware: `node simulador.mjs`, then "ip": "127.0.0.1". */
import net from "node:net";

net
  .createServer((socket) => {
    socket.on("data", (d) => {
      // Status queries: answer "all fine".
      if (d[0] === 0x10 && d[1] === 0x04) return socket.write(Buffer.from([0x12]));
      const legible = d
        .toString("latin1")
        .replace(/\x1b@|\x1bt.|\x1ba.|\x1bE.|\x1d!.|\x1bB..|\x1bd.|\x1dV./gs, "");
      console.log(`----- ticket -----\n${legible}`);
    });
  })
  .listen(9100, () => console.log("Impresora simulada en 127.0.0.1:9100 (los acentos se ven raros acá, no en el papel)"));
