export {};

Connector.playerSelector = '#player-bar';

Connector.isPlaying = () =>
	Util.isElementVisible('#player-bar.is-playing[data-mode="radio"]');

Connector.getArtistTrack = () => {
	if (Util.getAttrFromSelectors('#player-bar', 'data-mode') !== 'radio') {
		return { artist: null, track: null };
	}

	if (Util.getAttrFromSelectors('#player-bar', 'data-show-music') === '0') {
		return { artist: null, track: null };
	}

	const track = Util.getTextFromSelectors('#player-track-title');
	const artist = Util.getTextFromSelectors('#player-track-artist');

	if (track && artist) {
		return { artist, track };
	}

	if (Util.getAttrFromSelectors('#player-track-title', 'aria-label')) {
		return { artist: null, track: null };
	}

	const webRadioTrack = Util.getTextFromSelectors('#player-title');
	const webRadioArtist = Util.getTextFromSelectors('#player-subtitle');

	if (webRadioTrack && webRadioArtist) {
		return { artist: webRadioArtist, track: webRadioTrack };
	}

	return { artist: null, track: null };
};
