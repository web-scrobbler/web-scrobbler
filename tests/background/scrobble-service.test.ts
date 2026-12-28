import webextensionPolyfill from '#/mocks/webextension-polyfill';
webextensionPolyfill.reset();
import scrobbleService from '@/core/object/scrobble-service';
import type { ScrobblerLabel } from '@/core/object/scrobble-service';
import { ServiceCallResult } from '@/core/object/service-call-result';
import type { BaseSong } from '@/core/object/song';
import scrobbleCache from '@/core/storage/scrobble-cache';
import { ScrobbleStatus } from '@/core/storage/wrapper';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/util/communication', async (importOriginal) => ({
	...(await importOriginal()),
	setupBackgroundListeners: vi.fn(),
}));

vi.mock('@/core/storage/scrobble-cache', () => ({
	default: { pushScrobble: vi.fn().mockResolvedValue(1) },
}));

const { RESULT_OK, ERROR_OTHER, ERROR_AUTH } = ServiceCallResult;

const songs = ['one', 'two', 'three'].map(
	(track, startTimestamp) =>
		({
			metadata: { startTimestamp },
			getTrack: () => track,
			getArtist: () => 'artist',
			getAlbum: () => null,
			getAlbumArtist: () => null,
			getCloneableData: () => track,
		}) as unknown as BaseSong,
);

function bind(label: ScrobblerLabel) {
	const scrobbler = scrobbleService.getScrobblerByLabel(label)!;
	scrobbleService.bindScrobbler(scrobbler);
	return scrobbler;
}

function expectAllCached(status: ScrobbleStatus) {
	expect(vi.mocked(scrobbleCache.pushScrobble).mock.calls).toEqual(
		['one', 'two', 'three'].map((song) => [{ song, status }]),
	);
}

describe('ScrobbleService.scrobble failures', () => {
	beforeEach(() => {
		vi.mocked(scrobbleCache.pushScrobble).mockClear();
	});

	afterEach(() => {
		for (const scrobbler of scrobbleService.getRegisteredScrobblers()) {
			scrobbleService.unbindScrobbler(scrobbler);
		}
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('caches every song as error when the request fails', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
		vi.spyOn(bind('Last.fm'), 'getSession').mockResolvedValue({
			sessionID: 'id',
		});

		expect(await scrobbleService.scrobble(songs, false)).toEqual([
			[ERROR_OTHER, ERROR_OTHER, ERROR_OTHER],
		]);
		expectAllCached(ScrobbleStatus.ERROR);
	});

	it('keeps other results when one scrobbler fails unexpectedly', async () => {
		vi.spyOn(bind('Last.fm'), 'scrobble').mockRejectedValue(
			new TypeError('boom'),
		);
		vi.spyOn(bind('Libre.fm'), 'scrobble').mockResolvedValue([
			RESULT_OK,
			RESULT_OK,
			RESULT_OK,
		]);

		expect(await scrobbleService.scrobble(songs, false)).toEqual([
			[ERROR_OTHER, ERROR_OTHER, ERROR_OTHER],
			[RESULT_OK, RESULT_OK, RESULT_OK],
		]);
		expectAllCached(ScrobbleStatus.ERROR);
	});

	it.each([
		{ isReady: false, unbinds: 1 },
		{ isReady: true, unbinds: 0 },
	])(
		'handles auth errors (grant pending: $isReady)',
		async ({ isReady, unbinds }) => {
			const scrobbler = bind('Last.fm');
			vi.spyOn(scrobbler, 'getSession').mockRejectedValue(
				new Error(ERROR_AUTH),
			);
			vi.spyOn(scrobbler, 'isReadyForGrantAccess').mockResolvedValue(
				isReady,
			);
			const unbind = vi.spyOn(scrobbleService, 'unbindScrobbler');

			expect(await scrobbleService.scrobble(songs, false)).toEqual([
				[ERROR_AUTH, ERROR_AUTH, ERROR_AUTH],
			]);
			expect(unbind).toHaveBeenCalledTimes(unbinds);
			expectAllCached(ScrobbleStatus.ERROR);
		},
	);

	it('caches every song as error when no scrobbler is bound', async () => {
		expect(await scrobbleService.scrobble(songs, false)).toEqual([
			[ERROR_OTHER, ERROR_OTHER, ERROR_OTHER],
		]);
		expectAllCached(ScrobbleStatus.ERROR);
	});
});
