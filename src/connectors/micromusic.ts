export {};

const playerText =
	'.bg-mm-player[aria-label=microradio] > div:first-of-type .text-mm-label';
const filter = MetadataFilter.createFilter({
	artist: removeByPrefix,
	track: removeByArtist,
});

Connector.playerSelector = '#app'; // single page application

Connector.artistSelector = `${playerText} .text-mm-large.text-mm-yellow + span`;

Connector.trackSelector = `${playerText} .text-mm-large.text-mm-yellow`;

Connector.currentTimeSelector = `${playerText} .tabular-nums span:first-of-type`;

Connector.durationSelector = `${playerText} .tabular-nums span:last-of-type`;

Connector.isPlaying = () =>
	Util.getAttrFromSelectors(`${playerText} .text-mm-online`, 'title') ===
	'playing';

Connector.applyFilter(filter);

function removeByPrefix(text: string) {
	return text.replace(/^\s?by\s/, '');
}

function removeByArtist(text: string) {
	return text.replace(/(?<=microjingle)\sby\s.+/i, '');
}
