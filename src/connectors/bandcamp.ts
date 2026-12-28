import type { Separator } from '@/core/content/util';

export {};

const VARIOUS_ARTISTS_REGEXP = /variou?s\sartists?/i;

// TODO: remove eslint ignores and properly type these things.

/**
 * List of separators used to split ArtistTrack string of VariousArtists albums.
 */
const SEPARATORS: Separator[] = [' - ', ' | '];

/**
 * The word before the artist name in each site language. Japanese has none.
 */
const BY_PREFIXES: Record<string, string | undefined> = {
	de: 'von',
	en: 'by',
	es: 'de',
	fr: 'par',
	pt: 'de',
};

/**
 * This filter is applied after all page properties are initialized.
 */
let bandcampFilter = MetadataFilter.createFilter({
	artist: MetadataFilter.removeZeroWidth,
	track: MetadataFilter.removeZeroWidth,
	album: [MetadataFilter.removeZeroWidth, removePreOrderSuffix],
	albumArtist: MetadataFilter.removeZeroWidth,
});

if (document.querySelector('main#p-tralbum-page') === null) {
	setupDesktopConnector();
} else {
	setupMobileConnector();
}

// Apply the filter at the end to allow extend it in setup functions
Connector.applyFilter(bandcampFilter);

function setupMobileConnector() {
	bandcampFilter = bandcampFilter.extend(
		MetadataFilter.createFilter({
			artist: [removeByPrefix],
			albumArtist: [removeByPrefix],
		}),
	);

	Connector.playerSelector = '#player';

	Connector.isPlaying = () =>
		document.querySelector('.playbutton.playing') !== null;

	Connector.artistSelector = '.tralbum-artist';

	Connector.albumArtistSelector = '.tralbum-artist';

	Connector.trackSelector = '.current-track > span:nth-child(2)';

	Connector.albumSelector = '.tralbum-name';

	Connector.durationSelector = '.duration-text';

	Connector.currentTimeSelector = '.progress-text';

	Connector.trackArtSelector = '#tralbum-art-carousel img';

	Connector.getOriginUrl = () => document.location.href.split('?')[0];
}

function setupDesktopConnector() {
	initEventListeners();
	initGenericProperties();

	if (isAlbumPage()) {
		Util.debugLog('Init props for album player');

		initPropertiesForSongAndAlbumPlayer();
		initPropertiesForAlbumPlayer();
	} else if (isSongPage()) {
		Util.debugLog('Init props for song player');

		initPropertiesForSongAndAlbumPlayer();
		initPropertiesForSongPlayer();
	} else if (isCollectionsPage()) {
		Util.debugLog('Init props for collections player');

		initPropertiesForCollectionsPlayer();
	} else if (isFeedPage()) {
		Util.debugLog('Init props for feed player');

		initPropertiesForFeedPlayer();
	} else if (isDiscoverPage()) {
		Util.debugLog('Init props for discover player');

		initPropertiesForDiscoverPlayer();
	} else if (isPlaylistPage()) {
		Util.debugLog('Init props for playlist player');

		initPropertiesForPlaylistPlayer();
	} else {
		Util.debugLog('Init props for home page');

		initPropertiesForHomePage();
	}
}

/**
 * Initialize properties for all connectors.
 */
function initGenericProperties() {
	// Override getters to get high priority for `Connector.getArtistTrack`;
	Connector.getArtist = () => null;
	Connector.getTrack = () => null;

	Connector.getArtistTrack = () => {
		const artist = Util.getTextFromSelectors(Connector.artistSelector);
		let track = Util.getTextFromSelectors(Connector.trackSelector);

		if (isArtistVarious(artist, track)) {
			return Util.splitArtistTrack(track, SEPARATORS);
		}
		if (trackContainsRecordSide()) {
			track = Util.removeRecordSide(track);
		}

		return { artist, track };
	};

	Connector.isPlaying = () => document.querySelector('.playing') !== null;

	Connector.getUniqueID = () => {
		const audioElements = document.getElementsByTagName('audio');
		for (const audioElement of audioElements) {
			const audioSrc = audioElement.getAttribute('src');
			if (!audioSrc) {
				continue;
			}

			const audioIdMatch = /&id=(\d+)&/.exec(audioSrc);
			return audioIdMatch && audioIdMatch[1];
		}

		return null;
	};

	Connector.getOriginUrl = () => document.location.href.split('?')[0];
}

