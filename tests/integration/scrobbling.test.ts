/**
 * Runs the real controller, background dispatch, scrobble service, scrobblers
 * and scrobble cache together. Only the player state, message passing, the
 * metadata pipeline and the network are faked.
 */
import webextension from '#/mocks/webextension-polyfill';

import { expect, it, describe, vi, beforeEach, afterEach } from 'vitest';
import type Song from '@/core/object/song';
import type { CloneableSong } from '@/core/object/song';
import type * as UtilBrowser from '@/util/util-browser';

type Message = {
	type: string;
	payload: {
		song: CloneableSong;
		songs: CloneableSong[];
		currentlyPlaying: boolean;
	};
};

const mocks = vi.hoisted(() => ({
	sendContentMessage: vi.fn<(message: Message) => Promise<unknown>>(),
}));

vi.mock('@/util/communication', () => ({
	contentListener: (listener: unknown) => listener,
	setupContentListeners: vi.fn(),
	sendContentMessage: mocks.sendContentMessage,
	backgroundListener: (listener: unknown) => listener,
	setupBackgroundListeners: vi.fn(),
}));

vi.mock('@/util/notifications', () => ({
	showNativeScrobblerWarning: vi.fn(),
}));

vi.mock('@/util/util-browser', async (importOriginal) => ({
	...(await importOriginal<typeof UtilBrowser>()),
	getExtensionVersion: () => '0.0.0',
}));

vi.mock('@/core/object/pipeline/pipeline', () => ({
	default: class Pipeline {
		process(song: Song) {
			song.flags.finishedProcessing = true;
			song.flags.isValid = true;
			return Promise.resolve(true);
		}
	},
}));

import browser from 'webextension-polyfill';
import * as background from '@/core/background/scrobble';
import * as ContentUtil from '@/core/content/util';
import ClonedSong from '@/core/object/cloned-song';
import Controller from '@/core/object/controller/controller';
import * as ControllerMode from '@/core/object/controller/controller-mode';
import scrobbleService from '@/core/object/scrobble-service';
import { ServiceCallResult } from '@/core/object/service-call-result';
import scrobbleCache from '@/core/storage/scrobble-cache';
import { ScrobbleStatus } from '@/core/storage/wrapper';
import type BaseConnector from '@/core/content/connector';
import type { State } from '@/core/types';

vi.stubGlobal('Util', ContentUtil);
vi.stubGlobal('window', {
	setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
});
vi.stubGlobal('document', { querySelector: () => null });

const CONNECTOR = {
	meta: { label: 'Dummy', js: 'dummy', matches: ['dummy'], id: 'dummy' },
} as unknown as BaseConnector;

const PLAYING: State = {
	artist: 'No Doubt',
	track: 'Bathwater',
	duration: 200,
	isPlaying: true,
};

type Service = 'Last.fm' | 'ListenBrainz';

/**
 * How a service answers requests:
 * - ok: accepted
 * - ignored: accepted, but the scrobble is ignored (Last.fm only)
 * - error: a response reporting an error
 */
type Reply = 'ok' | 'ignored' | 'error';

const HOSTS: Record<string, Service> = {
	'ws.audioscrobbler.com': 'Last.fm',
	'api.listenbrainz.org': 'ListenBrainz',
};

const SESSIONS = {
	'Last.fm': { LastFM: { sessionID: 'key', sessionName: 'user' } },
	ListenBrainz: {
		ListenBrainz: { sessionID: 'token', sessionName: 'user' },
	},
};

function respond(service: Service, reply: Reply): Response {
	const json = (body: unknown, status = 200) =>
		new Response(JSON.stringify(body), { status });

	if (service === 'ListenBrainz') {
		return json({ status: reply === 'ok' ? 'ok' : 'error' });
	}

	if (reply === 'error') {
		return json({ error: 11 });
	}
	return json({
		scrobbles: {
			'@attr': { ignored: reply === 'ignored' ? 1 : 0 },
			scrobble: { ignoredMessage: { code: '1' } },
		},
	});
}

async function settle() {
	for (let i = 0; i < 20; i++) {
		await vi.advanceTimersByTimeAsync(0);
	}
}

/**
 * Play a track past its scrobble point with the given services signed in.
 */
async function playTrack(services: Partial<Record<Service, Reply>>) {
	for (const service of Object.keys(services) as Service[]) {
		// Copied: signing out deletes from the stored object
		await browser.storage.local.set(structuredClone(SESSIONS[service]));
	}

	const requests: Service[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string) => {
			const service = HOSTS[new URL(url).host];
			requests.push(service);
			return respond(service, services[service]!);
		}),
	);

	const errors: string[] = [];
	const dispatch = ({ type, payload }: Message) => {
		switch (type) {
			case 'setNowPlaying':
				return background.sendNowPlaying(
					new ClonedSong(payload.song, 1),
				);
			case 'scrobble':
				return background.scrobble(
					payload.songs.map((song) => new ClonedSong(song, 1)),
					payload.currentlyPlaying,
				);
			default:
				return Promise.resolve([ServiceCallResult.RESULT_OK]);
		}
	};
	mocks.sendContentMessage.mockImplementation((message) =>
		dispatch(message).catch((error: Error) => {
			// The controller does not handle a failed message, so it just stops
			errors.push(`${message.type}: ${error.message}`);
			return new Promise(() => undefined);
		}),
	);

	const controller = new Controller(CONNECTOR, true);
	await settle();
	controller.onStateChanged(PLAYING);
	await settle();
	await vi.advanceTimersByTimeAsync(100_000);
	await settle();

	const cache = (await scrobbleCache.getScrobbleCacheStorage()) ?? [];

	return {
		mode: controller.getMode(),
		cached: cache.map((entry) => entry.status),
		requests,
		errors,
	};
}

describe('scrobbling a track', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		webextension.reset();
		for (const scrobbler of [...scrobbleService['boundScrobblers']]) {
			scrobbleService.unbindScrobbler(scrobbler);
		}
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('sends now playing and the scrobble to the signed in service', async () => {
		const run = await playTrack({ 'Last.fm': 'ok' });

		expect(run).toEqual({
			mode: ControllerMode.Scrobbled,
			cached: [ScrobbleStatus.SUCCESSFUL],
			requests: ['Last.fm', 'Last.fm'],
			errors: [],
		});
	});

	it('scrobbles to every signed in service', async () => {
		const run = await playTrack({ 'Last.fm': 'ok', ListenBrainz: 'ok' });

		expect(run.mode).toBe(ControllerMode.Scrobbled);
		expect(run.cached).toEqual([ScrobbleStatus.SUCCESSFUL]);
		expect(run.requests.sort()).toEqual([
			'Last.fm',
			'Last.fm',
			'ListenBrainz',
			'ListenBrainz',
		]);
	});

	it('shows an ignored scrobble', async () => {
		const run = await playTrack({ 'Last.fm': 'ignored' });

		expect(run.mode).toBe(ControllerMode.Ignored);
		expect(run.cached).toEqual([ScrobbleStatus.IGNORED]);
	});

	it('records an error when the second service reports one', async () => {
		const run = await playTrack({ 'Last.fm': 'ok', ListenBrainz: 'error' });

		expect(run.mode).toBe(ControllerMode.Scrobbled);
		expect(run.cached).toEqual([ScrobbleStatus.ERROR]);
	});

	it('keeps the scrobble for a retry when no service is signed in', async () => {
		const run = await playTrack({});

		expect(run).toEqual({
			mode: ControllerMode.Err,
			cached: [ScrobbleStatus.ERROR],
			requests: [],
			errors: [],
		});
	});
});
