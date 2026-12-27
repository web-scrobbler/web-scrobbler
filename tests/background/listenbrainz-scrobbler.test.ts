import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import webextensionPolyfill from '#/mocks/webextension-polyfill';
webextensionPolyfill.reset();
import ListenBrainzScrobbler from '@/core/scrobbler/listenbrainz/listenbrainz-scrobbler';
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

describe('ListenBrainz submit URL', () => {
	beforeEach(() => {
		fetchMock.mockReset();
		fetchMock.mockResolvedValue({
			status: 200,
			json: () => Promise.resolve({ status: 'ok' }),
		});
		vi.stubGlobal('fetch', fetchMock);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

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

	it('should add the endpoint to a server without a path', async () => {
		expect(await getRequestUrl('http://192.168.1.57:9078')).toBe(
			'http://192.168.1.57:9078/1/submit-listens',
		);
	});

	it.each([
		'https://koito.example.com/apis/listenbrainz/1/submit-listens',
		'http://192.168.1.57:9078/api/listenbrainz/my-source',
	])('should use the endpoint %s as is', async (userApiUrl) => {
		expect(await getRequestUrl(userApiUrl)).toBe(userApiUrl);
	});
});
