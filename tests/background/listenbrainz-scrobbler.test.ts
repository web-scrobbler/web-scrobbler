import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import webextensionPolyfill from '#/mocks/webextension-polyfill';
webextensionPolyfill.reset();
import ListenBrainzScrobbler from '@/core/scrobbler/listenbrainz/listenbrainz-scrobbler';
import type { BaseSong } from '@/core/object/song';
import type { ListenBrainzParams } from '@/core/scrobbler/listenbrainz/listenbrainz.types';

vi.mock('@/util/communication', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/util/communication')>()),
	setupBackgroundListeners: vi.fn(),
}));

const fetchMock = vi.fn();

async function getRequestUrl(userApiUrl: string) {
	const scrobbler = new ListenBrainzScrobbler();
	scrobbler.userApiUrl = userApiUrl;
	await scrobbler.sendScrobbleRequest({} as ListenBrainzParams, 'token');
	expect(fetchMock).toHaveBeenCalledOnce();
	return fetchMock.mock.calls[0][0] as string;
}

async function loveTrack(userApiUrl: string) {
	const scrobbler = new ListenBrainzScrobbler();
	scrobbler.userApiUrl = userApiUrl;
	scrobbler.userToken = 'token';
	await scrobbler.toggleLove(
		{ getArtist: () => 'Artist', getTrack: () => 'Track' } as BaseSong,
		true,
	);
	return fetchMock.mock.calls.map(([url]) => url as string);
}

beforeEach(() => {
	fetchMock.mockReset();
	fetchMock.mockResolvedValue({
		status: 200,
		json: () => Promise.resolve({ status: 'ok', recording_mbid: 'mbid' }),
	});
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('ListenBrainz love', () => {
	it.each([
		['', 'https://api.listenbrainz.org/1'],
		['http://192.168.1.57:9078', 'http://192.168.1.57:9078/1'],
		[
			'https://koito.example.com/apis/listenbrainz',
			'https://koito.example.com/apis/listenbrainz/1',
		],
		[
			'https://koito.example.com/apis/listenbrainz/1/submit-listens',
			'https://koito.example.com/apis/listenbrainz/1',
		],
	])('should use the API of the server %s', async (userApiUrl, apiRoot) => {
		expect(await loveTrack(userApiUrl)).toEqual([
			`${apiRoot}/metadata/lookup?recording_name=Track&artist_name=Artist`,
			`${apiRoot}/feedback/recording-feedback`,
		]);
	});

	it.each([
		'http://192.168.1.57:9078/api/listenbrainz/my-source',
		'localhost:9078',
		'192.168.1.57:9078',
	])('should send nothing for the URL %s', async (userApiUrl) => {
		expect(await loveTrack(userApiUrl)).toEqual([]);
	});
});

describe('ListenBrainz submit URL', () => {
	it('should be the ListenBrainz endpoint without a user-defined URL', async () => {
		expect(await getRequestUrl('')).toBe(
			'https://api.listenbrainz.org/1/submit-listens',
		);
	});

	it.each([
		'https://koito.example.com/apis/listenbrainz',
		'https://koito.example.com/apis/listenbrainz/',
		'https://koito.example.com/apis/listenbrainz/1',
		'https://koito.example.com/apis/listenbrainz/1/',
	])('should add the endpoint to the API URL %s', async (userApiUrl) => {
		expect(await getRequestUrl(userApiUrl)).toBe(
			'https://koito.example.com/apis/listenbrainz/1/submit-listens',
		);
	});

	it.each(['http://192.168.1.57:9078', ' http://192.168.1.57:9078/ '])(
		'should add the endpoint to a server without a path %s',
		async (userApiUrl) => {
			expect(await getRequestUrl(userApiUrl)).toBe(
				'http://192.168.1.57:9078/1/submit-listens',
			);
		},
	);

	it.each([
		'https://koito.example.com/apis/listenbrainz/1/submit-listens',
		'http://192.168.1.57:9078/api/listenbrainz/my-source',
		'http://192.168.1.57:9078/api/my-source?key=value',
	])('should use the endpoint %s as is', async (userApiUrl) => {
		expect(await getRequestUrl(userApiUrl)).toBe(userApiUrl);
	});

	it.each([
		'https://example.com/1?key=value',
		'https://example.com/1/submit-listens?key=value#fragment',
	])('should drop the query from the API URL %s', async (userApiUrl) => {
		expect(await getRequestUrl(userApiUrl)).toBe(
			'https://example.com/1/submit-listens',
		);
	});
});
