import '#/mocks/webextension-polyfill';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as MetadataFilter from '@web-scrobbler/metadata-filter';
import BaseConnector from '@/core/content/connector';
import type { State } from '@/core/types';

/**
 * Create a connector that reports the given track info, then return
 * the filtered state it passes to the controller.
 *
 * @param trackInfo - Track info returned by the connector
 * @param filter - Connector filter, if any
 * @returns State received by the controller
 */
function getFilteredState(
	trackInfo: State,
	filter?: MetadataFilter.MetadataFilter,
): State {
	const connector = new BaseConnector({
		id: 'dummy',
		label: 'Dummy',
		js: 'dummy.js',
		matches: ['*://example.com/*'],
	});
	connector.getTrackInfo = () => trackInfo;
	connector.getUniqueID = () => 'dummy-id';
	if (filter) {
		connector.applyFilter(filter);
	}

	const states: State[] = [];
	connector.controllerCallback = (state) => states.push({ ...state });
	connector.onStateChanged();

	return states[states.length - 1];
}

describe('BaseConnector default filter', () => {
	beforeAll(() => {
		vi.useFakeTimers({ now: Date.now() });
		vi.stubGlobal('document', {
			location: { href: 'https://example.com/' },
		});
	});

	afterAll(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('trims whitespace', () => {
		const state = getFilteredState({
			artist: '  Daft Punk ',
			track: '\tAround the World\n',
		});

		expect(state.artist).toBe('Daft Punk');
		expect(state.track).toBe('Around the World');
	});

	it('trims invisible characters around track info', () => {
		const state = getFilteredState({
			artist: '\u200bDaft Punk\u200e',
			track: 'Around the World\u2060',
			album: '\ufeffHomework',
			albumArtist: '\u2066Daft Punk\u2069',
		});

		expect(state.artist).toBe('Daft Punk');
		expect(state.track).toBe('Around the World');
		expect(state.album).toBe('Homework');
		expect(state.albumArtist).toBe('Daft Punk');
	});

	it('treats a track made only of invisible characters as missing', () => {
		for (const track of ['\u200e', '\u200b', '\u2060', '\u3164']) {
			const state = getFilteredState({ artist: '¿?', track });

			expect(state.artist).toBe('¿?');
			expect(state.track).toBeNull();
		}
	});

	it('trims invisible characters after connector filters', () => {
		const state = getFilteredState(
			{
				artist: 'Daft Punk',
				track: 'Around the World (Official Video)\u200b',
			},
			MetadataFilter.createYouTubeFilter(),
		);

		expect(state.track).toBe('Around the World');
	});
});
