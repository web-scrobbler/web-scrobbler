export {};

// A track page ("/album/<album>/<track>.mp3") has a plain <audio> element
// and the album and song names, instead of the album page's player.
const isTrackPage = Boolean(document.querySelector('.song-metadata'));

if (isTrackPage) {
	setupTrackPage();
} else {
	setupAlbumPage();
}

function setupAlbumPage() {
	Connector.trackSelector =
		'#songlist > tbody > tr.plSel > .clickable-row a';

	Connector.isPlaying = () =>
		document.querySelectorAll(
			'.audioplayerPlayPause span .material-icons',
		)[0].textContent === 'pause';

	Connector.durationSelector = '.audioplayerTimeDuration';

	Connector.currentTimeSelector = '.audioplayerTimeCurrent';

	Connector.albumSelector = '#pageContent > h2:nth-child(2)';

	Connector.artistSelector = '#pageContent > p[align="left"]';

	Connector.trackArtSelector =
		'div.albumImage:nth-child(1) > a:nth-child(1) > img:nth-child(1)';

	Connector.playerSelector = '.audioplayer';
}

function setupTrackPage() {
	Util.bindListeners(
		'#audio',
		['playing', 'pause', 'timeupdate'],
		Connector.onStateChanged,
	);

	Connector.playerSelector = '#pageContent';

	Connector.trackSelector = '.song-metadata b:nth-of-type(2)';

	// The track page adds the release year to the album name.
	Connector.getAlbum = () =>
		Util.getTextFromSelectors('.song-metadata b:nth-of-type(1)')?.replace(
			/\s*\(\d{4}\)$/,
			'',
		);

	// The track page does not show the composer or publisher, so the album
	// name stays the artist, as on album pages without that information.
	Connector.getArtist = () => Connector.getAlbum();

	Connector.isPlaying = () => {
		const audio = document.querySelector<HTMLAudioElement>('#audio');
		return Boolean(audio && !audio.paused && !audio.ended);
	};

	Connector.getTimeInfo = () => {
		const audio = document.querySelector<HTMLAudioElement>('#audio');
		if (audio) {
			const { duration, currentTime } = audio;
			return { duration, currentTime };
		}
	};
}

const filter = MetadataFilter.createFilter({
	artist: cleanupArtist,
});

Connector.applyFilter(filter);

function cleanupArtist(text: string) {
	const composers = /Composed by:? (.*)/gim.exec(text);
	const developers = /Developed by:? (.+)/gim.exec(text);
	const publishers = /Published by:? (.+)/gim.exec(text);
	if (composers) {
		return composers[1].trim();
	} else if (developers) {
		return developers[1].trim();
	} else if (publishers) {
		return publishers[1].trim();
	}
	return Connector.getAlbum() ?? '';
}
