export {};

// The player also shows records and mixes (as 'Track · Artist') and DJ sets
const radioTrackSelector =
	'#player:not(.tmode):not(.bmode):not(.smode) #pTrack';

Connector.playerSelector = '#player';

Connector.getArtistTrack = () =>
	Util.splitArtistTrack(Util.getTextFromSelectors(radioTrackSelector), [
		' ·',
	]);

Connector.isPlaying = () => !Util.hasElementClass('#pp', 'play');
