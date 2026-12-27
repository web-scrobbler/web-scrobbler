import '#/mocks/webextension-polyfill';

import { expect, it, describe, vi, beforeEach, afterEach } from 'vitest';
import Song from '@/core/object/song';

const mocks = vi.hoisted(() => ({
	sendContentMessage:
		vi.fn<
			(message: { type: string; payload?: unknown }) => Promise<unknown>
		>(),
	getOption: vi.fn(),
	pipelineProcess: vi.fn<(song: Song) => Promise<boolean>>(),
	shouldScrobbleChannel: vi.fn<() => Promise<boolean>>(),
}));

vi.mock('@/util/communication', () => ({
	contentListener: (listener: unknown) => listener,
	setupContentListeners: vi.fn(),
	sendContentMessage: mocks.sendContentMessage,
}));

vi.mock('@/core/storage/options', async (importOriginal) => {
	const mod = await importOriginal<typeof import('@/core/storage/options')>();
	return {
		...mod,
		getOption: mocks.getOption,
		setConnectorEnabled: vi.fn(),
	};
});

vi.mock('@/core/storage/browser-storage', async (importOriginal) => {
	const mod =
		await importOriginal<typeof import('@/core/storage/browser-storage')>();
	return {
		...mod,
		getStorage: () => {
			const store: Record<string, unknown> = {};
			return {
				get: vi.fn(() => Promise.resolve(store)),
				set: vi.fn((data: Record<string, unknown>) => {
					Object.assign(store, data);
					return Promise.resolve();
				}),
				update: vi.fn((data: Record<string, unknown>) => {
					Object.assign(store, data);
					return Promise.resolve();
				}),
				debugLog: vi.fn().mockResolvedValue(undefined),
				clear: vi.fn(() => {
					for (const key in store) {
						delete store[key];
					}
					return Promise.resolve();
				}),
			};
		},
	};
});

vi.mock('@/core/storage/saved-edits', () => ({
	default: {
		saveSongInfo: vi.fn().mockResolvedValue(undefined),
		removeSongInfo: vi.fn().mockResolvedValue(undefined),
	},
}));

vi.mock('@/core/storage/scrobble-cache', () => ({
	default: {
		pushScrobble: vi.fn().mockResolvedValue(1),
		deleteScrobbles: vi.fn().mockResolvedValue(undefined),
	},
}));

vi.mock('@/core/storage/blocklist', () => ({
	default: class Blocklist {
		addToBlocklist = vi.fn().mockResolvedValue(undefined);
		removeFromBlocklist = vi.fn().mockResolvedValue(undefined);
		shouldScrobbleChannel = mocks.shouldScrobbleChannel;
	},
}));

vi.mock('@/core/object/pipeline/pipeline', () => ({
	default: class Pipeline {
		process = mocks.pipelineProcess;
	},
}));

vi.mock('@/core/content/util', () => ({
	debugLog: vi.fn(),
	getInfoBoxText: vi.fn(() => ''),
}));

import Controller from '@/core/object/controller/controller';
import * as ControllerMode from '@/core/object/controller/controller-mode';
import * as Options from '@/core/storage/options';
import * as ContentUtil from '@/core/content/util';
import scrobbleCache from '@/core/storage/scrobble-cache';
import { ServiceCallResult } from '@/core/object/service-call-result';
import { ScrobbleStatus } from '@/core/storage/wrapper';
import { setupContentListeners } from '@/util/communication';
import type BaseConnector from '@/core/content/connector';
import type Pipeline from '@/core/object/pipeline/pipeline';
import type { State } from '@/core/types';

/**
 * Content script code calls Util.* as a global; main.ts assigns it at
 * runtime, tests assign the mocked module instead.
 */
vi.stubGlobal('Util', ContentUtil);
vi.stubGlobal('window', {
	setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
});
vi.stubGlobal('document', { querySelector: () => null });

const CONNECTOR = {
	meta: {
		label: 'Dummy label',
		js: 'Dummy js',
		matches: ['Dummy match'],
		id: 'Dummy id',
	},
} as unknown as BaseConnector;

const SONG_STATE: State = {
	artist: 'No Doubt',
	track: 'Bathwater',
	album: 'Return of Saturn',
	duration: 200,
	isPlaying: true,
};

