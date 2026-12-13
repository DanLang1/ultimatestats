import { jsonResponse, requestUrl } from '@/test/fetch';
import { createSavedBasicGame, testTeam } from '@/test/fixtures/domain';

import { serializeGame, serializeGames, serializeTeam } from '../sharing/serialize';
import {
  fetchPayload,
  SharePayloadNotFoundError,
  ShareUploadError,
  uploadPayload,
} from '../sharing/share';
import {
  getShareUploadErrorMessage,
  getShareUploadErrorReport,
  runPendingShareAction,
  SHARE_INVALID_DATA_ERROR_MESSAGE,
  SHARE_NETWORK_ERROR_MESSAGE,
  SHARE_RATE_LIMITED_ERROR_MESSAGE,
  SHARE_TOO_LARGE_ERROR_MESSAGE,
} from '../sharing/shareActionUtils';
import {
  fetchShowcaseList,
  fetchShowcasePayload,
  incrementShowcaseImportCount,
} from '../sharing/showcase';
import type { LinePreset } from '../storage/types';

const API_URL = process.env.EXPO_PUBLIC_USTAT_API_URL;

function respond(data: unknown, status = 200) {
  return jest.spyOn(global, 'fetch').mockResolvedValueOnce(jsonResponse(data, status));
}

function requestedUrl(fetchMock: jest.SpyInstance): string {
  return requestUrl(fetchMock.mock.calls[0][0]);
}

describe('sharing transport', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uploads the snapshot and returns the link the API assigned', async () => {
    const payload = serializeGame(createSavedBasicGame());
    const link = { id: 'abc123', url: 'https://u-stat.app/s/game/abc123' };
    const fetchMock = respond(link, 201);
    await expect(uploadPayload(payload)).resolves.toEqual(link);
    expect(requestedUrl(fetchMock)).toBe(`${API_URL}/shares`);
    const request = fetchMock.mock.calls[0][1]!;
    expect(request.method).toBe('POST');
    expect(request.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(request.body as string)).toEqual(payload);
  });

  it('classifies an upload the server rejects as too large', async () => {
    respond({ error: 'too_large' }, 413);
    const upload = uploadPayload(serializeGame(createSavedBasicGame()));
    await expect(upload).rejects.toBeInstanceOf(ShareUploadError);
    await expect(upload).rejects.toMatchObject({
      reason: 'too-large',
      status: 413,
      code: 'too_large',
    });
  });

  it('reports the API error code for any other refused upload', async () => {
    respond({ error: 'storage_full' }, 503);
    const upload = uploadPayload(serializeTeam(testTeam, []));
    await expect(upload).rejects.toThrow('Failed to upload shared payload: storage_full');
    await expect(upload).rejects.toMatchObject({
      reason: 'server',
      status: 503,
      code: 'storage_full',
    });
  });

  it('falls back to the HTTP status when a refusal carries no API error body', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('<html>Bad Gateway</html>', { status: 502 }));
    await expect(uploadPayload(serializeGame(createSavedBasicGame()))).rejects.toMatchObject({
      reason: 'server',
      status: 502,
      code: 'HTTP 502',
    });
  });

  it('classifies an upload that never reaches the server as a network failure', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(uploadPayload(serializeGame(createSavedBasicGame()))).rejects.toMatchObject({
      reason: 'network',
      status: 0,
      code: 'network_error',
    });
  });

  it('reports a missing API URL as a setup error, not as being offline', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    const configuredUrl = process.env.EXPO_PUBLIC_USTAT_API_URL;
    delete process.env.EXPO_PUBLIC_USTAT_API_URL;
    try {
      const error = await uploadPayload(serializeGame(createSavedBasicGame())).catch((e) => e);
      expect(error).not.toBeInstanceOf(ShareUploadError);
      expect(error.message).toBe('EXPO_PUBLIC_USTAT_API_URL is not set');
      expect(getShareUploadErrorReport(error).shouldReport).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      process.env.EXPO_PUBLIC_USTAT_API_URL = configuredUrl;
    }
  });

  it('refuses to upload a payload the recipient could not import', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    const games = Array.from({ length: 11 }, (_, i) => ({
      ...createSavedBasicGame(),
      id: `g-${i}`,
    }));
    await expect(uploadPayload(serializeGames(games))).rejects.toMatchObject({
      reason: 'exceeds-limit',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('downloads only the requested record and validates its envelope', async () => {
    const payload = serializeTeam(testTeam, []);
    const fetchMock = respond({ ...payload, appVersion: 123 });
    await expect(fetchPayload('abc123')).resolves.toMatchObject({
      type: 'team',
      appVersion: '',
      data: testTeam,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestedUrl(fetchMock)).toBe(`${API_URL}/shares/abc123`);
  });

  it('rejects corrupt downloaded data instead of returning it to the importer', async () => {
    respond({ ...serializeTeam(testTeam, []), data: null });
    await expect(fetchPayload('abc123')).rejects.toThrow('Invalid team: missing data');
  });

  it('distinguishes a share ID with no stored record', async () => {
    respond({ error: 'not_found' }, 404);
    await expect(fetchPayload('abc123')).rejects.toBeInstanceOf(SharePayloadNotFoundError);
  });

  it('treats a 404 that did not come from the API as a failure, not a missing link', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('404 page not found', { status: 404 }));
    await expect(fetchPayload('abc123')).rejects.toMatchObject({ status: 404, code: 'HTTP 404' });
  });

  it('reports a failed shared record request', async () => {
    respond({ error: 'internal' }, 500);
    await expect(fetchPayload('abc123')).rejects.toMatchObject({ status: 500, code: 'internal' });
  });

  it.each([
    [413, SHARE_TOO_LARGE_ERROR_MESSAGE, true],
    [0, SHARE_NETWORK_ERROR_MESSAGE, false],
    [429, SHARE_RATE_LIMITED_ERROR_MESSAGE, true],
    [500, 'fallback', true],
  ] as const)(
    'maps a %i upload failure to user copy and reporting',
    async (status, message, shouldReport) => {
      if (status === 0) {
        jest.spyOn(global, 'fetch').mockRejectedValueOnce(new TypeError('Network request failed'));
      } else {
        respond({ error: 'failed' }, status);
      }
      const error = await uploadPayload(serializeGame(createSavedBasicGame())).catch((e) => e);
      expect(getShareUploadErrorMessage(error, 'fallback')).toBe(message);
      expect(getShareUploadErrorReport(error).shouldReport).toBe(shouldReport);
    },
  );

  it('explains a payload that fails the import rules before upload', async () => {
    const base = createSavedBasicGame();
    const game = { ...base, events: Array.from({ length: 501 }, () => base.events[0]) };
    const tooLarge = await uploadPayload(serializeGame(game)).catch((e) => e);
    expect(getShareUploadErrorMessage(tooLarge, 'fallback')).toBe(SHARE_TOO_LARGE_ERROR_MESSAGE);
    expect(getShareUploadErrorReport(tooLarge).shouldReport).toBe(false);
    const corrupt = await uploadPayload(serializeTeam({ ...testTeam, name: '' }, [])).catch(
      (e) => e,
    );
    expect(getShareUploadErrorMessage(corrupt, 'fallback')).toBe(SHARE_INVALID_DATA_ERROR_MESSAGE);
    expect(getShareUploadErrorReport(corrupt).shouldReport).toBe(true);
  });

  it('rejects an absent pending action', () => {
    expect(() => runPendingShareAction(null, { includeNotes: false })).toThrow(
      'Missing pending share action',
    );
  });
});

