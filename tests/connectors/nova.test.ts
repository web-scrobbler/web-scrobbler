import { afterEach, describe, expect, it, vi } from 'vitest';

interface ArtistTrack {
	artist: string | null;
	track: string | null;
}

interface ConnectorConfig {
	playerSelector?: string;
	isPlaying?: () => boolean;
	getArtistTrack?: () => ArtistTrack;
}

interface PageState {
	text?: Record<string, string>;
	attributes?: Record<string, string>;
	visible?: string[];
}

async function loadConnector(state: PageState) {
	vi.resetModules();

	const connector: ConnectorConfig = {};
	const text = state.text ?? {};
	const attributes = state.attributes ?? {};
	const visible = new Set(state.visible ?? []);

	vi.stubGlobal('Connector', connector);
	vi.stubGlobal('Util', {
		getTextFromSelectors: vi.fn(
			(selector: string) => text[selector] ?? null,
		),
		getAttrFromSelectors: vi.fn(
			(selector: string, attr: string) =>
				attributes[`${selector}@${attr}`] ?? null,
		),
		isElementVisible: vi.fn((selector: string) => visible.has(selector)),
		splitArtistTrack: vi.fn((value: string | null | undefined) => {
			const [artist = null, track = null] = (value ?? '').split(' - ');
			return { artist, track };
		}),
	});

	await import('@/connectors/nova');

	return connector;
}

describe('Nova connector', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	it('reads the current track from the radio player', async () => {
		const connector = await loadConnector({
			text: {
				'#player-track-title': 'MERRY MAKING AT MY PLACE',
				'#player-track-artist': 'CALVIN HARRIS',
				'#player-title': 'Nova le grand mix',
				'#player-subtitle': 'MERRY MAKING AT MY PLACE — CALVIN HARRIS',
			},
			attributes: {
				'#player-bar@data-mode': 'radio',
				'#player-bar@data-show-music': '1',
			},
		});

		expect(connector.getArtistTrack?.()).toEqual({
			artist: 'CALVIN HARRIS',
			track: 'MERRY MAKING AT MY PLACE',
		});
	});

	it('reads the current track from web radio stations', async () => {
		const connector = await loadConnector({
			text: {
				'#player-title': 'NOMALIZO',
				'#player-subtitle': 'LETTA MBULU',
			},
			attributes: {
				'#player-bar@data-mode': 'radio',
				'#player-bar@data-show-music': '1',
			},
		});

		expect(connector.getArtistTrack?.()).toEqual({
			artist: 'LETTA MBULU',
			track: 'NOMALIZO',
		});
	});

	it('ignores non-music radio segments, pending tracks, and podcasts', async () => {
		const show = await loadConnector({
			text: {
				'#player-title': 'Nova le grand mix',
				'#player-subtitle': 'Laurent Goumarre',
			},
			attributes: {
				'#player-bar@data-mode': 'radio',
				'#player-bar@data-show-music': '0',
			},
		});
		expect(show.getArtistTrack?.()).toEqual({ artist: null, track: null });

		const pending = await loadConnector({
			text: {
				'#player-track-artist': 'MORCEAU À SUIVRE',
				'#player-title': 'Nova le grand mix',
			},
			attributes: {
				'#player-bar@data-mode': 'radio',
				'#player-bar@data-show-music': '1',
				'#player-track-title@aria-label':
					'En attente du prochain titre',
			},
		});
		expect(pending.getArtistTrack?.()).toEqual({
			artist: null,
			track: null,
		});

		const podcast = await loadConnector({
			text: {
				'#player-title': 'Episode title',
				'#player-subtitle': 'Episode subtitle',
			},
			attributes: {
				'#player-bar@data-mode': 'podcast',
			},
		});
		expect(podcast.getArtistTrack?.()).toEqual({
			artist: null,
			track: null,
		});
	});

	it('reports playback from the radio player state', async () => {
		const playing = await loadConnector({
			attributes: {
				'#player-bar@data-mode': 'radio',
			},
			visible: ['#player-bar.is-playing[data-mode="radio"]'],
		});
		expect(playing.playerSelector).toBe('#player-bar');
		expect(playing.isPlaying?.()).toBe(true);

		const paused = await loadConnector({
			attributes: {
				'#player-bar@data-mode': 'radio',
			},
			visible: ['#player-bar', '#player-play-btn'],
		});
		expect(paused.isPlaying?.()).toBe(false);
	});
});