const NEW_SONG_STATE: State = {
	artist: 'A Perfect Circle',
	track: 'Judith',
	album: 'Mer de Noms',
	duration: 400,
	isPlaying: true,
};

const PODCAST_STATE: State = {
	artist: 'Podcast Network',
	track: 'Episode 10',
	duration: 1800,
	isPodcast: true,
	isPlaying: true,
};

function defaultSendContentMessage(message: { type: string }) {
	switch (message.type) {
		case 'getTabId':
			return Promise.resolve(1);
		case 'scrobble':
			return Promise.resolve([[ServiceCallResult.RESULT_OK]]);
		default:
			return Promise.resolve([ServiceCallResult.RESULT_OK]);
	}
}

function stubOptions(overrides: Record<string, unknown>) {
	mocks.getOption.mockImplementation((name: string) => {
		if (name in overrides) {
			return Promise.resolve(overrides[name]);
		}
		if (name === Options.SCROBBLE_PODCASTS) {
			return Promise.resolve(true);
		}
		return Promise.resolve(undefined);
	});
}

/**
 * Flush the microtask chains spawned by fire-and-forget async calls.
 */
async function settle() {
	for (let i = 0; i < 10; i++) {
		await vi.advanceTimersByTimeAsync(0);
	}
}

async function createController(isEnabled = true) {
	const controller = new Controller(CONNECTOR, isEnabled);
	await settle();
	mocks.sendContentMessage.mockClear();
	return controller;
}

function sentMessages(type: string) {
	return mocks.sendContentMessage.mock.calls.filter(
		([message]) => message.type === type,
	);
}

function markValid(song: Song) {
	song.flags.finishedProcessing = true;
	song.flags.isValid = true;
	return true;
}

function markUnrecognized(song: Song) {
	song.flags.finishedProcessing = true;
	return Promise.resolve(true);
}

interface Deferred<T> {
	promise: Promise<T>;
	resolve: (value: T) => void;
}

// not Promise.withResolvers: the project targets the ES2022 lib
function deferred<T>(): Deferred<T> {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
}

/**
 * Make every message of the given type wait for a manual reply.
 */
function holdMessages(type: string) {
	const replies: Deferred<unknown>[] = [];
	mocks.sendContentMessage.mockImplementation((message) => {
		if (message.type !== type) {
			return defaultSendContentMessage(message);
		}
		const reply = deferred<unknown>();
		replies.push(reply);
		return reply.promise;
	});
	return replies;
}

/**
 * Make the next blocklist lookup, and so `shouldScrobble`, wait.
 */
function holdBlocklistCheck() {
	const check = deferred<boolean>();
	mocks.shouldScrobbleChannel.mockReturnValueOnce(check.promise);
	return check;
}

interface EditStateListener {
	type: string;
	fn: (isEditing: boolean) => void;
}

function setEditState(isEditing: boolean) {
	// the mocked `contentListener` passes listeners through unchanged
	const listeners = vi
		.mocked(setupContentListeners)
		.mock.calls.at(-1) as unknown as EditStateListener[];
	listeners.find((item) => item.type === 'setEditState')?.fn(isEditing);
}

