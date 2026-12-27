import type { State } from '@/core/types';

export {};

const playerSelector = '#radio-dock';

// The radio describes the track it plays in JSON, with the properties of State
function getTrackInfo(): State {
	return JSON.parse(
		Util.getAttrFromSelectors(playerSelector, 'data-scrobble') ?? '{}',
	) as State;
}

Connector.playerSelector = playerSelector;

Connector.getTrackInfo = getTrackInfo;

Connector.getOriginUrl = () => getTrackInfo().originUrl;

Connector.isPlaying = () =>
	Util.getAttrFromSelectors(playerSelector, 'data-scrobble-playing') ===
	'true';
