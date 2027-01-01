/*
 * As custom connectors should be declarative only without any actions triggered
 * on pageload, this starter is needed for connectors to start running
 */

import BaseConnector from './connector';
import * as BrowserStorage from '@/core/storage/browser-storage';
import { DISABLED_CONNECTORS } from '@/core/storage/options';
import { sendContentMessage } from '@/util/communication';
import * as Util from '@/core/content/util';
import Controller from '../object/controller/controller';

/**
 * Sets up observers and "starts up" the connector
 */
export default function start(): void {
	if (window.STARTER_LOADED) {
		Util.debugLog('Starter is already loaded', 'warn');
		return;
	}

	if (isConnectorInvalid()) {
		Util.debugLog(
			'You have overwritten or unset the Connector object',
			'warn',
		);
		return;
	}

	void setupStateListening();
}

/**
 * Checks if there is a valid connector loaded in the tab.
 *
 * @returns true if no valid connector is loaded, false if there is a valid connector loaded.
 */
function isConnectorInvalid(): boolean {
	return (
		typeof Connector === 'undefined' ||
		!(Connector instanceof BaseConnector)
	);
}

/**
 * Sets up state listening and controller.
 */
async function setupStateListening(): Promise<void> {
	const globalOptions = BrowserStorage.getStorage(BrowserStorage.OPTIONS);
	const options = await globalOptions.get();
	const disabledTabs = BrowserStorage.getStorage(
		BrowserStorage.DISABLED_TABS,
	);
	const disabledTabList = await disabledTabs.get();
	const currentTab = await sendContentMessage({
		type: 'getTabId',
		payload: undefined,
	});

	createController(
		!disabledTabList?.[currentTab ?? -2]?.[Connector.meta.id] &&
			(options === null ||
				!options[DISABLED_CONNECTORS][Connector.meta.id]),
	);

	if (Connector.playerSelector === null) {
		Util.debugLog(
			'`Connector.playerSelector` is empty. The current connector is expected to manually detect state changes',
			'info',
		);
		return;
	}

	Util.debugLog('Setting up observer');
	setupObserver();
}

/**
 * Creates controller
 *
 * @param isEnabled - Whether the connector is enabled or not
 */
function createController(isEnabled: boolean) {
	const controller = new Controller(Connector, isEnabled);
	Connector.controllerCallback = controller.onStateChanged.bind(controller);
	Connector.isLovedCallback = controller.onLoveChanged.bind(controller);
}

/**
 * Setup state change observer for a connector.
 *
 * The element to observe can appear later, and websites can replace it at any
 * time, so follow changes in the document to always observe the current one.
 */
function setupObserver() {
	const stateObserver = new MutationObserver(Connector.onStateChanged);
	let observeTarget = retrieveObserveTarget();

	if (observeTarget !== null) {
		observeState(stateObserver, observeTarget);
	} else {
		Util.debugLog(
			`Element '${Connector.playerSelector?.toString()}' is missing`,
			'warn',
		);
	}

	const documentObserver = new MutationObserver(() => {
		if (observeTarget?.isConnected) {
			return;
		}

		const newTarget = retrieveObserveTarget();
		if (newTarget === null) {
			return;
		}

		observeTarget = newTarget;
		stateObserver.disconnect();
		observeState(stateObserver, observeTarget);
		Connector.onStateChanged();
	});

	documentObserver.observe(document, {
		childList: true,
		subtree: true,
	});
}

/**
 * Start observing an element for state changes.
 *
 * @param stateObserver - Observer to be used
 * @param observeTarget - The node to observe for state changes
 */
function observeState(stateObserver: MutationObserver, observeTarget: Node) {
	stateObserver.observe(observeTarget, {
		childList: true,
		subtree: true,
		attributes: true,
		characterData: true,
	});

	Util.debugLog(
		`Used '${
			Connector.playerSelector?.toString() ??
			'errorPlayerSelectorNotDefined'
		}' to watch changes.`,
	);
}

/**
 * Fetches the element the connector wants to observe.
 *
 * @returns the element to be observed
 */
function retrieveObserveTarget(): Element | null {
	if (Connector.playerSelector === null) {
		return null;
	}

	if (typeof Connector.playerSelector === 'object') {
		for (const selector of Connector.playerSelector) {
			const element = document.querySelector(selector);
			if (element !== null) {
				return element;
			}
		}
		return null;
	}

	return document.querySelector(Connector.playerSelector);
}
