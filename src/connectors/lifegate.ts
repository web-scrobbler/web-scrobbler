export {};

/*
 * LifeGate Radio (https://www.lifegate.com/radio)
 *
 * The site plays both live radio channels and podcasts through the same
 * persistent mini player at the bottom of the page. Only live radio is
 * scrobbled; podcasts are ignored.
 */

const MINI_PLAYER = '[data-testid="mini-player"]';
const LIVE_INDICATOR = `${MINI_PLAYER} [data-testid="mini-progress"] .mini-live-shimmer`;
const TITLE = `${MINI_PLAYER} [data-testid="mini-title"]`;
const SUBTITLE = `${MINI_PLAYER} [data-testid="mini-title"] + div > span.truncate`;

// The mini player is unmounted when closed, so observe the app root instead.
Connector.playerSelector = '#root';

const isLive = () => document.querySelector(LIVE_INDICATOR) !== null;

Connector.getTrack = () => (isLive() ? Util.getTextFromSelectors(TITLE) : null);

Connector.getArtist = () => {
	if (!isLive()) {
		return null;
	}
	const subtitle = Util.getTextFromSelectors(SUBTITLE);
	return subtitle?.replace(/^·\s*/, '') || null;
};

Connector.trackArtSelector = `${MINI_PLAYER} img`;

// Channel placeholders are served from /stock/, real covers from xdevel.
Connector.isTrackArtDefault = (url) => url?.includes('/stock/');

Connector.getAlbum = () => {
	// The radio page shows "album · year" for the selected channel; use it
	// only if that channel is the one playing in the mini player.
	const pageTitle = Util.getTextFromSelectors(
		'[data-testid="radio-track-title"]',
	);
	if (!pageTitle || pageTitle !== Util.getTextFromSelectors(TITLE)) {
		return null;
	}
	const album = Util.getTextFromSelectors(
		'[data-testid="radio-track-album"]',
	);
	return album?.replace(/(?:^|\s·\s)\d{4}$/, '') || null;
};

Connector.isPlaying = () =>
	Util.getAttrFromSelectors(
		`${MINI_PLAYER} [data-testid="mini-toggle"]`,
		'aria-label',
	) === 'Pausa';
