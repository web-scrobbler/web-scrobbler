export {};

Connector.playerSelector = '.nporadio2';

Connector.artistSelector =
	'.playlist .card-item:first-child .card-item__subtitle';

Connector.trackSelector = '.playlist .card-item:first-child .card-item__title';

Connector.trackArtSelector =
	'.playlist .card-item:first-child .card-item__image img';

Connector.isTrackArtDefault = (url) => url?.includes('unknown_programme');

Connector.pauseButtonSelector = '.player__button--toggle.is-playing';
