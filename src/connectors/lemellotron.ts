export {};

Connector.playerSelector = '.div-block-41';

Connector.artistSelector = '#current-track-artist';
Connector.trackSelector = '#current-track-title';
Connector.trackArtSelector = '#artist-picture';

Connector.isPlaying = () => {
	const media = document.querySelector<HTMLMediaElement>('audio, video');
	return Boolean(media && !media.paused && !media.ended);
};
