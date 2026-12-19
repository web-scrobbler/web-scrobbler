/**
 * Tests for the Pleroma external link builder.
 */

import { expect, describe, it } from 'vitest';
import Song from '@/core/object/song';
import type { State } from '@/core/types';
import { getExternalLink } from '@/core/scrobbler/pleroma/pleroma-link';

function createSong(
	connectorId: string,
	parsed: { uniqueID?: string | null; originUrl?: string | null },
	trackUrl?: string,
) {
	const state = {
		artist: 'Artist',
		track: 'Track',
		album: null,
		albumArtist: null,
		duration: 200,
		currentTime: 0,
		isPlaying: true,
		isPodcast: false,
		trackArt: null,
		uniqueID: null,
		originUrl: null,
		...parsed,
	} as State;
	const song = new Song(state, {
		label: connectorId,
		js: `${connectorId}.js`,
		matches: [],
		id: connectorId,
	});
	if (trackUrl) {
		song.metadata.trackUrl = trackUrl;
	}
	return song;
}

describe('getExternalLink', () => {
	it('builds a YouTube Music link from the video ID', () => {
		const song = createSong('youtube-music', {
			uniqueID: 'dQw4w9WgXcQ',
			originUrl:
				'https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVM',
		});
		expect(getExternalLink(song)).toBe(
			'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
		);
	});

	it('builds a Tidal link from the track ID', () => {
		const song = createSong('tidal', {
			uniqueID: '12345678',
			originUrl: 'https://tidal.com/my-collection',
		});
		expect(getExternalLink(song)).toBe(
			'https://tidal.com/browse/track/12345678',
		);
	});

	it('falls back to the origin URL when the ID is malformed', () => {
		const song = createSong('tidal', {
			uniqueID: 'not-an-id',
			originUrl: 'https://tidal.com/album/1',
		});
		expect(getExternalLink(song)).toBe('https://tidal.com/album/1');
	});

	it('uses the origin URL for other connectors', () => {
		const song = createSong('spotify', {
			uniqueID: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
			originUrl: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
		});
		expect(getExternalLink(song)).toBe(
			'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
		);
	});

	it('strips credentials from the origin URL', () => {
		const song = createSong('navidrome', {
			originUrl: 'https://user:secret@music.example.com/app/',
		});
		expect(getExternalLink(song)).toBe('https://music.example.com/app/');
	});

	it('ignores origin URLs that are not http(s)', () => {
		const song = createSong('local', {
			originUrl: 'file:///home/user/song.mp3',
		});
		expect(getExternalLink(song)).toBeNull();
	});

	it('falls back to the track page from song info lookup', () => {
		const song = createSong(
			'radio',
			{ originUrl: null },
			'https://www.last.fm/music/Artist/_/Track',
		);
		expect(getExternalLink(song)).toBe(
			'https://www.last.fm/music/Artist/_/Track',
		);
	});

	it('returns null when there is no link', () => {
		const song = createSong('radio', {});
		expect(getExternalLink(song)).toBeNull();
	});
});
