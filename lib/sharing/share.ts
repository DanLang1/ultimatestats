import { NETWORK_FAILURE_STATUS, requestUstatApiJson, UstatApiError } from '@/lib/api/ustatApi';

import type { SharedPayload } from './types';
import { validatePayload } from './validate';

const PAYLOAD_TOO_LARGE_STATUS = 413;
const RATE_LIMITED_STATUS = 429;
const SHARE_NOT_FOUND_CODE = 'not_found';

/** The share ID has no stored payload: the link was deleted, expired, or mistyped. */
export class SharePayloadNotFoundError extends Error {
  constructor(id: string) {
    super(`Shared payload not found: ${id}`);
    this.name = 'SharePayloadNotFoundError';
  }
}

export type ShareUploadFailureReason = 'network' | 'too-large' | 'rate-limited' | 'server';

/** Storage refused or never received the upload; `reason` drives the user-facing message. */
export class ShareUploadError extends Error {
  readonly reason: ShareUploadFailureReason;
  readonly status: number;
  readonly code: string;
  /** Serialized JSON length in characters, for diagnosing size-related failures. */
  readonly payloadLength: number;

  constructor(
    message: string,
    details: {
      reason: ShareUploadFailureReason;
      status: number;
      code: string;
      payloadLength: number;
    },
  ) {
    super(`Failed to upload shared payload: ${message}`);
    this.name = 'ShareUploadError';
    this.reason = details.reason;
    this.status = details.status;
    this.code = details.code;
    this.payloadLength = details.payloadLength;
  }
}

interface UploadResult {
  url: string;
  id: string;
}

/**
 * Uploads a payload after checking it against the import rules, so a share that the recipient
 * could never import fails here with an `InvalidSharePayloadError` instead.
 */
export async function uploadPayload(payload: SharedPayload): Promise<UploadResult> {
  const body = JSON.stringify(validatePayload(payload));
  try {
    return await requestUstatApiJson<UploadResult>('/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch (error) {
    if (!(error instanceof UstatApiError)) throw error;
    throw new ShareUploadError(error.code, {
      reason: getUploadFailureReason(error.status),
      status: error.status,
      code: error.code,
      payloadLength: body.length,
    });
  }
}

function getUploadFailureReason(status: number): ShareUploadFailureReason {
  if (status === NETWORK_FAILURE_STATUS) return 'network';
  if (status === PAYLOAD_TOO_LARGE_STATUS) return 'too-large';
  if (status === RATE_LIMITED_STATUS) return 'rate-limited';
  return 'server';
}

/** Downloads a shared payload; the API counts the view as part of the same request. */
export async function fetchPayload(id: string): Promise<SharedPayload> {
  let payload: unknown;
  try {
    payload = await requestUstatApiJson<unknown>(`/shares/${encodeURIComponent(id)}`);
  } catch (error) {
    // Only the API's own answer means the link is gone; any other 404 (a missing route or a
    // gateway page) is an outage that must be reported, not shown as an expired link.
    const isMissingShare = error instanceof UstatApiError && error.code === SHARE_NOT_FOUND_CODE;
    if (isMissingShare) throw new SharePayloadNotFoundError(id);
    throw error;
  }
  return validatePayload(payload);
}
