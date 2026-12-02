import { resolve } from "node:path";
import { formatDateFolder } from "../util/date.js";

export interface ParsedDrivePath {
  raw: string;
  canonical: string;
  mount: string;
  apiSegments: string[];
  driveLetter?: string;
}

export function parseDrivePath(value: string): ParsedDrivePath {
  const raw = value.trim();
  let driveLetter: string | undefined;
  let rest: string;

  const windows = /^([A-Za-z]):[\\/](.*)$/.exec(raw);
  const wsl = windows ? null : /^\/mnt\/([A-Za-z])\/(.*)$/.exec(raw);

  if (windows) {
    driveLetter = windows[1].toUpperCase();
    rest = windows[2];
  } else if (wsl) {
    driveLetter = wsl[1].toUpperCase();
    rest = wsl[2];
  } else {
    rest = raw.replace(/^\/+/, "");
  }

  const segments = rest.split(/[\\/]+/).filter(Boolean);
  const canonical = driveLetter
    ? `${driveLetter}:/${segments.join("/")}`
    : `${raw.startsWith("/") ? "/" : ""}${segments.join("/")}`;
  const mount = driveLetter
    ? `/mnt/${driveLetter.toLowerCase()}/${segments.join("/")}`
    : raw.startsWith("/")
      ? canonical
      : resolve(process.cwd(), canonical);
  const apiSegments = segments[0]?.toLowerCase() === "meine ablage" ? segments.slice(1) : segments;

  return { raw, canonical, mount, apiSegments, driveLetter };
}

// Re-export from util/date for backwards compatibility
export { formatDateFolder };

export function joinDrivePath(value: string, segment: string): string {
  const canonical = parseDrivePath(value).canonical;
  return `${canonical.replace(/\/+$/, "")}/${segment}`;
}
