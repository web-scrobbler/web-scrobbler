import { afterEach, describe, expect, it, vi } from 'vitest';
import * as MetadataFilter from '@web-scrobbler/metadata-filter';

describe('Bandcamp connector', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	async function loadMobileFilter(lang: string) {
		const applyFilter =
			vi.fn<(filter: MetadataFilter.MetadataFilter) => void>();

		vi.stubGlobal('Connector', { applyFilter });
		vi.stubGlobal('MetadataFilter', MetadataFilter);
		vi.stubGlobal('document', {
			documentElement: { lang },
			querySelector: (selector: string) =>
				selector === 'main#p-tralbum-page' ? {} : null,
		});

		await import('@/connectors/bandcamp');

		return applyFilter.mock.calls[0][0];
	}

	it.each([
		['en', 'by'],
		['de', 'von'],
		['fr', 'par'],
		['es', 'de'],
		['pt', 'de'],
	])(
		'removes the %s prefix "%s" from the artist and album artist',
		async (lang, prefix) => {
			const filter = await loadMobileFilter(lang);
			const text = `${prefix} Nurse With Wound`;

			expect(filter.filterField('artist', text)).toBe('Nurse With Wound');
			expect(filter.filterField('albumArtist', text)).toBe(
				'Nurse With Wound',
			);
		},
	);

	it('removes only the prefix of the site language', async () => {
		const japanese = await loadMobileFilter('ja');
		expect(japanese.filterField('artist', 'de Kift')).toBe('de Kift');

		vi.resetModules();
		const english = await loadMobileFilter('en');
		expect(english.filterField('artist', 'de Kift')).toBe('de Kift');
	});

	it('removes the prefix only once and only at the start', async () => {
		const english = await loadMobileFilter('en');
		expect(english.filterField('artist', 'Baby Keem')).toBe('Baby Keem');
		expect(english.filterField('artist', 'Stand by Me Band')).toBe(
			'Stand by Me Band',
		);

		vi.resetModules();
		const spanish = await loadMobileFilter('es');
		expect(spanish.filterField('artist', 'de de Kift')).toBe('de Kift');
	});
});
