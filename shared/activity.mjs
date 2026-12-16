export const INACTIVITY_MS = 90_000;
const time = (value) =>
  typeof value === "string" && Number.isFinite(Date.parse(value))
    ? Date.parse(value)
    : null;
export function serverClock(clientNow, serverNow, receivedAt) {
  const server = time(serverNow);
  return server === null
    ? clientNow
    : receivedAt > 0
      ? server + clientNow - receivedAt
      : server;
}
/** @param {import("./rpc").PulseRun} run
 * @param {number} now
 * @param {boolean} [connected] */
export function activity(run, now, connected = true) {
  const active = !run.endedAt && ["running", "starting"].includes(run.status),
    state = !connected
      ? "disconnected"
      : run.watching && run.endedAt
        ? "idle"
        : active
          ? "active"
          : "finished";
  const start = time(run.startedAt),
    end = time(run.endedAt) ?? (active ? now : time(run.updatedAt));
  const runElapsed =
    start !== null && end !== null ? Math.max(0, end - start) : null;
  const progress =
      run.lastProgressAt === null ? start : time(run.lastProgressAt),
    known =
      run.lastProgressAt !== undefined && progress !== null && now >= progress;
  const seconds =
    active && connected && known ? Math.floor((now - progress) / 1000) : null;
  const activeFiles = active
    ? run.files
        .filter((f) => f.status === "running")
        .map((f) => {
          const start = time(f.observedStartedAt);
          return {
            id: f.id,
            file: f.file,
            elapsed: start !== null && now >= start ? now - start : null,
          };
        })
    : [];
  return {
    state,
    runElapsed,
    seconds,
    quiet: seconds !== null && seconds * 1000 >= INACTIVITY_MS,
    activeFiles,
    firstProgress: run.lastProgressAt === null,
    timingUnknown: !known,
  };
}
