import { beforeAll, describe, expect, it } from 'vitest';

interface ConnectorSelectors {
	artistSelector: string[];
	trackSelector: string[];
}

describe('Emby connector selectors', () => {
	let connector: ConnectorSelectors;

	beforeAll(async () => {
		// The connector script assigns to a `Connector` global and does not
		// touch the DOM at load time, so the selector arrays can be inspected.
		const g = globalThis as unknown as { Connector: ConnectorSelectors };
		g.Connector = { artistSelector: [], trackSelector: [] };
		await import('@/connectors/emby');
		connector = g.Connector;
	});

	it('reads the artist from the second .textItems block', () => {
		expect(connector.artistSelector).toContain(
			'.nowPlayingBarText > .textItems:nth-child(2) .textItem',
		);
	});

	it('reads the track from the first .textItems block first', () => {
		expect(connector.trackSelector[0]).toBe(
			'.nowPlayingBarText > .textItems:first-child .textItem',
		);
	});
});