// Example: https://bandcamp.com/discover/neofolk?s=new
function initPropertiesForDiscoverPlayer() {
	bandcampFilter = bandcampFilter.extend(
		MetadataFilter.createFilter({
			artist: [removeByPrefix],
			albumArtist: [removeByPrefix],
		}),
	);

	const playerBar = '.player-bar';

	// Bandcamp fills MediaMetadata for any playback source; selectors below are used as fallback
	Connector.useMediaSessionApi();

	Connector.playerSelector = playerBar;
	Connector.artistSelector = `${playerBar} .artist-name`;
	Connector.albumArtistSelector = `${playerBar} .artist-name`;
	Connector.trackSelector = `${playerBar} .title-text strong`;
	// Progress is not rendered in the player bar on narrow windows
	Connector.currentTimeSelector = `${playerBar} .track-progress span:first-of-type`;
	Connector.durationSelector = `${playerBar} .track-progress span:last-of-type`;

	Connector.isPlaying = () =>
		document
			.querySelector(`${playerBar} .play-pause-button`)
			?.getAttribute('aria-label') === 'Pause';

	// player bar doesn't show an album, so take it from the results card via artwork ID
	Connector.getAlbum = () => {
		const artId = getArtId(
			Util.extractImageUrlFromSelectors(`${playerBar} .track-meta img`),
		);
		const cards = [...document.querySelectorAll('.tralbum-card')];
		const card =
			cards.find(
				(card) =>
					artId !== null &&
					getArtId(
						card.querySelector<HTMLImageElement>('img')?.src,
					) === artId,
			) ??
			// use card with "Pause" button as fallback
			cards.find((card) =>
				card.querySelector('.play-slot [aria-label="Pause"]'),
			);

		const link = card?.querySelector('a.stretch-link');
		// Standalone tracks don't belong to an album
		if (!link || link.getAttribute('href')?.includes('/track/')) {
			return null;
		}

		return card?.querySelector('.title')?.textContent ?? null;
	};

	// Player bar only has a small thumbnail, request a larger version
	Connector.getTrackArt = () => {
		const thumbnail = Util.extractImageUrlFromSelectors(
			`${playerBar} .track-meta img`,
		);

		return thumbnail?.replace(/_\d+(\.\w+)$/, '_5$1') ?? null;
	};
}

// Example: https://northlane.bandcamp.com/album/mesmer
function initPropertiesForAlbumPlayer() {
	// This selector won't be used for Various Artists compilations
	Connector.artistSelector = '#name-section a';

	Connector.albumArtistSelector = '#name-section a';

	Connector.trackSelector = '.title-section .title';

	Connector.albumSelector = '#name-section .trackTitle';
}

// Example: https://dansarecords.bandcamp.com/track/tribal-love-tribal-dirt-mix
function initPropertiesForSongPlayer() {
	Connector.artistSelector = '.albumTitle span:last-of-type a';

	Connector.albumArtistSelector = '.albumTitle span:last-of-type a';

	Connector.trackSelector = '#name-section .trackTitle';

	Connector.albumSelector = '#name-section .fromAlbum';
}

function initPropertiesForSongAndAlbumPlayer() {
	Connector.currentTimeSelector = '.time_elapsed';

	Connector.durationSelector = '.time_total';

	Connector.trackArtSelector = '#tralbumArt > a > img';
}

// Example: https://bandcamp.com/tag/discovery
// Example: https://bandcamp.com/mycollection
function initPropertiesForCollectionsPlayer() {
	Connector.artistSelector = '.now-playing .artist span';

	Connector.trackSelector = '.info-progress .title span:last-child';

	Connector.albumSelector = '.now-playing .title';

	Connector.timeInfoSelector = '.pos-dur';

	Connector.trackArtSelector = '.now-playing img';

	Connector.getOriginUrl = () =>
		Util.getOriginUrl(
			'.playing .collection-title-details a, .playing .buy-now a',
		);
}

