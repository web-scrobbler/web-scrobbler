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

// The toggle's aria-label is hard-coded Italian on every language version
// of the site, so detect play state from its icon instead.
Connector.pauseButtonSelector = `${MINI_PLAYER} [data-testid="mini-toggle"] .lucide-pause`;

// Starting a channel from the header or the channel menu first fills the mini
// player with placeholder metadata (with a /stock/ cover) from /api/radio,
// until the site's /now poll replaces it. Ignore the page until then.
Connector.isStateChangeAllowed = () =>
	!(
		Util.isElementVisible(LIVE_INDICATOR) &&
		Util.getAttrFromSelectors(`${MINI_PLAYER} img`, 'src')?.includes(
			'/stock/',
		)
	);

// Podcasts and article read-outs share the mini player; only live radio
// shows the shimmer.
Connector.scrobblingDisallowedReason = () =>
	Util.isElementVisible(LIVE_INDICATOR) ? null : 'FilteredTag';
