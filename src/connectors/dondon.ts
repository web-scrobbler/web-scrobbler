export {};

Connector.playerSelector = '.mini-player';

Connector.getArtistTrack = () => {
	return Util.splitArtistTrack(
		Util.getAttrFromSelectors('.mini-marquee', 'title'),
		[' - '],
		true,
	);
};

Connector.isPlaying = () => {
	return Util.hasElementClass('.mini-player', 'is-playing');
};

Connector.currentTimeSelector = '.mini-time';
Connector.getDuration = () => {
	// For tracks, aria-valuetext on .mini-lcd follows the "x:xx of x:xx" format;
	// for livestreams (which we ignore) it returns "live for x:xx" instead.
	const progressTitle = Util.getAttrFromSelectors(
		'.mini-lcd',
		'aria-valuetext',
	);

	if (!progressTitle || progressTitle.startsWith('live for')) {
		return null;
	}

	return Util.stringToSeconds(progressTitle.split(' of ')[1]);
};

// Ignore livestreams
Connector.scrobblingDisallowedReason = () => {
	const progressTitle = Util.getAttrFromSelectors(
		'.mini-lcd',
		'aria-valuetext',
	);

	return !progressTitle || progressTitle.startsWith('live for');
};
