// DPS website API helper. Keeps the staff-key header and adds a per-attempt
// timeout plus limited retries for safe, idempotent GET requests, which is what
// makes the CRM feel smooth when the DPS service is waking up on Render.
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_GET_ATTEMPTS = 3;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status) {
  return status === 502 || status === 503 || status === 504;
}

export async function dpsFetch(url, options = {}) {
  const { signal: _ignoredSignal, timeoutMs, ...rest } = options;
  const method = String(rest.method || "GET").toUpperCase();
  const canRetry = method === "GET" || method === "HEAD";
  const attempts = canRetry ? MAX_GET_ATTEMPTS : 1;
  const perAttemptTimeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : DEFAULT_TIMEOUT_MS;
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), perAttemptTimeout);

    try {
      const response = await fetch(url, { ...rest, signal: controller.signal });

      if (canRetry && isRetryableStatus(response.status) && attempt < attempts) {
        await delay(400 * attempt);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error;

      if (canRetry && attempt < attempts) {
        await delay(400 * attempt);
        continue;
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError;
}
