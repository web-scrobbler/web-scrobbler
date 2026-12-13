export {};

Connector.playerSelector = '.fixed.bottom-0';

Connector.trackSelector = '.fixed.bottom-0 p.text-sm';

Connector.artistSelector = '.fixed.bottom-0 p.text-xs';

Connector.pauseButtonSelector = '.fixed.bottom-0 button[aria-label="Pause"]';

Connector.playButtonSelector = '.fixed.bottom-0 button[aria-label="Play"]';

Connector.currentTimeSelector = '.flex.tabular-nums > span:first-child';

Connector.durationSelector = '.flex.tabular-nums > span:last-child';

Connector.getTrackArt = () =>
	Util.extractImageUrlFromSelectors('section img[alt*="cover art"]') ??
	navigator.mediaSession?.metadata?.artwork?.[0]?.src;

Connector.isTrackArtDefault = (url) => url?.includes('logo-square') ?? false;
