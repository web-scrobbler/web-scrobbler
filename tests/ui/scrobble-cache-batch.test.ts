import '#/mocks/webextension-polyfill';
import { ServiceCallResult } from '@/core/object/service-call-result';
import type { CacheScrobble } from '@/core/storage/wrapper';
import { ScrobbleStatus } from '@/core/storage/wrapper';
import scrobbleCache from '@/core/storage/scrobble-cache';
import { sendContentMessage } from '@/util/communication';
import { scrobbleMultipleFromCache } from '@/ui/options/components/scrobble-cache-batch';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/core/storage/scrobble-cache', () => ({
	default: {
		deleteScrobbles: vi.fn().mockResolvedValue(undefined),
		pushScrobble: vi.fn().mockResolvedValue(1),
	},
}));

vi.mock('@/util/communication', () => ({
	sendContentMessage: vi.fn(),
}));

const entries = Array.from({ length: 60 }, (_, id) => ({
	id,
	status: ScrobbleStatus.ERROR,
	song: { processed: { track: String(id) } } as CacheScrobble['song'],
}));

describe('Cached scrobble batch', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('reports the attempted subset and counts the real per-song results', async () => {
		const first = Array<ServiceCallResult>(50).fill(
			ServiceCallResult.RESULT_OK,
		);
		const second = first.slice();
		second[0] = ServiceCallResult.RESULT_IGNORE;
		second[1] = ServiceCallResult.ERROR_OTHER;
		vi.mocked(sendContentMessage).mockResolvedValueOnce([first, second]);

		const result = await scrobbleMultipleFromCache(entries);

		expect(scrobbleCache.deleteScrobbles).toHaveBeenCalledWith(
			entries.slice(0, 50).map((entry) => entry.id),
		);
		expect(sendContentMessage).toHaveBeenCalledExactlyOnceWith({
			type: 'scrobble',
			payload: {
				songs: entries.slice(0, 50).map((entry) => entry.song),
				currentlyPlaying: false,
			},
		});
		expect(result).toEqual({ selected: 60, attempted: 50, confirmed: 48 });
	});

	it('does not count a missing result from one service as successful', async () => {
		const ok = ServiceCallResult.RESULT_OK;
		vi.mocked(sendContentMessage).mockResolvedValueOnce([[ok, ok], [ok]]);
		expect(await scrobbleMultipleFromCache(entries.slice(0, 2))).toEqual({
			selected: 2,
			attempted: 2,
			confirmed: 1,
		});
	});

	it('counts all songs when all services acknowledge a small batch', async () => {
		const ok = ServiceCallResult.RESULT_OK;
		vi.mocked(sendContentMessage).mockResolvedValueOnce([
			[ok, ok],
			[ok, ok],
		]);
		expect(await scrobbleMultipleFromCache(entries.slice(0, 2))).toEqual({
			selected: 2,
			attempted: 2,
			confirmed: 2,
		});
	});

	it('reports no confirmed success when no service responds', async () => {
		vi.mocked(sendContentMessage).mockResolvedValueOnce([]);
		expect(await scrobbleMultipleFromCache(entries.slice(0, 2))).toEqual({
			selected: 2,
			attempted: 2,
			confirmed: 0,
		});
	});

	it('restores the cache on a rejected background request', async () => {
		vi.mocked(sendContentMessage).mockRejectedValueOnce(
			new Error('Unavailable'),
		);
		expect(await scrobbleMultipleFromCache(entries.slice(0, 2))).toEqual({
			selected: 2,
			attempted: 2,
			confirmed: 0,
		});
		expect(vi.mocked(scrobbleCache.pushScrobble).mock.calls).toEqual(
			entries.slice(0, 2).map((entry) => [entry]),
		);
	});
});
