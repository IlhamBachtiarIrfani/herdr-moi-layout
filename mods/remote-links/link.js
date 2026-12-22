// Ctrl/Cmd-click on a localhost link in a terminal on another machine (a dev server's
// "http://localhost:5173"): open it here through an ssh tunnel to that machine. Links in
// this computer's terminals pass to the usual opener.
import { appHome, exec, hc } from "herdr";
import { shareTunnels } from "./tunnels.js";

const LOCAL = /^(https?):\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::(\d+))?(.*)$/i;

export async function handleLink({ link, source }) {
  const m = link.kind === "url" && source.machine ? LOCAL.exec(link.url) : null;
  if (!m) return "pass";
  const [, scheme, portText, rest] = m;
  const port = Number(portText || (scheme.toLowerCase() === "https" ? 443 : 80));
  const machines = JSON.parse((await hc(["machine", "ls", "--json"])).stdout || "{}").machines ?? [];
  const target = machines.find((x) => x.name === source.machine)?.target;
  if (!target) throw new Error(`No ssh address for ${source.machine}`);
  const r = await exec("/bin/sh", [`${appHome()}/mods/remote-links/tunnel.sh`, target, String(port)], { timeout: 20000 });
  const here = r.stdout.trim();
  if (r.code !== 0 || !/^\d+$/.test(here)) throw new Error(`Couldn't open a tunnel to ${source.machine}:${port}`);
  // macOS has open, Linux xdg-open.
  await exec("/bin/sh", ["-c", 'if [ "$(uname -s)" = Darwin ]; then open "$1"; else xdg-open "$1"; fi', "sh", `${scheme}://localhost:${here}${rest}`]);
  await shareTunnels();
  return "handled";
}
