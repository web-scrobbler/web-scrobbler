export {};

Connector.playerSelector = '#qtplayercontainer';

Connector.artistSelector = '#qtFeedPlayerAuthor';

Connector.trackSelector = '#qtFeedPlayerTrack';

Connector.isPlaying = () => Util.hasElementClass('.sm2-360ui', 'sm2_playing');
