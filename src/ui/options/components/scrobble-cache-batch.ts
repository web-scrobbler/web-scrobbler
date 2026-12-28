import scrobbleCache from '@/core/storage/scrobble-cache';
import type { CacheScrobble } from '@/core/storage/wrapper';
import { getScrobbleStatus, ScrobbleStatus } from '@/core/storage/wrapper';
import { sendContentMessage } from '@/util/communication';
import { debugLog } from '@/core/util/debug';
import { SCROBBLE_BATCH_LIMIT } from '@/core/scrobbler/constants';

export async function scrobbleMultipleFromCache(scrobbles: CacheScrobble[]) {
	const scrobblesLimited = scrobbles.slice(0, SCROBBLE_BATCH_LIMIT);
	let confirmed = 0;
	await scrobbleCache.deleteScrobbles(
		scrobblesLimited.map((scrobble) => scrobble.id),
	);
	try {
		const results = await sendContentMessage({
			type: 'scrobble',
			payload: {
				songs: scrobblesLimited.map((scrobble) => scrobble.song),
				currentlyPlaying: false,
			},
		});
		if (results.length > 0) {
			confirmed = scrobblesLimited.filter(
				(_, index) =>
					getScrobbleStatus(results, index) ===
					ScrobbleStatus.SUCCESSFUL,
			).length;
		}
	} catch (err) {
		debugLog(err, 'error');
		// The background re-caches what it processes; it failed, so restore.
		// Sequential, as each push rewrites the whole cache.
		for (const scrobble of scrobblesLimited) {
			await scrobbleCache.pushScrobble(scrobble);
		}
	}
	return {
		selected: scrobbles.length,
		attempted: scrobblesLimited.length,
		confirmed,
	};
}
