import { afterEach, describe, expect, it, vi } from 'vitest';
import * as MetadataFilter from '@web-scrobbler/metadata-filter';

describe('Bandcamp connector', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	async function loadMobileFilter() {
		const applyFilter =
			vi.fn<(filter: MetadataFilter.MetadataFilter) => void>();

		vi.stubGlobal('Connector', { applyFilter });
		vi.stubGlobal('MetadataFilter', MetadataFilter);
		vi.stubGlobal('document', {
			querySelector: (selector: string) =>
				selector === 'main#p-tralbum-page' ? {} : null,
		});

		await import('@/connectors/bandcamp');

		return applyFilter.mock.calls[0][0];
	}

	it('removes the Spanish prefix from the artist on the mobile page', async () => {
		const filter = await loadMobileFilter();

		expect(filter.filterField('artist', 'de Nurse With Wound')).toBe(
			'Nurse With Wound',
		);
	});

	it('removes the English prefix from the artist on the mobile page', async () => {
		const filter = await loadMobileFilter();

		expect(filter.filterField('artist', 'by Nurse With Wound')).toBe(
			'Nurse With Wound',
		);
	});

	it('removes the prefix from the album artist on the mobile page', async () => {
		const filter = await loadMobileFilter();

		expect(filter.filterField('albumArtist', 'de Nurse With Wound')).toBe(
			'Nurse With Wound',
		);
	});

	it('removes the prefix only once and only at the start', async () => {
		const filter = await loadMobileFilter();

		expect(filter.filterField('artist', 'Baby Keem')).toBe('Baby Keem');
		expect(filter.filterField('artist', 'Stand by Me Band')).toBe(
			'Stand by Me Band',
		);
		expect(filter.filterField('artist', 'by De La Soul')).toBe(
			'De La Soul',
		);
		expect(filter.filterField('artist', 'de de Kift')).toBe('de Kift');
	});
});
