import type { BaseSong } from '@/core/object/song';

/** The shape of a YouTube video ID. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** The shape of a Tidal track ID. */
const TIDAL_ID = /^\d+$/;

/**
 * Get the address of what played, for Pleroma's `external_link`.
 *
 * Prefers an address built from the connector's track ID, then the
 * connector's origin URL, then the track page found by song info lookup.
 *
 * @param song - Song to link to
 * @returns An http(s) address, or null when there is none
 */
export function getExternalLink(song: BaseSong): string | null {
	return (
		buildTrackLink(song.connector.id, song.getUniqueId()) ??
		toWebLink(song.getOriginUrl()) ??
		toWebLink(song.metadata.trackUrl)
	);
}

/**
 * Build a track's address from its unique ID, for connectors whose origin URL
 * is the page being browsed rather than the track playing.
 *
 * @param connectorId - ID of the connector that played the track
 * @param id - Unique ID the connector gave the track
 * @returns The track's address, or null when the connector has no builder or
 * the ID is not the expected shape
 */
function buildTrackLink(
	connectorId: string,
	id: string | null | undefined,
): string | null {
	if (!id) {
		return null;
	}

	switch (connectorId) {
		case 'youtube-music':
			return YOUTUBE_ID.test(id)
				? `https://music.youtube.com/watch?v=${id}`
				: null;
		case 'tidal':
			return TIDAL_ID.test(id)
				? `https://tidal.com/browse/track/${id}`
				: null;
		default:
			return null;
	}
}

/**
 * Parse an address, keeping it only if it is http(s), and drop any
 * credentials it carries so they are never published.
 *
 * @param value - Address to check
 * @returns The address, or null when it is not an http(s) address
 */
function toWebLink(value: string | null | undefined): string | null {
	if (!value) {
		return null;
	}

	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return null;
	}

	if (url.protocol !== 'https:' && url.protocol !== 'http:') {
		return null;
	}

	url.username = '';
	url.password = '';
	return url.href;
}
