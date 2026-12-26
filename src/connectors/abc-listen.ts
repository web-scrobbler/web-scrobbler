export {};

Connector.playerSelector = '[data-component="LiveAudioPlayer"]';

Connector.artistSelector = [
	'[class*="LiveAudioPlayer_artist"]',
	'[class*="artist"]',
];

Connector.trackSelector = [
	'[class*="LiveAudioPlayer_headingLinkInner"]',
	'[data-component="TextAutoScroll"]',
];

Connector.trackArtSelector = '[data-testid="top-image"]';

Connector.pauseButtonSelector = [
	'[data-component="LiveAudioPlayer"] [data-component="Stop"]',
	'[data-component="LiveAudioPlayer"] [data-component="Pause"]',
];
