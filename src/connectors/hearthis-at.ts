export {};

/** The site fills the album field with its own name while no single song of a mix is known. */
const siteName = 'hearthis.at';

const getMetadata = () => navigator.mediaSession?.metadata ?? null;

Connector.playerSelector = '.js-player';

Connector.pauseButtonSelector = '.js-player .pause_track';

Connector.getTrack = () => getMetadata()?.title;

Connector.getArtist = () => getMetadata()?.artist;

Connector.getTrackArt = () => getMetadata()?.artwork.at(-1)?.src;

Connector.getDuration = () => {
	// While a song of a mix is shown, the only known duration is the one of the whole mix.
	if (getMetadata()?.album !== siteName) {
		return null;
	}
	const playing = document.querySelector('.sm2_playing[data-duration]');
	return Number(playing?.getAttribute('data-duration')) || null;
};
