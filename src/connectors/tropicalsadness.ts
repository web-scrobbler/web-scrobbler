export {};

Connector.playerSelector = '#player';

Connector.useMediaSessionApi();

Connector.getUniqueID = () =>
	Util.getAttrFromSelectors('#player', 'data-track-id');
