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

Connector.trackSelector = TITLE;

Connector.getArtist = () =>
	Util.getTextFromSelectors(SUBTITLE)?.replace(/^·\s*/, '') || null;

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

// The toggle's aria-label is hard-coded Italian on every language version
// of the site, so check the icon instead.
Connector.isPlaying = () =>
	document.querySelector(
		`${MINI_PLAYER} [data-testid="mini-toggle"] .lucide-pause`,
	) !== null;

// Podcasts share the mini player; only live radio shows the shimmer.
Connector.scrobblingDisallowedReason = () =>
	document.querySelector(LIVE_INDICATOR) ? null : 'Other';
