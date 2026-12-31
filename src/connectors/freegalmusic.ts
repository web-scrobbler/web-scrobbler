export {};

const player = '#player-section';
const filter = MetadataFilter.createFilter({
	artist: extractPrimaryArtist,
	track: [
		removeAlternateTitles,
		MetadataFilter.removeParody,
		MetadataFilter.removeRemastered,
		MetadataFilter.removeVersion,
		MetadataFilter.replaceSmartQuotes,
	],
});

Connector.playerSelector = player;

Connector.artistSelector = `${player} .fp-message .artist-name`;

Connector.trackSelector = `${player} .fp-message .song-name`;

Connector.trackArtSelector = `${player} .album-image img`;

Connector.currentTimeSelector = `${player} .fp-elapsed`;

Connector.durationSelector = `${player} .fp-duration`;

Connector.isTrackArtDefault = (url) => url?.includes('album-not-available');

Connector.isPlaying = () => Util.hasElementClass('#fp-audio', 'is-playing');

Connector.applyFilter(filter);

function extractPrimaryArtist(text: string) {
	// only return first artist if semicolon/comma-separated list of contributors
	return text.split(/(;|((?<!\d),))(?!\s)/)[0];
}

function removeAlternateTitles(text: string) {
	// some popular songs append Chinese and Japanese translations to English titles
	return text.replace(
		/\s?\/\s[\u3041-\u3096\u30A0-\u30FF\u3400-\u4DB5\u4E00-\u9FCB\uF900-\uFA6A]+/g,
		'',
	);
}
