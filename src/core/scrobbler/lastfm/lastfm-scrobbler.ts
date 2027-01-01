'use strict';

import type ClonedSong from '@/core/object/cloned-song';
import { ServiceCallResult } from '@/core/object/service-call-result';
import type { BaseSong } from '@/core/object/song';
import type { AudioScrobblerParams } from '@/core/scrobbler/audio-scrobbler/audio-scrobbler';
import AudioScrobbler from '@/core/scrobbler/audio-scrobbler/audio-scrobbler';
import type { ScrobblerSongInfo } from '@/core/scrobbler/base-scrobbler';
import type { LastFmTrackInfo } from '@/core/scrobbler/lastfm/lastfm.types';
import { sendBackgroundMessage } from '@/util/communication';

/**
 * Module for all communication with Last.FM
 */
export default class LastFmScrobbler extends AudioScrobbler {
	/** @override */
	getApiUrl(): string {
		return 'https://ws.audioscrobbler.com/2.0/';
	}

	/** @override */
	getApiKey(): string {
		return 'd9bb1870d3269646f740544d9def2c95';
	}

	/** @override */
	getApiSecret(): string {
		return '2160733a567d4a1a69a73fad54c564b2';
	}

	/** @override */
	getBaseAuthUrl(): string {
		return 'https://www.last.fm/api/auth/';
	}

	/** @override */
	getBaseProfileUrl(): string {
		return 'https://last.fm/user/';
	}

	/** @override */
	getId(): string {
		return 'lastfm';
	}

	/** @override */
	getLabel(): 'Last.fm' {
		return 'Last.fm';
	}

	/** @override */
	getStatusUrl(): string {
		return 'http://status.last.fm/';
	}

	/** @override */
	getStorageName(): 'LastFM' {
		return 'LastFM';
	}

	/** @override */
	async getSongInfo(song: ClonedSong): Promise<ScrobblerSongInfo> {
		const params: AudioScrobblerParams = {
			track: encodePlus(song.getTrack()),
			artist: encodePlus(song.getArtist()),
			method: 'track.getinfo',
		};

		let isAuthenticated = false;
		try {
			const { sessionID, sessionName } = await this.getSession();
			params.username = sessionName;
			params.sk = sessionID;
			isAuthenticated = true;
		} catch {
			// Not signed in, so send an anonymous request
		}

		if (song.getAlbum()) {
			params.album = encodePlus(song.getAlbum());
		}

		const responseData = await this.sendRequest<LastFmTrackInfo>(
			{ method: 'GET' },
			params,
			isAuthenticated,
		);

		const result = this.processResponse(responseData);
		if (result !== ServiceCallResult.RESULT_OK) {
			throw new Error('Unable to load song info');
		}

		const data = this.parseSongInfo(responseData);

		if (this.canLoveSong() && data) {
			sendBackgroundMessage(song.controllerTabId, {
				type: 'updateLove',
				payload: {
					isLoved: data.userloved || false,
				},
			});
		}

		return data;
	}

	/** @override */
	canLoadSongInfo(): boolean {
		return true;
	}

	/**
	 * Parse service response and return parsed data.
	 * @param responseData - Last.fm track.getInfo response data
	 * @returns Parsed song info
	 */
	public parseSongInfo(responseData: LastFmTrackInfo): ScrobblerSongInfo {
		const songInfo: Partial<ScrobblerSongInfo> = {};

		const trackInfo = responseData.track;
		const albumInfo = responseData.track.album;
		const artistInfo = responseData.track.artist;
		const userlovedStatus = trackInfo.userloved;

		if (userlovedStatus) {
			songInfo.userloved = userlovedStatus === '1';
		} else {
			songInfo.userloved = undefined;
		}

		songInfo.artist = artistInfo.name;
		songInfo.artistUrl = artistInfo.url;

		songInfo.track = trackInfo.name;
		songInfo.trackUrl = trackInfo.url;

		songInfo.duration = parseInt(trackInfo.duration) / 1000 || null;

		if (albumInfo) {
			songInfo.album = albumInfo.title;
			songInfo.albumUrl = albumInfo.url;
			songInfo.albumMbId = albumInfo.mbid;

			if (Array.isArray(albumInfo.image)) {
				/*
				 * Convert an array from response to an object.
				 * Format is the following: { size: "url", ... }.
				 */
				const images = albumInfo.image.reduce(
					(result, image) => {
						result[image.size] = image['#text'];
						return result;
					},
					{} as Record<string, string>,
				);

				const imageSizes = ['extralarge', 'large', 'medium'];

				for (const imageSize of imageSizes) {
					const url = images[imageSize];
					if (url) {
						songInfo.trackArtUrl = url;
						break;
					}
				}
			}
		}

		songInfo.userPlayCount = parseInt(trackInfo.userplaycount) || 0;

		return songInfo as ScrobblerSongInfo;
	}

	/**
	 * Apply Last.fm-specific song filters before scrobbling.
	 *
	 * Normalizes the album artist to "Various Artists" if it contains the
	 * phrase, since Last.fm rejects tracks that list a different album artist.
	 *
	 * @override
	 * @param song - Song to filter
	 * @returns Filtered song
	 */
	async applyFilter(song: BaseSong): Promise<BaseSong> {
		/**
		 * Last.fm rejects track if album artist contains more than just "Various Artists"
		 */
		if (song.getAlbumArtist()) {
			const albumArtist = encodePlus(song.getAlbumArtist()) || '';

			song.parsed.albumArtist = albumArtist.includes('Various Artists')
				? 'Various Artists'
				: albumArtist;
		}
		return song;
	}
}

/**
 * Last.fm needs plus (+) symbol encoded to prevent mistaking it as a space character
 * and not finding a match or returning an incorrect match of a previous bad scrobble
 * @param songField - artist, track, album, albumArtist
 * @returns Song info with plus (+) symbol encoded as '%2B'
 */
function encodePlus(songField: string | null | undefined) {
	return songField?.replaceAll('+', '%2B');
}
