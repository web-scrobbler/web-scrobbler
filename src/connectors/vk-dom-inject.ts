/**
 * This script runs in non-isolated environment (vk.ru itself)
 * for accessing `window.ap` which sends player events.
 *
 * Script is run as an IIFE to ensure variables are scoped, as in the event
 * of extension reload/update a new script will have to override the current one.
 *
 * Script starts by calling window.cleanup to cleanup any potential previous script.
 *
 * @returns a cleanup function that cleans up event listeners and similar for a future overriding script.
 */

// cleanup previous script
if ('cleanup' in window && typeof window.cleanup === 'function') {
	(window as unknown as { cleanup: () => void }).cleanup();
}

(window as unknown as { cleanup: () => void }).cleanup = (() => {
	const INFO_ID = 0;
	const INFO_OWNER_ID = 1;
	const INFO_TRACK = 3;
	const INFO_ARTIST = 4;
	const INFO_DURATION = 5;
	const INFO_TRACK_ARTS = 14;
	const INFO_ADDITIONAL = 16;

	const listeners: Record<string, () => void> = {};

	setupEventListeners();

	interface Window {
		ap: {
			_currentAudio?: string[];
			_currentPlaylist?: {
				_ref: {
					// Get album title
					getTitle: () => string;
					// Get type of album: "playlist" or "album"
					getType: () => string;
				};
			};
			_impl?: { _currentAudioEl?: { currentTime: number } };
			getCurrentProgressTime?: () => number;
			isPlaying: () => boolean;
			subscribers: {
				et: string;
				cb: () => void;
			}[];
		};
	}

	function sendUpdateEvent(type: string) {
		const ctx = (window as unknown as Window).ap;
		const audioObject = ctx._currentAudio;

		if (!audioObject) {
			return;
		}

		const currentTime =
			ctx._impl?._currentAudioEl?.currentTime ??
			(typeof ctx.getCurrentProgressTime === 'function'
				? ctx.getCurrentProgressTime() / 1000
				: undefined);

		/*
		 * VK player sets current time equal to song duration on startup.
		 * This makes the extension to think the song is seeking to its
		 * beginning, and repeat the song. Ignore this stage to avoid
		 * this behavior.
		 */
		if (currentTime === Number(audioObject.at(INFO_DURATION))) {
			return;
		}
		const trackArt = extractTrackArt(audioObject[INFO_TRACK_ARTS]);

		let track = audioObject[INFO_TRACK];
		const additionalInfo = audioObject[INFO_ADDITIONAL];
		if (additionalInfo) {
			track = `${track} (${additionalInfo})`;
		}

		const album = (() => {
			const type = ctx._currentPlaylist?._ref.getType();

			// Only trust official album titles (user playlists might have arbitrary names)
			return type === 'album'
				? ctx._currentPlaylist?._ref.getTitle()
				: null;
		})();

		window.postMessage(
			{
				sender: 'web-scrobbler',
				type,
				trackInfo: {
					currentTime,
					trackArt,
					track,
					album,
					duration: audioObject[INFO_DURATION],
					uniqueID: `${audioObject[INFO_OWNER_ID]}_${audioObject[INFO_ID]}`,
					artist: audioObject[INFO_ARTIST],
				},
			},
			'*',
		);
	}

	function setupEventListeners() {
		for (const e of ['start', 'progress', 'pause', 'stop']) {
			listeners[e] = sendUpdateEvent.bind(null, e);
			(window as unknown as Window).ap.subscribers.push({
				et: e,
				cb: listeners[e],
			});
		}
		if ((window as unknown as Window).ap.isPlaying()) {
			sendUpdateEvent('start');
		}
	}

	/**
	 * Extract largest track art from list of track art URLs.
	 * @param trackArts - String contains list of track art URLs
	 * @returns Track art URL
	 */
	function extractTrackArt(trackArts: string) {
		const trackArtArr = trackArts.split(',');
		return trackArtArr.pop();
	}

	return () => {
		// remove the subscribers added by this extension from the array.
		// we dont have a confirmed reference to it so we have to check all of them.
		(window as unknown as Window).ap.subscribers = (
			window as unknown as Window
		).ap.subscribers.filter(
			(e) =>
				!(e.et && typeof e.et === 'string' && e.cb === listeners[e.et]),
		);
	};
})();
