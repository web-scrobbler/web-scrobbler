export {};

Connector.playerSelector = '.popup__player';

Connector.artistSelector = '#snippet-playlist li:first-child .title';
Connector.trackSelector = '#snippet-playlist li:first-child .song';

Connector.isPlaying = () => Util.hasElementClass('.flowplayer', 'is-playing');
