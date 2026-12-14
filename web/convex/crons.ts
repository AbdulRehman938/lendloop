import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Safety net: Convex doesn't retry actions, so a crash mid-delivery would otherwise lose the event.
crons.interval("requeue stuck outbox events", { minutes: 15 }, internal.outbox.requeueStuck);

export default crons;
