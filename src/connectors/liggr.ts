export {};

/*
 * Liggr writes the current song in `data-track-*` attributes of its player,
 * which lives outside of `body` and is kept across page navigation.
 * The attributes are removed when no single song is playing (intro, speech...).
 */
const playerSelector = '.dock';

function getTrackData(name: string) {
	return Util.getDataFromSelectors(playerSelector, `track-${name}`);
}

function getTrackNumber(name: string) {
	const value = getTrackData(name);
	return value ? Number(value) : null;
}

Connector.playerSelector = playerSelector;

Connector.getArtist = () => getTrackData('artist');

Connector.getTrack = () => getTrackData('title');

Connector.getAlbum = () => getTrackData('album');

Connector.getTrackArt = () => getTrackData('art');

Connector.getDuration = () => getTrackNumber('duration');

Connector.getCurrentTime = () => getTrackNumber('time');

Connector.getUniqueID = () => getTrackData('id');

Connector.isPlaying = () => getTrackData('state') === 'playing';

// The player keeps playing while browsing: the page URL may be unrelated.
Connector.getOriginUrl = () => {
	const url = getTrackData('url');
	return url ? new URL(url, location.origin).href : location.href;
};
