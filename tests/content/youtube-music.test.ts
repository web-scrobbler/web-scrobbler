import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import webextensionPolyfill from '#/mocks/webextension-polyfill';
import { processYtVideoTitle } from '@/core/content/util';

const albumMetadata = { album: 'Album', title: 'Track', artist: 'Artist' };

function sendMediaInfo(
	playbackState: string,
	metadata?: Partial<MediaMetadata> | null,
) {
	Connector.onScriptEvent(
		new MessageEvent('message', { data: { playbackState, metadata } }),
	);
}

describe('YouTube Music playback readiness', () => {
	beforeEach(async () => {
		vi.resetModules();
		webextensionPolyfill.reset();
		vi.stubGlobal('Connector', {
			onStateChanged: vi.fn(),
			injectScript: vi.fn(),
			applyFilter: vi.fn(),
		});
		vi.stubGlobal('Util', { processYtVideoTitle });
		vi.stubGlobal('MetadataFilter', {
			createFilter: vi.fn(),
			youtube: vi.fn(),
			removeRemastered: vi.fn(),
			removeLive: vi.fn(),
		});
		await import('@/connectors/youtube-music');
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([
		undefined,
		null,
		{},
		{ title: '', artist: '', album: '' },
		{ title: '', artist: 'Artist', album: 'Album' },
	])('does not play with missing or empty metadata: %j', (metadata) => {
		sendMediaInfo('playing', metadata);
		expect(Connector.isPlaying()).toBe(false);
	});

	it('plays with album metadata', () => {
		sendMediaInfo('playing', albumMetadata);
		expect(Connector.isPlaying()).toBe(true);
	});

	it('plays a title without an album or a parseable artist', () => {
		sendMediaInfo('playing', { title: 'Some Title' });
		expect(Connector.getArtistTrack()?.artist).toBeFalsy();
		expect(Connector.getArtistTrack()?.track).toBe('Some Title');
		expect(Connector.isPlaying()).toBe(true);
	});

	it.each(['paused', 'none'])('does not play when %s', (playbackState) => {
		sendMediaInfo(playbackState, albumMetadata);
		expect(Connector.isPlaying()).toBe(false);
	});

	it('stops while metadata is empty and resumes when it arrives', () => {
		sendMediaInfo('playing', albumMetadata);
		expect(Connector.isPlaying()).toBe(true);
		sendMediaInfo('playing', null);
		expect(Connector.isPlaying()).toBe(false);
		sendMediaInfo('playing', albumMetadata);
		expect(Connector.isPlaying()).toBe(true);
	});

	it('notifies state changes after updating metadata on every message', () => {
		const onStateChanged = vi.fn(() => Connector.isPlaying());
		Connector.onStateChanged = onStateChanged;

		sendMediaInfo('playing');
		sendMediaInfo('playing', albumMetadata);
		sendMediaInfo('playing', albumMetadata);
		sendMediaInfo('playing', null);
		sendMediaInfo('paused', albumMetadata);

		expect(onStateChanged).toHaveBeenCalledTimes(5);
		expect(onStateChanged.mock.results.map(({ value }) => value)).toEqual([
			false,
			true,
			true,
			false,
			false,
		]);
	});
});