// https://bandcamp.com/%YOURNAME%/feed
function initPropertiesForFeedPlayer() {
	bandcampFilter = bandcampFilter.extend(
		MetadataFilter.createFilter({
			artist: [removeByPrefix],
		}),
	);

	Connector.artistSelector = '.waypoint-artist-title';

	Connector.trackSelector = '.waypoint-item-title';

	Connector.trackArtSelector = '#track_play_waypoint img';

	Connector.playButtonSelector = '#track_play_waypoint.playing';

	Connector.getOriginUrl = () => Util.getOriginUrl('.playing .buy-now a');
}

// Example: https://bandcamp.com/%USERNAME%/playlist/%PLAYLISTNAME%
// Selector approach for the new player informed by #5736 (@adam-blackwater).
function initPropertiesForPlaylistPlayer() {
	bandcampFilter = bandcampFilter.extend(
		MetadataFilter.createFilter({
			artist: [removeByPrefix],
		}),
	);

	// Track metadata lives on the currently-playing list item; play state and
	// the track id/duration live on the persistent floating player bar.
	const playerContext = '.track-list-item.currently-playing ';
	const trackMeta = '.floating-player .track-meta';

	Connector.playerSelector = '.floating-player';

	Connector.artistSelector = `${playerContext} .artist-name`;
	Connector.trackSelector = `${playerContext} .title-text`;
	Connector.albumSelector = `${playerContext} .album-title > strong`;
	Connector.trackArtSelector = `${playerContext} .g-image`;

	Connector.isPlaying = () =>
		document
			.querySelector('.floating-player .play-pause-button')
			?.getAttribute('aria-label') === 'Pause';

	// `.track-meta` carries the numeric track id and duration (in seconds).
	Connector.getUniqueID = () =>
		document.querySelector(trackMeta)?.getAttribute('id') ?? null;

	Connector.getDuration = () => {
		const duration = document
			.querySelector(trackMeta)
			?.getAttribute('duration');
		return duration ? parseFloat(duration) : null;
	};
}

// Example: https://bandcamp.com/?show=47
function initPropertiesForHomePage() {
	/*
	 * Home page actually contains two players, and
	 * we have selectors for both players.
	 */

	const weeklyPlayerContext = '.bcweekly.playing ~ .bcweekly-info';

	Connector.artistSelector = [
		`${weeklyPlayerContext} .bcweekly-current .track-artist a`,
		'.detail-artist a',
	];

	Connector.trackSelector = [
		`${weeklyPlayerContext} .bcweekly-current .track-title`,
		'.track_info .title',
	];

	Connector.albumSelector = [
		`${weeklyPlayerContext} .bcweekly-current .track-album`,
		'.detail-album',
	];

	Connector.trackArtSelector = [
		`${weeklyPlayerContext} .bcweekly-current .ratio-1-1`,
		'.discover-detail-inner img',
	];

	Connector.getUniqueID = () => {
		if (document.querySelector('.bcweekly.playing') !== null) {
			const { bcw_data: bandcampWeeklyData } = getData(
				'#pagedata',
				'data-blob',
			);
			const currentShowId = location.search.match(/show=(\d+)?/)?.[1];

			if (currentShowId && currentShowId in bandcampWeeklyData) {
				const currentShowData = bandcampWeeklyData[currentShowId];
				const currentTrackIndex = Util.getDataFromSelectors(
					'.bcweekly-current',
					'index',
				);

				return currentShowData.tracks[currentTrackIndex ?? ''].track_id;
			}
		}

		return null;
	};

	Connector.getOriginUrl = () =>
		Util.getOriginUrl('.playable.playing[href], .playable.playing + a');
}

function isAlbumPage() {
	return getPageType() === 'album';
}

function isSongPage() {
	return getPageType() === 'song';
}

function isFeedPage() {
	return getPageType() === 'profile';
}

function isCollectionsPage() {
	return document.querySelector('#carousel-player') !== null;
}

