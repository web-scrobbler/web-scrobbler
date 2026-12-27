import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import webextensionPolyfill from '#/mocks/webextension-polyfill';
webextensionPolyfill.reset();
import md5 from 'blueimp-md5';
import type ClonedSong from '@/core/object/cloned-song';
import { ServiceCallResult } from '@/core/object/service-call-result';
import LastFmScrobbler from '@/core/scrobbler/lastfm/lastfm-scrobbler';

vi.mock('@/util/communication', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/util/communication')>()),
	setupBackgroundListeners: vi.fn(),
}));

const song = {
	getArtist: () => 'Artist',
	getTrack: () => 'Track',
	getAlbum: () => null,
} as unknown as ClonedSong;

const fetchMock = vi.fn();

async function getRequestParams(scrobbler: LastFmScrobbler) {
	await scrobbler.getSongInfo(song).catch(() => null);
	expect(fetchMock).toHaveBeenCalledOnce();
	return new URL(fetchMock.mock.calls[0][0] as string).searchParams;
}

describe('Last.fm batch scrobble', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('should report ignored tracks individually for the sent batch', async () => {
		// 10/11 share a timestamp inside the batch, 55 repeats 5 outside it
		const timestamps = Array.from({ length: 60 }, (_, i) => 1000 + i);
		timestamps[11] = timestamps[10];
		timestamps[55] = timestamps[5];
		const songs = timestamps.map(
			(startTimestamp) =>
				({
					...song,
					metadata: { startTimestamp },
					getAlbumArtist: () => null,
				}) as unknown as ClonedSong,
		);
		const ignored = [0, 11, 49];
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue({
				ok: true,
				json: () =>
					Promise.resolve({
						scrobbles: {
							'@attr': { accepted: 47, ignored: 3 },
							scrobble: timestamps.slice(0, 50).map((ts, i) => ({
								timestamp: String(ts),
								ignoredMessage: {
									code: ignored.includes(i) ? '1' : '0',
								},
							})),
						},
					}),
			}),
		);
		const scrobbler = new LastFmScrobbler();
		vi.spyOn(scrobbler, 'getSession').mockResolvedValue({
			sessionID: 'session-key',
		});

		const results = await scrobbler.scrobble(songs);

		expect(results).toStrictEqual(
			Array.from({ length: 50 }, (_, i) =>
				ignored.includes(i)
					? ServiceCallResult.RESULT_IGNORE
					: ServiceCallResult.RESULT_OK,
			),
		);
	});
});

describe('Last.fm track info request', () => {
	beforeEach(() => {
		fetchMock.mockReset();
		fetchMock.mockResolvedValue({
			ok: true,
			json: () => Promise.resolve({ error: 6 }),
		});
		vi.stubGlobal('fetch', fetchMock);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('should be signed with the user session when signed in', async () => {
		const scrobbler = new LastFmScrobbler();
		vi.spyOn(scrobbler, 'getSession').mockResolvedValue({
			sessionID: 'session-key',
			sessionName: 'user',
		});

		const params = await getRequestParams(scrobbler);
		expect(params.get('sk')).toBe('session-key');
		expect(params.get('username')).toBe('user');

		const signedText = [...params.entries()]
			.filter(([key]) => !['format', 'api_sig'].includes(key))
			.sort(([a], [b]) => (a < b ? -1 : 1))
			.map(([key, value]) => key + value)
			.join('');
		expect(params.get('api_sig')).toBe(
			md5(signedText + scrobbler.getApiSecret()),
		);
	});

	it('should be anonymous when signed out', async () => {
		const scrobbler = new LastFmScrobbler();
		vi.spyOn(scrobbler, 'getSession').mockRejectedValue(new Error());

		const params = await getRequestParams(scrobbler);
		expect(params.has('sk')).toBe(false);
		expect(params.has('api_sig')).toBe(false);
	});
});
