import { afterEach, describe, expect, it, vi } from 'vitest';

describe('YouTube connector', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	async function loadConnector(pathname: string, hasMiniPlayer = false) {
		const connector: {
			applyFilter: () => void;
			scrobblingDisallowedReason: () => string | null | undefined;
		} = {
			applyFilter: vi.fn(),
			scrobblingDisallowedReason: () => null,
		};
		const video = {
			currentTime: 1,
			addEventListener: vi.fn(),
		};

		vi.stubGlobal('Connector', connector);
		vi.stubGlobal('MetadataFilter', {
			createYouTubeFilter: () => ({
				append: () => ({}),
			}),
		});
		vi.stubGlobal('Util', {
			getOption: async () => false,
			debugLog: vi.fn(),
		});
		vi.stubGlobal('window', {
			location: { pathname, search: '' },
		});
		vi.stubGlobal('document', {
			querySelector: (selector: string) => {
				if (selector === 'ytd-miniplayer[active]' && hasMiniPlayer) {
					return {};
				}
				if (selector === '.html5-main-video') {
					return video;
				}
				return null;
			},
			querySelectorAll: () => [],
		});

		await import('@/connectors/youtube');

		return connector;
	}

	it('disallows playback outside watch pages and the mini-player', async () => {
		const connector = await loadConnector('/');

		expect(connector.scrobblingDisallowedReason()).toBe('Other');
	});

	it('allows playback on watch pages', async () => {
		const connector = await loadConnector('/watch');

		expect(connector.scrobblingDisallowedReason()).toBeNull();
	});

	it('allows playback from the mini-player outside watch pages', async () => {
		const connector = await loadConnector('/', true);

		expect(connector.scrobblingDisallowedReason()).toBeNull();
	});
});