function isDiscoverPage() {
	const url = new URL(document.location.href);
	return url.pathname.startsWith('/discover');
}

function isPlaylistPage() {
	return getPageType() === 'music.playlist';
}

function getTrackNodes() {
	let trackNodes: NodeListOf<Element> =
		document.querySelectorAll('thisshouldbeempty');
	if (isAlbumPage()) {
		trackNodes = document.querySelectorAll('.track_list .track-title');
	} else if (isCollectionsPage()) {
		trackNodes = document.querySelectorAll('.queue .title span:last-child');
	}

	return trackNodes;
}

function isArtistVarious(artist: string | null, track: string | null) {
	const trackNodes = getTrackNodes();
	/*
	 * Return true if all tracks contain a hyphen or vertical bar on album page.
	 * Example: https://krefeld8ung.bandcamp.com/album/krefeld-8ung-vol-1
	 */
	if (trackNodes.length !== 0) {
		const artists = [...trackNodes]
			.map((trackNode) => trackNode.textContent)
			.filter((trackName) =>
				Util.findSeparator(trackName ?? '', SEPARATORS),
			)
			.map(
				(trackName) =>
					Util.splitArtistTrack(trackName, SEPARATORS).artist,
			);

		/*
		 * We allow one single track without a separator, as sometimes mixed versions
		 * of a compilation are present that are formatted differently.
		 * Example: https://leonvynehall.bandcamp.com/album/fabric-presents-leon-vynehall
		 */
		if (trackNodes.length - artists.length > 1) {
			return false;
		}

		/*
		 * Return false if every detected artist on the album has a very short name.
		 * It is probably not artist names but disc sides or some kind of numbers.
		 * Example: https://teenagemenopause.bandcamp.com/album/viens-mourir
		 */
		if (artists.every((artist) => !artist || artist.length <= 2)) {
			return false;
		}

		return true;
	}

	/*
	 * Return true if artist is various, and track contains
	 * a hyphen or vertical bar on song and collections page.
	 * Example: https://krefeld8ung.bandcamp.com/track/chrome
	 */

	if (VARIOUS_ARTISTS_REGEXP.test(artist ?? '')) {
		return Util.findSeparator(track, SEPARATORS) !== null;
	}

	return false;
}

function trackContainsRecordSide() {
	const trackNodes = getTrackNodes();
	let numTracksWithRecordSide = 0;

	for (const trackNode of trackNodes) {
		const trackName = trackNode.textContent;
		if (
			trackName?.substring(0, 3).match(Util.RECORD_SIDE_REGEX) ||
			trackName?.substring(0, 4).match(Util.RECORD_SIDE_REGEX)
		) {
			numTracksWithRecordSide++;
		}
	}

	// return true if all tracks on the album page contain a record side
	return numTracksWithRecordSide === trackNodes.length;
}

function getPageType() {
	return Util.getAttrFromSelectors('meta[property="og:type"]', 'content');
}

function initEventListeners() {
	const events = ['playing', 'pause', 'timeupdate'];
	const audioElements = document.getElementsByTagName('audio');

	for (const event of events) {
		for (const audioElement of audioElements) {
			audioElement.addEventListener(event, Connector.onStateChanged);
		}
	}
}

function getData(selector: string, attr: string) {
	const element = document.querySelector(selector);
	if (element) {
		const rawData = element.getAttribute(attr);

		return JSON.parse(rawData ?? '');
	}

	return {};
}

function removeByPrefix(text: string) {
	const prefix = BY_PREFIXES[document.documentElement.lang];
	return prefix && text.startsWith(`${prefix} `)
		? text.slice(prefix.length + 1)
		: text;
}

/**
 * Get the artwork id from a Bandcamp image URL, which is shared between
 * all sizes of the same image.
 * Example: https://f4.bcbits.com/img/a0880620051_2.jpg -> a0880620051
 */
function getArtId(url: string | null | undefined) {
	return url?.match(/\/(a\d+)_\d+\.\w+$/)?.[1] ?? null;
}

function removePreOrderSuffix(text: string) {
	return text.replace(/ ?pre-order/i, '');
}
