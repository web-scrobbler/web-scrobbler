export {};

Connector.playerSelector = '#qtmplayer';

Connector.artistSelector = '.qtmplayer__basic .qtmplayer__artist';
Connector.trackSelector = '.qtmplayer__basic .qtmplayer__title';

Connector.trackArtSelector = '.qtmplayer__cover img';
Connector.isTrackArtDefault = (url) => url?.includes('transparent') ?? false;

Connector.isPlaying = () =>
	Util.hasElementClass('#qtmplayerPlay', 'qtmplayer-is-playing');
