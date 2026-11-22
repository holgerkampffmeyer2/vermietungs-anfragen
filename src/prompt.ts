import { createInterface } from "node:readline/promises";

let readline: ReturnType<typeof createInterface> | undefined;

function input(): ReturnType<typeof createInterface> {
  readline ??= createInterface({ input: process.stdin, output: process.stdout });
  return readline;
}

export async function ask(question: string, fallback = ""): Promise<string> {
  const suffix = fallback ? ` [${fallback}]` : "";
  const answer = (await input().question(`${question}${suffix}: `)).trim();
  return answer || fallback;
}

export async function confirm(question: string): Promise<boolean> {
  const answer = (await input().question(`${question} (j/N): `)).trim().toLowerCase();
  return answer === "j" || answer === "ja" || answer === "y" || answer === "yes";
}

export function closePrompt(): void {
  readline?.close();
  readline = undefined;
}
