export {};

const jgPlayer = '.jg-player';
const jgSong = `${jgPlayer} .jg-song`;
const filter = MetadataFilter.createFilter({
	artist: [removeTraditional],
	track: [
		MetadataFilter.removeLive,
		MetadataFilter.removeRemastered,
		MetadataFilter.removeVersion,
	],
});

Connector.playerSelector = jgPlayer;

Connector.artistSelector = [
	`${jgSong} .MuiTypography-body2`,
	`${jgSong} .MuiTypography-caption`,
];

Connector.trackSelector = [
	`${jgSong} .MuiTypography-h6`,
	`${jgSong} .MuiTypography-body1`,
];

Connector.trackArtSelector = `${jgSong} .jg-player__album-art__image`;

Connector.isTrackArtDefault = () => {
	const defaultImages = [
		'mix1',
		'mix2',
		'dreams',
		'gems',
		'christmas',
		'goldentree',
		'jazzed',
		'smooth',
	];

	return defaultImages.some((image) =>
		Connector.getTrackArt()?.toLowerCase().includes(`${image}.jpg`),
	);
};

Connector.scrobblingDisallowedReason = () => {
	const jgRegex = /Jazz\s?Groove(\.org)?|TJG|Donate/i;

	if (
		Connector.getArtist()?.match(jgRegex) ||
		Connector.getTrack()?.match(jgRegex) ||
		Connector.isTrackArtDefault() // site ads play with default images
	) {
		return 'IsAd';
	}

	return null;
};

Connector.isPlaying = () =>
	!Util.hasElementClass(jgPlayer, 'jg-player--paused');

Connector.applyFilter(filter);

function removeTraditional(text: string) {
	return text.replace(/\/Traditional/gi, '');
}
