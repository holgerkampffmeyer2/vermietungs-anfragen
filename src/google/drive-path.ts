import { resolve } from "node:path";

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

export function formatDateFolder(germanDate: string, format = "dd.MM.yyyy"): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(germanDate.trim());
  if (!match) {
    throw new Error(`Ungültiges Datum für Datumsordner: ${germanDate}`);
  }
  const values: Record<string, string> = { dd: match[1], MM: match[2], yyyy: match[3] };
  return format.replace(/dd|MM|yyyy/g, (token) => values[token]);
}

export function joinDrivePath(value: string, segment: string): string {
  const canonical = parseDrivePath(value).canonical;
  return `${canonical.replace(/\/+$/, "")}/${segment}`;
}
