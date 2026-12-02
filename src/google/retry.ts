import type { GoogleAuth } from "./auth.js";

/** Retry-Konfiguration */
export interface RetryOptions {
  /** Maximale Anzahl Versuche (inkl. erstem) */
  retries?: number;
  /** Basis-Verzögerung in ms */
  baseDelay?: number;
  /** Maximale Verzögerung in ms */
  maxDelay?: number;
  /** Jitter-Faktor (0-1) für zufällige Streuung */
  jitter?: number;
  /** Callback bei 401: Token refreshen und neuen Auth zurückgeben */
  on401?: (auth: GoogleAuth) => Promise<GoogleAuth>;
  /** Welche Fehler als retryable gelten (Default: Netzwerk, 429, 5xx) */
  isRetryable?: (error: unknown) => boolean;
}

/** Führt eine async Funktion mit Exponential Backoff aus.
 *  Unterstützt zwei Signaturen:
 *  - withRetry(fn, auth, options) — fn erhält auth als Parameter
 *  - withRetry(fn, undefined, options) — fn nimmt keine Parameter
 */
export async function withRetry<T>(
  fn: (auth?: GoogleAuth) => Promise<T>,
  auth: GoogleAuth | undefined,
  options: RetryOptions = {}
): Promise<T> {
  const {
    retries = 3,
    baseDelay = 500,
    maxDelay = 5000,
    jitter = 0.2,
    on401,
    isRetryable = defaultIsRetryable
  } = options;

  let lastError: unknown;
  let currentAuth = auth;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn(currentAuth);
    } catch (error) {
      lastError = error;

      // 401: Token evtl. abgelaufen → einmal refreshen und retry
      if (is401(error) && on401 && auth && attempt === 1) {
        try {
          currentAuth = await on401(currentAuth!);
          continue; // sofortiger Retry mit neuem Token
        } catch {
          // Refresh fehlgeschlagen → normal weiter zum Retry/Throw
        }
      }

      // Letzter Versuch oder nicht retryable → werfen
      if (attempt === retries || !isRetryable(error)) {
        throw error;
      }

      // Exponential Backoff mit Jitter
      const delay = Math.min(
        baseDelay * Math.pow(2, attempt - 1),
        maxDelay
      );
      const jitterAmount = delay * jitter * Math.random();
      await sleep(delay + jitterAmount);
    }
  }

  throw lastError;
}

/** Standard: retry bei Netzwerkfehlern, 429 (Rate Limit), 5xx Server Errors */
function defaultIsRetryable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: number; status?: number; errno?: string; response?: { status?: number } };

  // Google API Error Codes
  if (typeof err.code === "number") {
    return err.code === 429 || err.code >= 500;
  }
  if (typeof err.status === "number") {
    return err.status === 429 || err.status >= 500;
  }
  if (err.response?.status) {
    return err.response.status === 429 || err.response.status >= 500;
  }
  // Node.js Netzwerkfehler
  if (typeof err.errno === "string") {
    return ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(err.errno);
  }
  return false;
}

function is401(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: number; status?: number; response?: { status?: number } };
  return err.code === 401 || err.status === 401 || err.response?.status === 401;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}