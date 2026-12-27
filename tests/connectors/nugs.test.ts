import * as MetadataFilter from '@web-scrobbler/metadata-filter';
import { afterEach, describe, expect, it, vi } from 'vitest';
import connectors from '@/core/connectors';

describe('nugs connector', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	it.each(['nugs', 'livephish.com'])(
		'removes the labels of the player on %s',
		async (id) => {
			const applyFilter = vi.fn();
			vi.stubGlobal('Connector', { applyFilter });
			vi.stubGlobal('MetadataFilter', MetadataFilter);

			const js = connectors.find((connector) => connector.id === id)?.js;
			await import(`../../src/connectors/${js?.replace('.js', '')}.ts`);

			const filter = applyFilter.mock
				.calls[0]?.[0] as MetadataFilter.MetadataFilter;
			expect(filter.filterField('artist', 'Artist Name\nPhish')).toBe(
				'Phish',
			);
			expect(filter.filterField('track', 'Title\nStash')).toBe('Stash');
		},
	);
});
