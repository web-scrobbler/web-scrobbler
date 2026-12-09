import type { State } from '@/core/types';

export {};

/*
 * La Patate Douce embeds a cross-origin RadioKing player, so track metadata
 * cannot be read from the page. RadioKing exposes it through its public
 * widget API instead.
 *
 * "radio-jockey" is the station slug used by RadioKing; the station itself
 * is named "La Patate Douce Radio".
 */

const API_URL =
	'https://api.radioking.io/widget/radio/radio-jockey/track/current';

const POLL_INTERVAL = 20 * 1000;

const RADIO_NAME = 'la patate douce';

interface RadioKingTrack {
	id: number;
	artist: string;
	title: string;
	album: string | null;
	cover: string | null;
	default_cover: boolean;
	forced_title: boolean;
	started_at: string;
}

let trackInfo: State | null = null;

Connector.playerSelector = 'iframe[src*="player.radioking.io"]';

Connector.getTrackInfo = () => trackInfo;

Connector.scrobblingDisallowedReason = () => {
	const artist = trackInfo?.artist?.toLowerCase() ?? '';
	const track = trackInfo?.track?.toLowerCase() ?? '';
	if (artist.includes(RADIO_NAME) || track.includes(RADIO_NAME)) {
		return 'FilteredTag';
	}

	return null;
};

Connector.useTabAudibleApi();

async function updateTrackInfo(): Promise<void> {
	try {
		const response = await fetch(API_URL);
		if (!response.ok) {
			throw new Error(`Unexpected response status: ${response.status}`);
		}

		const track = (await response.json()) as RadioKingTrack;
		if (track.forced_title) {
			trackInfo = null;
		} else {
			trackInfo = {
				artist: track.artist,
				track: track.title,
				album: track.album,
				trackArt: track.default_cover ? null : track.cover,
				uniqueID: `${track.id}-${track.started_at}`,
			};
		}
	} catch (err) {
		Util.debugLog(
			`Unable to load current track from RadioKing: ${String(err)}`,
			'error',
		);
	}

	Connector.onStateChanged();
}

/*
 * Wait for the extension's controller to be initialized before the first
 * update so the initial state is not missed.
 */
setTimeout(() => {
	void updateTrackInfo();
}, 1000);
setInterval(() => {
	void updateTrackInfo();
}, POLL_INTERVAL);
