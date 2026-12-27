import webextensionPolyfill from '#/mocks/webextension-polyfill';
import { getConnectorById } from '@/util/util-connector';
import Song from '@/core/object/song';
import BlockedTags from '@/core/storage/blocked-tags';
import type { ConnectorMeta } from '@/core/connectors';
import { beforeEach, describe, expect, it } from 'vitest';

const connector = getConnectorById('copyparty') as ConnectorMeta;

function createSong(
	artist: string,
	track: string,
	album: string,
	albumArtist?: string,
) {
	return new Song({ artist, track, album, albumArtist }, connector);
}

describe('Blocked tags', () => {
	let blockedTags: BlockedTags;

	beforeEach(() => {
		webextensionPolyfill.reset();
		blockedTags = new BlockedTags();
	});

	it('should block an album for every artist on it', async () => {
		const blocked = createSong('A', 'One', 'Sampler', 'Various Artists');
		const sameAlbum = createSong('B', 'Two', 'Sampler', 'Various Artists');
		await blockedTags.addToBlocklist('album', blocked);

		for (const song of [blocked, sameAlbum]) {
			expect(await blockedTags.getBlockedTypes(song)).toEqual({
				artist: false,
				album: true,
				track: false,
			});
			expect(await blockedTags.hasBlockedTag(song)).toBe(true);
		}

		await blockedTags.removeFromBlocklist('album', sameAlbum);
		expect(await blockedTags.hasBlockedTag(blocked)).toBe(false);
		expect(await blockedTags.hasBlockedTag(sameAlbum)).toBe(false);
	});

	it('should not block other albums by the same album artist', async () => {
		await blockedTags.addToBlocklist(
			'album',
			createSong('A', 'One', 'Sampler', 'Various Artists'),
		);

		for (const song of [
			createSong('B', 'Two', 'Other Sampler', 'Various Artists'),
			createSong('B', 'Two', 'Sampler', 'Someone Else'),
			createSong('B', 'Two', 'Sampler'),
		]) {
			expect(await blockedTags.hasBlockedTag(song)).toBe(false);
		}
	});

	it('should block artists and tracks', async () => {
		await blockedTags.addToBlocklist('artist', createSong('A', 'One', 'X'));
		await blockedTags.addToBlocklist('track', createSong('B', 'Two', 'Y'));

		const isBlocked = (artist: string, track: string) =>
			blockedTags.hasBlockedTag(createSong(artist, track, 'Z'));
		expect(await isBlocked('A', 'Other')).toBe(true);
		expect(await isBlocked('B', 'Two')).toBe(true);
		expect(await isBlocked('B', 'Other')).toBe(false);
	});
});