describe('showcase transport', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('requests the showcase list from the API', async () => {
    const fetchMock = respond([]);
    await expect(fetchShowcaseList()).resolves.toEqual([]);
    expect(requestedUrl(fetchMock)).toBe(`${API_URL}/showcase`);
  });

  it('downloads the requested showcase game', async () => {
    const payload = serializeGame(createSavedBasicGame());
    const fetchMock = respond(payload);
    await expect(fetchShowcasePayload('showcase-1')).resolves.toEqual(payload);
    expect(requestedUrl(fetchMock)).toBe(`${API_URL}/showcase/showcase-1`);
  });

  it.each([serializeTeam(testTeam, []), serializeGames([createSavedBasicGame()])])(
    'rejects a %s payload in the single-game showcase',
    async (payload) => {
      respond(payload);
      await expect(fetchShowcasePayload('showcase-1')).rejects.toThrow(
        'Expected a single game payload in showcase',
      );
    },
  );

  it.each([
    ['list', () => fetchShowcaseList()],
    ['download', () => fetchShowcasePayload('showcase-1')],
  ] as const)('propagates a showcase %s failure', async (_operation, fetchData) => {
    respond({ error: 'internal' }, 500);
    await expect(fetchData()).rejects.toMatchObject({ status: 500, code: 'internal' });
  });

  it('records an import of the requested showcase game', async () => {
    let requestStarted!: () => void;
    const requested = new Promise<void>((resolve) => {
      requestStarted = resolve;
    });
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementationOnce(async () => {
      requestStarted();
      return new Response(null, { status: 204 });
    });
    incrementShowcaseImportCount('showcase-1');
    await requested;
    expect(requestedUrl(fetchMock)).toBe(`${API_URL}/showcase/showcase-1/imports`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  });
});

describe('team share presets', () => {
  it('includes only the shared team presets and omits the field when none match', () => {
    const selected: LinePreset = {
      id: 'line-1',
      teamId: testTeam.id,
      name: 'Offense',
      playerIds: ['player-alex'],
    };
    const other: LinePreset = { ...selected, id: 'line-2', teamId: 'other-team' };
    expect(serializeTeam(testTeam, [other, selected])).toMatchObject({ presets: [selected] });
    expect(serializeTeam(testTeam, [other])).not.toHaveProperty('presets');
  });
});