describe('onStateChanged', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		stubOptions({});
		mocks.sendContentMessage.mockImplementation(defaultSendContentMessage);
		mocks.pipelineProcess.mockImplementation(async (song: Song) =>
			markValid(song),
		);
		mocks.shouldScrobbleChannel.mockResolvedValue(true);
		vi.mocked(scrobbleCache.pushScrobble).mockClear().mockResolvedValue(1);
		vi.mocked(scrobbleCache.deleteScrobbles).mockClear();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('does nothing when the controller is disabled', async () => {
		const controller = await createController(false);

		controller.onStateChanged(SONG_STATE);
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Disabled);
		expect(controller.getCurrentSong()).toBeNull();
		expect(sentMessages('setNowPlaying')).toHaveLength(0);
	});

	it('marks a new playing song as now playing', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Playing);
		expect(controller.getCurrentSong()?.parsed.track).toBe('Bathwater');
		expect(sentMessages('setNowPlaying')).toHaveLength(1);
		expect(sentMessages('showNowPlaying')).toHaveLength(1);
	});

	it('resets when the connector sends an empty state', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		controller.onStateChanged({ isPlaying: false });
		await settle();

		expect(controller.getCurrentSong()).toBeNull();
		expect(controller.getMode()).toBe(ControllerMode.Base);
		expect(sentMessages('clearNowPlaying')).toHaveLength(1);
	});

	it('creates a song from a playing state that lacks an artist', async () => {
		const controller = await createController();

		controller.onStateChanged({
			track: 'Bathwater',
			duration: 200,
			isPlaying: true,
		});
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Playing);
		expect(controller.getCurrentSong()?.parsed.track).toBe('Bathwater');
		expect(controller.getCurrentSong()?.parsed.artist).toBeNull();
		expect(sentMessages('setNowPlaying')).toHaveLength(1);
	});

	it('keeps the current song when a partial update drops artist and track', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		controller.onStateChanged({
			uniqueID: 'some-id',
			duration: 200,
			isPlaying: true,
		});
		await settle();

		expect(controller.getCurrentSong()?.parsed.track).toBe('Bathwater');
		expect(controller.getMode()).toBe(ControllerMode.Playing);
		expect(sentMessages('setNowPlaying')).toHaveLength(1);
		expect(sentMessages('clearNowPlaying')).toHaveLength(0);
	});

	it('drops the previous song when the track changes', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		controller.onStateChanged(NEW_SONG_STATE);
		await settle();

		expect(sentMessages('clearNowPlaying')).toHaveLength(1);
		expect(controller.getCurrentSong()?.parsed.track).toBe('Judith');
		expect(controller.getMode()).toBe(ControllerMode.Playing);
		expect(sentMessages('showNowPlaying')).toHaveLength(2);
	});

	it('pauses and resumes and scrobbles only after played time', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		// 20s of the 100s needed to scrobble elapse
		await vi.advanceTimersByTimeAsync(20_000);

		controller.onStateChanged({
			...SONG_STATE,
			isPlaying: false,
			currentTime: 20,
		});
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Paused);
		expect(sentMessages('setPaused')).toHaveLength(1);

		// paused wall time must not count towards the scrobble point
		await vi.advanceTimersByTimeAsync(60_000);
		expect(sentMessages('scrobble')).toHaveLength(0);

		controller.onStateChanged({
			...SONG_STATE,
			isPlaying: true,
			currentTime: 20,
		});
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Playing);

		// 80s of playback remain until the scrobble point (50% of 200s)
		await vi.advanceTimersByTimeAsync(80_000);
		await settle();

		expect(sentMessages('scrobble')).toHaveLength(1);
		expect(controller.getMode()).toBe(ControllerMode.Scrobbled);
	});

	it('does not pause when isPlaying is undefined', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		controller.onStateChanged({
			...SONG_STATE,
			isPlaying: undefined,
			currentTime: 30,
		});
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Playing);
		expect(sentMessages('setPaused')).toHaveLength(0);
	});

	it('disallows scrobbling when the connector reports a disallowed reason', async () => {
		const controller = await createController();

		controller.onStateChanged({
			...SONG_STATE,
			scrobblingDisallowedReason: 'IsAd',
		});
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Disallowed);
		expect(sentMessages('setNowPlaying')).toHaveLength(0);
	});

	it('resumes now playing when a disallowed reason clears mid-song', async () => {
		const controller = await createController();

		controller.onStateChanged({
			...SONG_STATE,
			scrobblingDisallowedReason: 'IsAd',
		});
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Disallowed);

		controller.onStateChanged({
			...SONG_STATE,
			scrobblingDisallowedReason: null,
		});
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Playing);
		expect(sentMessages('setNowPlaying')).toHaveLength(1);
	});

	it('caches an unrecognized song instead of scrobbling it', async () => {
		mocks.pipelineProcess.mockImplementation(async (song: Song) => {
			song.flags.finishedProcessing = true;
			return true;
		});
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Unknown);
		expect(sentMessages('showSongNotRecognized')).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(150_000);
		await settle();

		expect(sentMessages('scrobble')).toHaveLength(0);
		expect(scrobbleCache.pushScrobble).toHaveBeenCalledWith(
			expect.objectContaining({ status: ScrobbleStatus.INVALID }),
		);
	});

	it('keeps the cache entry of an unrecognized song when the next song scrobbles', async () => {
		mocks.pipelineProcess.mockImplementationOnce(async (song: Song) => {
			song.flags.finishedProcessing = true;
			return true;
		});
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();
		await vi.advanceTimersByTimeAsync(150_000);
		await settle();

		expect(scrobbleCache.pushScrobble).toHaveBeenCalledTimes(1);

		controller.onStateChanged(NEW_SONG_STATE);
		await settle();
		await vi.advanceTimersByTimeAsync(250_000);
		await settle();

		expect(sentMessages('scrobble')).toHaveLength(1);
		expect(scrobbleCache.deleteScrobbles).not.toHaveBeenCalled();
	});

	it('removes the cache entry once the same song scrobbles after a correction', async () => {
		mocks.pipelineProcess.mockImplementationOnce(async (song: Song) => {
			song.flags.finishedProcessing = true;
			return true;
		});
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();
		await vi.advanceTimersByTimeAsync(100_000);
		await settle();

		await controller.setUserSongData({
			artist: 'No Doubt',
			track: 'Bathwater',
			album: null,
			albumArtist: null,
		});
		await settle();
		await vi.advanceTimersByTimeAsync(100_000);
		await settle();

		expect(sentMessages('scrobble')).toHaveLength(1);
		expect(scrobbleCache.deleteScrobbles).toHaveBeenCalledWith([1]);
	});

	it('skips podcasts when podcast scrobbling is off', async () => {
		stubOptions({ [Options.SCROBBLE_PODCASTS]: false });
		const controller = await createController();

		controller.onStateChanged(PODCAST_STATE);
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Skipped);
		expect(sentMessages('setNowPlaying')).toHaveLength(0);
	});

	it('reprocesses a replayed song without a now playing notification', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();

		// 100s scrobble point, 200s replay detection
		await vi.advanceTimersByTimeAsync(201_000);
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Scrobbled);

		mocks.sendContentMessage.mockClear();
		controller.onStateChanged({ ...SONG_STATE, currentTime: 0 });
		await settle();

		expect(sentMessages('setNowPlaying')).toHaveLength(1);
		expect(sentMessages('showNowPlaying')).toHaveLength(0);
	});

	it('ignores connector updates for a skipped song', async () => {
		const controller = await createController();

		controller.onStateChanged(SONG_STATE);
		await settle();
		mocks.sendContentMessage.mockClear();

		controller.skipCurrentSong();
		expect(controller.getMode()).toBe(ControllerMode.Skipped);

		controller.onStateChanged({ ...SONG_STATE, isPlaying: false });
		await settle();

		expect(controller.getMode()).toBe(ControllerMode.Skipped);
		expect(sentMessages('setPaused')).toHaveLength(0);
	});

	describe('when the song changes while work is in flight', () => {
		async function change(controller: Controller, state: State) {
			controller.onStateChanged(state);
			await settle();
		}

		it('does not mark the new song as scrobbled by a late scrobble reply', async () => {
			const replies = holdMessages('scrobble');
			const controller = await createController();
			await change(controller, SONG_STATE);
			await vi.advanceTimersByTimeAsync(100_000);

			await change(controller, NEW_SONG_STATE);
			replies[0].resolve([[ServiceCallResult.RESULT_OK]]);
			await settle();

			expect(controller.getMode()).toBe(ControllerMode.Playing);
			expect(controller.getCurrentSong()?.flags.isScrobbled).toBe(false);
		});

		it('survives a reset while a scrobble is in flight', async () => {
			const replies = holdMessages('scrobble');
			const controller = await createController();
			await change(controller, SONG_STATE);
			await vi.advanceTimersByTimeAsync(100_000);

			await change(controller, { isPlaying: false });
			replies[0].resolve([[ServiceCallResult.RESULT_OK]]);
			await settle();

			expect(controller.getMode()).toBe(ControllerMode.Base);
		});

		it('scrobbles the previous song when the song changes during an edit', async () => {
			const controller = await createController();
			await change(controller, SONG_STATE);
			await vi.advanceTimersByTimeAsync(99_000);
			setEditState(true);
			await vi.advanceTimersByTimeAsync(2_000);

			await change(controller, NEW_SONG_STATE);
			setEditState(false);
			await settle();

			expect(sentMessages('scrobble')).toHaveLength(1);
			expect(sentMessages('scrobble')[0][0]).toMatchObject({
				payload: { songs: [{ parsed: { track: 'Bathwater' } }] },
			});
		});

		it('sends nothing if the connector is disabled during an edit', async () => {
			const controller = await createController();
			await change(controller, SONG_STATE);
			await vi.advanceTimersByTimeAsync(99_000);
			setEditState(true);
			await vi.advanceTimersByTimeAsync(2_000);

			controller.setEnabled(false);
			setEditState(false);
			await settle();

			expect(sentMessages('scrobble')).toHaveLength(0);
		});

		it('does not love the new song after a late option read', async () => {
			const controller = await createController();
			await change(controller, SONG_STATE);
			await controller.onLoveChanged(false); // first definitive state
			await controller.onLoveChanged(false);
			const option = deferred<boolean>();
			stubOptions({ [Options.AUTO_TOGGLE_LOVE]: option.promise });
			const changed = controller.onLoveChanged(true);

			await change(controller, NEW_SONG_STATE);
			option.resolve(true);
			await changed;

			expect(sentMessages('toggleLove')).toHaveLength(0);
		});

		it('does not revert the new song when a late love request fails', async () => {
			const reply = deferred<void>();
			mocks.sendContentMessage.mockImplementation(async (message) => {
				if (message.type !== 'toggleLove') {
					return defaultSendContentMessage(message);
				}
				await reply.promise;
				throw new Error('request failed');
			});
			const controller = await createController();
			await change(controller, SONG_STATE);
			const toggled = controller.toggleLove(true, false);

			await change(controller, NEW_SONG_STATE);
			controller.getCurrentSong()?.setLoveStatus(true, true);
			reply.resolve();
			await toggled;

			expect(controller.getCurrentSong()?.metadata.userloved).toBe(true);
		});

		it('ignores a late now playing reply for the previous song', async () => {
			const replies = holdMessages('setNowPlaying');
			const controller = await createController();
			await change(controller, SONG_STATE);
			await change(controller, NEW_SONG_STATE);

			replies[0].resolve([ServiceCallResult.RESULT_OK]);
			await settle();

			expect(controller.getMode()).toBe(ControllerMode.Loading);
			expect(sentMessages('showNowPlaying')).toHaveLength(0);
		});

		it('does not process the new song twice after a change during the first check', async () => {
			const check = holdBlocklistCheck();
			const controller = await createController();
			mocks.pipelineProcess.mockClear();
			await change(controller, SONG_STATE);

			await change(controller, NEW_SONG_STATE);
			check.resolve(true);
			await settle();

			expect(mocks.pipelineProcess).toHaveBeenCalledTimes(1);
		});

		it('survives a reset while timers are being updated', async () => {
			const percent = deferred<number | undefined>();
			stubOptions({ [Options.SCROBBLE_PERCENT]: percent.promise });
			const controller = await createController();
			await change(controller, SONG_STATE);

			await change(controller, { isPlaying: false });
			percent.resolve(undefined);
			await settle();

			expect(controller.getMode()).toBe(ControllerMode.Base);
		});

		it('does not apply the previous song duration or status to the new song', async () => {
			const percent = deferred<number | undefined>();
			stubOptions({ [Options.SCROBBLE_PERCENT]: percent.promise });
			const controller = await createController();
			await change(controller, SONG_STATE);

			stubOptions({});
			await change(controller, NEW_SONG_STATE);
			percent.resolve(undefined);
			await settle();

			// the old song would scrobble at 100s, the new one at 200s
			await vi.advanceTimersByTimeAsync(150_000);
			expect(sentMessages('scrobble')).toHaveLength(0);
			expect(sentMessages('setNowPlaying')).toHaveLength(1);
		});

		it('ignores a stale processing run for a restart of the same song', async () => {
			const run = deferred<void>();
			mocks.pipelineProcess
				.mockImplementationOnce(async (song: Song) => {
					await run.promise;
					return markValid(song);
				})
				.mockReturnValueOnce(deferred<boolean>().promise);
			const controller = await createController();
			await change(controller, SONG_STATE);
			await change(controller, { isPlaying: false });
			await change(controller, SONG_STATE);

			run.resolve();
			await settle();

			expect(controller.getMode()).toBe(ControllerMode.Loading);
			expect(sentMessages('showSongNotRecognized')).toHaveLength(0);
		});

		it('scrobbles the previous song after a change during the scrobble check', async () => {
			const controller = await createController();
			await change(controller, SONG_STATE);
			const check = holdBlocklistCheck();
			await vi.advanceTimersByTimeAsync(100_000);

			await change(controller, NEW_SONG_STATE);
			check.resolve(true);
			await settle();

			expect(scrobbleCache.pushScrobble).not.toHaveBeenCalled();
			expect(sentMessages('scrobble')).toHaveLength(1);
			expect(sentMessages('scrobble')[0][0]).toMatchObject({
				payload: { songs: [{ parsed: { track: 'Bathwater' } }] },
			});
		});

		it('does not hand a late failed scrobble cache entry to the new song', async () => {
			mocks.pipelineProcess.mockImplementationOnce(markUnrecognized);
			const cacheId = deferred<number>();
			vi.mocked(scrobbleCache.pushScrobble).mockReturnValueOnce(
				cacheId.promise,
			);
			const controller = await createController();
			await change(controller, SONG_STATE);
			await vi.advanceTimersByTimeAsync(100_000);

			await change(controller, NEW_SONG_STATE);
			cacheId.resolve(1);
			await vi.advanceTimersByTimeAsync(250_000);
			await settle();

			expect(sentMessages('scrobble')).toHaveLength(1);
			expect(scrobbleCache.deleteScrobbles).not.toHaveBeenCalled();
		});

		it('removes the cache entry of a corrected song that changed during the check', async () => {
			mocks.pipelineProcess.mockImplementationOnce(markUnrecognized);
			const controller = await createController();
			await change(controller, SONG_STATE);
			await vi.advanceTimersByTimeAsync(100_000);

			await controller.setUserSongData({
				artist: 'No Doubt',
				track: 'Bathwater',
				album: null,
				albumArtist: null,
			});
			// finish processing without firing the now overdue scrobble timer
			for (let i = 0; i < 100; i++) {
				await Promise.resolve();
			}
			const check = holdBlocklistCheck();
			await settle();

			await change(controller, NEW_SONG_STATE);
			check.resolve(true);
			await settle();

			expect(scrobbleCache.deleteScrobbles).toHaveBeenCalledWith([1]);
		});

		it('does not pause the new song after a late pause check', async () => {
			const controller = await createController();
			await change(controller, SONG_STATE);
			const check = holdBlocklistCheck();
			await change(controller, { ...SONG_STATE, isPlaying: false });

			await change(controller, NEW_SONG_STATE);
			check.resolve(true);
			await settle();

			expect(controller.getMode()).toBe(ControllerMode.Playing);
			expect(sentMessages('setPaused')).toHaveLength(0);
		});

		it('does not report the new song as resumed after a late resume check', async () => {
			const controller = await createController();
			await change(controller, SONG_STATE);
			await change(controller, { ...SONG_STATE, isPlaying: false });
			const check = holdBlocklistCheck();
			await change(controller, SONG_STATE);

			await change(controller, NEW_SONG_STATE);
			check.resolve(true);
			await settle();

			expect(sentMessages('setResumedPlaying')).toHaveLength(0);
		});

		it('does not notify about an unrecognized song that was already left', async () => {
			mocks.pipelineProcess.mockImplementationOnce(markUnrecognized);
			mocks.shouldScrobbleChannel.mockResolvedValueOnce(true);
			const check = holdBlocklistCheck();
			const controller = await createController();
			await change(controller, SONG_STATE);

			await change(controller, { isPlaying: false });
			check.resolve(true);
			await settle();

			expect(sentMessages('showSongNotRecognized')).toHaveLength(0);
		});

		it('does not mark the new song processed when an older pipeline run ends', async () => {
			const { default: RealPipeline } = await vi.importActual<{
				default: typeof Pipeline;
			}>('@/core/object/pipeline/pipeline');
			const pipeline = new RealPipeline();
			const oldRun = deferred<void>();
			const newRun = deferred<void>();
			const runs = [oldRun.promise, newRun.promise];
			Object.assign(pipeline, {
				processors: [{ process: () => runs.shift() }],
			});
			const oldSong = new Song(SONG_STATE, CONNECTOR.meta);
			const newSong = new Song(NEW_SONG_STATE, CONNECTOR.meta);

			const oldResult = pipeline.process(oldSong, CONNECTOR.meta);
			const newResult = pipeline.process(newSong, CONNECTOR.meta);
			oldRun.resolve();

			expect(await oldResult).toBe(false);
			expect(newSong.flags.finishedProcessing).toBe(false);
			expect(oldSong.flags.finishedProcessing).toBe(true);
			newRun.resolve();
			expect(await newResult).toBe(true);
		});
	});
});
