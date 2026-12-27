export {};

Connector.playerSelector = '[data-testid="global-player"]';

Connector.pauseButtonSelector =
	'[data-testid="global-player-play"][aria-label="Pause"]';
Connector.playButtonSelector =
	'[data-testid="global-player-play"][aria-label="Play"]';

Connector.trackArtSelector = '[data-testid="global-player-artwork"] img';

Connector.getArtistTrack = () => {
	const text = Util.getTextFromSelectors(
		'[data-testid="global-player-now-playing"] span:not([aria-hidden]) p, [data-testid="global-player-now-playing"] p',
	);

	if (text) {
		return Util.splitArtistTrack(text, [' • ', ' - '], true);
	}

	const mediaTitle = navigator.mediaSession.metadata?.title;
	if (mediaTitle) {
		const parts = mediaTitle.split(' • ');
		if (parts.length === 3) {
			return { track: parts[1], artist: parts[2] };
		}
		if (parts.length === 2) {
			return { track: parts[0], artist: parts[1] };
		}
	}

	return null;
};

Connector.getTrackArt = () => {
	const trackArtUrl = Util.extractImageUrlFromSelectors(
		Connector.trackArtSelector,
	);
	return trackArtUrl?.replace(/\?.*$/, '');
};

Connector.isTrackArtDefault = (url) => Boolean(url?.includes('ctfassets.net'));

Connector.getDuration = () => null;
Connector.getCurrentTime = () => null;
