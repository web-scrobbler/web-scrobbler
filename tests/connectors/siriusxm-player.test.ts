import '#/mocks/webextension-polyfill';

import { afterEach, describe, expect, it, vi } from 'vitest';
import * as MetadataFilter from '@web-scrobbler/metadata-filter';
import BaseConnector from '@/core/content/connector';
import * as ContentUtil from '@/core/content/util';

describe('SiriusXM connector', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	async function getArtistTrack(
		pageText: string | null,
		metadata: { title: string; artist: string } | null,
	) {
		const connector = new BaseConnector({
			label: 'SiriusXM',
			js: 'siriusxm-player.js',
			id: 'siriusxm-player',
			matches: [],
		});
		vi.stubGlobal('Connector', connector);
		vi.stubGlobal('MetadataFilter', MetadataFilter);
		vi.stubGlobal('Util', ContentUtil);
		vi.stubGlobal('navigator', { mediaSession: { metadata } });
		vi.stubGlobal('document', {
			querySelectorAll: () =>
				pageText === null ? [] : [{ innerText: pageText }],
		});

		await import('@/connectors/siriusxm-player');

		return connector.getArtistTrack();
	}

	const text = 'Chicago - Saturday In The Park';
	const expected = { artist: 'Chicago', track: 'Saturday In The Park' };

	it.each([
		['is missing while the window is hidden', null],
		['is empty while the window is hidden', ''],
		['is there twice while a long title scrolls', `${text}\n${text}`],
	])('finds the track when the page text %s', async (_, pageText) => {
		expect(
			await getArtistTrack(pageText, {
				title: 'Supermarket',
				artist: text,
			}),
		).toEqual(expected);
	});

	it.each([
		['is not set', null],
		['has no track', { title: '1 PM-3 PM', artist: 'Morning: The Show' }],
	])('uses the page text when the media session %s', async (_, metadata) => {
		expect(await getArtistTrack(text, metadata)).toEqual(expected);
	});

	it('finds no track when both are empty', async () => {
		expect(await getArtistTrack(null, null)).toEqual({
			artist: null,
			track: null,
		});
	});
});
