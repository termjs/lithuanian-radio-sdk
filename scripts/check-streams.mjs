import { LITHUANIAN_RADIO_STATIONS, probeStream } from "../dist/index.js";

const jobs = LITHUANIAN_RADIO_STATIONS.flatMap((station) => station.streams.map((stream) => ({ station, stream })));
const results = [];
const queue = [...jobs];

async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    results.push({ ...job, result: await probeStream(job.stream.url, { timeoutMs: 10000 }) });
  }
}
await Promise.all(Array.from({ length: 12 }, worker));

results.sort((a, b) => a.station.id.localeCompare(b.station.id));
let failed = 0;
for (const { station, stream, result } of results) {
  const mismatch = result.ok && result.detected !== stream.format;
  if (!result.ok) failed++;
  const mark = result.ok ? (mismatch ? "WARN" : " OK ") : "FAIL";
  const info = result.ok ? `${result.detected}${mismatch ? ` (declared ${stream.format})` : ""}` : result.error;
  console.log(`${mark}  ${station.id.padEnd(22)} ${info?.padEnd(18)} ${stream.url}`);
}

const deadStations = LITHUANIAN_RADIO_STATIONS.filter((s) => results.filter((r) => r.station === s).every((r) => !r.result.ok));
console.log(`\n${jobs.length - failed}/${jobs.length} streams OK, ${LITHUANIAN_RADIO_STATIONS.length - deadStations.length}/${LITHUANIAN_RADIO_STATIONS.length} stations playable`);
if (deadStations.length) {
  console.log(`Dead stations: ${deadStations.map((s) => s.id).join(", ")}`);
  process.exitCode = 1;
}
