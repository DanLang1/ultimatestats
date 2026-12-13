/** `UstatApiError.status` for a request that never got a response, such as when offline. */
export const NETWORK_FAILURE_STATUS = 0;
const NETWORK_FAILURE_CODE = 'network_error';

/**
 * A request the U-Stat API refused or never received. `code` is the API's machine-readable error,
 * the HTTP status for a response from infrastructure in front of the API, or `network_error`.
 */
export class UstatApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly path: string;

  constructor(path: string, details: { status: number; code: string; detail?: string }) {
    super(`U-Stat API ${path} failed: ${details.detail ?? details.code}`);
    this.name = 'UstatApiError';
    this.status = details.status;
    this.code = details.code;
    this.path = path;
  }
}

/** Sends a request whose response has no body to read, such as a 204. */
export async function sendUstatApiRequest(path: string, init?: RequestInit): Promise<void> {
  await requestUstatApi(path, init);
}

/** Sends a request and returns its JSON body, typed as the endpoint's documented response. */
export async function requestUstatApiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await requestUstatApi(path, init);
  return response.json();
}

async function requestUstatApi(path: string, init?: RequestInit): Promise<Response> {
  // Resolved outside the try, so a missing URL is reported as a setup error, not as being offline.
  const url = `${getUstatApiUrl()}${path}`;
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new UstatApiError(path, {
      status: NETWORK_FAILURE_STATUS,
      code: NETWORK_FAILURE_CODE,
      detail: String(error),
    });
  }

  if (!response.ok) {
    const code = await readErrorCode(response);
    throw new UstatApiError(path, { status: response.status, code });
  }
  return response;
}

/** Set per EAS environment; `.env.local` switches between the deployed and a local API. */
function getUstatApiUrl(): string {
  const url = process.env.EXPO_PUBLIC_USTAT_API_URL;
  if (!url) throw new Error('EXPO_PUBLIC_USTAT_API_URL is not set');
  return url;
}

/**
 * The code from the API's `{ "error": "<code>" }` body. Responses from infrastructure in front of
 * the API, such as a gateway error page, carry no such body, so those fall back to the HTTP status.
 */
async function readErrorCode(response: Response): Promise<string> {
  try {
    const body: { error: string } = await response.json();
    return body.error;
  } catch {
    return `HTTP ${response.status}`;
  }
}
