import webextensionPolyfill from '#/mocks/webextension-polyfill';
import browser from 'webextension-polyfill';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Options defaults', () => {
	beforeEach(() => {
		webextensionPolyfill.reset();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	async function loadOptions() {
		vi.resetModules();
		return import('@/core/storage/options');
	}

	it('should save default values if storage is empty', async () => {
		const Options = await loadOptions();

		const { Connectors, Options: savedOptions } =
			await browser.storage.sync.get();
		expect(savedOptions).toMatchObject({
			[Options.SCROBBLE_PERCENT]: 50,
		});
		expect(Connectors).toMatchObject({
			YouTube: { scrobbleMusicOnly: true },
		});
	});

	it('should not write to storage if all values are saved', async () => {
		await loadOptions();
		const set = vi.spyOn(browser.storage.sync, 'set');

		await loadOptions();

		expect(set).not.toHaveBeenCalled();
	});

	it('should add missing values and keep saved ones', async () => {
		await browser.storage.sync.set({
			Options: { scrobblePercent: 75 },
			Connectors: { YouTube: { scrobbleMusicOnly: false } },
		});

		const Options = await loadOptions();

		const { Connectors, Options: savedOptions } =
			await browser.storage.sync.get();
		expect(savedOptions).toMatchObject({
			[Options.SCROBBLE_PERCENT]: 75,
			[Options.USE_NOTIFICATIONS]: true,
		});
		expect(Connectors).toMatchObject({
			YouTube: {
				scrobbleMusicOnly: false,
				scrobbleMusicRecognisedOnly: true,
			},
		});
	});
});
