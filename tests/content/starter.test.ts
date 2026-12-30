import '#/mocks/webextension-polyfill';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BaseConnector from '@/core/content/connector';
import start from '@/core/content/starter';
import connectors from '@/core/connectors';

vi.mock('@/util/communication', () => ({
	sendContentMessage: vi.fn(() => Promise.resolve(1)),
}));
vi.mock('@/core/storage/options', () => ({
	DISABLED_CONNECTORS: 'disabledConnectors',
}));
vi.mock('@/core/storage/browser-storage', () => ({
	OPTIONS: 'Options',
	DISABLED_TABS: 'DisabledTabs',
	getStorage: () => ({ get: () => Promise.resolve(null) }),
}));
vi.mock('@/core/object/controller/controller', () => ({
	default: class {
		onStateChanged = vi.fn();
		onLoveChanged = vi.fn();
	},
}));

class FakeObserver {
	static all: FakeObserver[] = [];
	target: unknown = null;

	constructor(private callback: () => void) {
		FakeObserver.all.push(this);
	}

	observe(target: unknown) {
		this.target = target;
	}

	disconnect() {
		this.target = null;
	}

	/** Notify the observers of a node that something changed in it. */
	static change(target: unknown) {
		FakeObserver.all
			.filter((observer) => observer.target === target)
			.forEach((observer) => observer.callback());
	}
}

describe('Starter', () => {
	const querySelector = vi.fn<(selector: string) => object | null>();
	const fakeDocument = { querySelector };
	const onStateChanged = vi.fn();

	function showPlayer() {
		const player = { isConnected: true };
		querySelector.mockReturnValue(player);
		FakeObserver.change(fakeDocument);
		return player;
	}

	function removePlayer(player: { isConnected: boolean }) {
		player.isConnected = false;
		querySelector.mockReturnValue(null);
		FakeObserver.change(fakeDocument);
	}

	async function startConnector() {
		start();
		await vi.waitFor(() => expect(querySelector).toHaveBeenCalled());
	}

	beforeEach(() => {
		FakeObserver.all = [];
		querySelector.mockReset().mockReturnValue(null);
		onStateChanged.mockReset();

		vi.stubGlobal('window', {});
		vi.stubGlobal('document', fakeDocument);
		vi.stubGlobal('MutationObserver', FakeObserver);
		vi.stubGlobal(
			'Connector',
			Object.assign(new BaseConnector(connectors[0]), {
				playerSelector: '.player',
				getCurrentState: () => ({}),
				onStateChanged,
			}),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('should observe the player', async () => {
		const player = showPlayer();
		await startConnector();

		FakeObserver.change(player);
		expect(onStateChanged).toHaveBeenCalledTimes(1);
	});

	it('should observe a player that appears later', async () => {
		await startConnector();

		const player = showPlayer();
		expect(onStateChanged).toHaveBeenCalledTimes(1);

		FakeObserver.change(player);
		expect(onStateChanged).toHaveBeenCalledTimes(2);
	});

	it('should observe the new player when the website replaces it', async () => {
		const oldPlayer = showPlayer();
		await startConnector();

		oldPlayer.isConnected = false;
		const newPlayer = showPlayer();
		expect(onStateChanged).toHaveBeenCalledTimes(1);

		FakeObserver.change(newPlayer);
		expect(onStateChanged).toHaveBeenCalledTimes(2);

		FakeObserver.change(oldPlayer);
		expect(onStateChanged).toHaveBeenCalledTimes(2);
	});

	it('should observe a player that is removed and comes back', async () => {
		const oldPlayer = showPlayer();
		await startConnector();

		removePlayer(oldPlayer);
		expect(onStateChanged).not.toHaveBeenCalled();

		const newPlayer = showPlayer();
		FakeObserver.change(newPlayer);
		expect(onStateChanged).toHaveBeenCalledTimes(2);
	});

	it('should ignore other changes in the document', async () => {
		showPlayer();
		await startConnector();

		FakeObserver.change(fakeDocument);
		expect(onStateChanged).not.toHaveBeenCalled();
	});
});
