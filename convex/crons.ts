import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

/** take-away R5: flag the open orders not picked up by the end of their bar day. */
crons.interval("take away marcar revision", { minutes: 15 }, internal.takeawayPanel.marcarRevision, {});

/** pagos-mercadopago S8: retries failed events, expiries, re-queries and refunds (bounded batches). */
crons.interval("conciliacion", { minutes: 5 }, internal.conciliacion.conciliar, {});

export default crons;
