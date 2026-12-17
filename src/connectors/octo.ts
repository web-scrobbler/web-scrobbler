export {};

/**
 * Connector for the Octo web player (self-hosted, Subsonic-compatible).
 *
 * Octo is self-hosted, so no URL is bundled and the connector is not
 * detected automatically. Add your instance in Options → Connectors →
 * Octo → URL patterns (e.g. *://music.example.com/player/*), then reload
 * the extension and the Octo tab.
 */

Connector.playerSelector = '#player-dock';

const titleSelector = '#dock-title';
const subtitleSelector = '#dock-sub';
// The dock subtitle reads "Artist · Album"
const SUBTITLE_SEPARATOR = ' · ';

function getMediaMetadata(): MediaMetadata | null {
	return navigator.mediaSession.metadata ?? null;
}

function getActiveAudio(): HTMLAudioElement | null {
	const audios = Array.from(document.querySelectorAll('audio')).filter(
		(audio) => audio.currentSrc,
	);
	const playing = audios.find((audio) => !audio.paused);
	if (playing) {
		return playing;
	}
	return audios.length > 0 ? audios[0] : null;
}

function getSubtitleParts(): [string | null, string | null] {
	const subtitle = Util.getTextFromSelectors(subtitleSelector);
	if (!subtitle) {
		return [null, null];
	}
	const index = subtitle.indexOf(SUBTITLE_SEPARATOR);
	if (index === -1) {
		return [subtitle, null];
	}
	return [
		subtitle.slice(0, index),
		subtitle.slice(index + SUBTITLE_SEPARATOR.length),
	];
}

Connector.getTrack = () =>
	getMediaMetadata()?.title || Util.getTextFromSelectors(titleSelector);

Connector.getArtist = () => getMediaMetadata()?.artist || getSubtitleParts()[0];

Connector.getAlbum = () => getMediaMetadata()?.album || getSubtitleParts()[1];

Connector.getCurrentTime = () => getActiveAudio()?.currentTime ?? null;

Connector.getDuration = () => {
	const duration = getActiveAudio()?.duration;
	return duration && Number.isFinite(duration) ? duration : null;
};

Connector.isPlaying = () =>
	Util.getAttrFromSelectors('#dock-play', 'data-playing') === 'true';

Connector.getUniqueID = () =>
	Util.getAttrFromSelectors('#imm-rating [data-rate-song]', 'data-rate-song');
