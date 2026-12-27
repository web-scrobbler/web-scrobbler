export {};

const filter = MetadataFilter.createFilter({
	artist: artistFilter,
	track: trackFilter,
});

function artistFilter(text: string) {
	return text.replace('Artist Name\n', '');
}

function trackFilter(text: string) {
	return text.replace('Title\n', '');
}

Connector.playerSelector = '#audio-player.audio-player';

Connector.pauseButtonSelector = '#player-play-pause';

Connector.trackSelector = '#player-title';

Connector.artistSelector = '#player-artist-name';

Connector.albumSelector = '#player-meta-info .player-venue';

Connector.currentTimeSelector = '#player-time-current';

Connector.remainingTimeSelector = '#player-time-remaining';

Connector.trackArtSelector = '#player-cover-image';

Connector.applyFilter(filter);
