export {};

Connector.playerSelector = '#player';

Connector.artistSelector = '#player-data h2';

Connector.trackSelector = '#player-data h4';

Connector.trackArtSelector = '#player-data img';

Connector.isPlaying = () =>
	Util.getTextFromSelectors('#player button') === 'Stop';
