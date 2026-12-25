import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import webextensionPolyfill from '#/mocks/webextension-polyfill';
webextensionPolyfill.reset();
import md5 from 'blueimp-md5';
import type ClonedSong from '@/core/object/cloned-song';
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
