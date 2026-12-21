// A copy of Remote Links' tunnels.js (a mod can't import another's files): the ssh tunnels
// its tunnel.sh opened ("ssh -f -N ... -L <here>:localhost:<port> <target>"), read from the
// running processes, with the machine each one goes to.
import { exec, hc, setShared } from "herdr";

export async function listTunnels() {
  const [ps, ms] = await Promise.all([
    // This user's processes only: another account's look-alike is not a forward of ours.
    exec("/bin/sh", ["-c", 'pgrep -u "$(id -u)" -lf "ssh -f -N"']),
    hc(["machine", "ls", "--json"]),
  ]);
  const machines = JSON.parse(ms.stdout || "{}").machines ?? [];
  return ps.stdout.split("\n").map((line) => {
    const m = /^(\d+) .* -L (\d+):localhost:(\d+) (\S+)$/.exec(line.trim());
    if (!m) return null;
    const [, pid, here, port, target] = m;
    return { pid, here: Number(here), port: Number(port), target, machine: machines.find((x) => x.target === target)?.name ?? target };
  }).filter(Boolean);
}

// Every mod sees the list in shared("remote-links.tunnels"): the bottom bar shows it.
export async function shareTunnels() {
  const list = await listTunnels();
  setShared("remote-links.tunnels", list);
  return list;
}
