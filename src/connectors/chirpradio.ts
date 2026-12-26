export {};

const playerBar = '.cr-player';

// The player element is replaced when navigating between pages
Connector.playerSelector = '#root';

Connector.trackSelector = `${playerBar} .cr-track-info__track-scrolling`;

Connector.artistSelector = `${playerBar} .cr-track-info__artist-scrolling`;

Connector.albumSelector = `${playerBar} .cr-track-info__album`;

Connector.pauseButtonSelector = `${playerBar} .cr-play-pause[aria-pressed='true']`;
