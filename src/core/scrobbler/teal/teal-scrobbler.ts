'use strict';

import { ServiceCallResult } from '@/core/object/service-call-result';
import type { BaseSong } from '@/core/object/song';
import { timeoutPromise } from '@/util/util';
import { getExtensionVersion } from '@/util/util-browser';
import type { SessionData } from '@/core/scrobbler/base-scrobbler';
import BaseScrobbler from '@/core/scrobbler/base-scrobbler';
import type {
	TealDidDocument,
	TealSession,
	TealTrackMetadata,
} from '@/core/scrobbler/teal/teal.types';

/**
 * Module for writing Teal.fm records to the user's PDS
 */

const PLAY_COLLECTION = 'fm.teal.feed.play';
const STATUS_COLLECTION = 'fm.teal.actor.status';

export default class TealScrobbler extends BaseScrobbler<'TealFM'> {
	declare public userToken: string;
	/** Handle or DID */
	declare public userApiUrl: string;
	public isLocalOnly = true;
	/** Login in progress, shared by parallel requests */
	private pendingSession?: Promise<TealSession>;

	/** @override */
	protected getStorageName(): 'TealFM' {
		return 'TealFM';
	}

	/** @override */
	public getLabel(): 'Teal.fm' {
		return 'Teal.fm';
	}

	/** @override */
	public getStatusUrl(): string {
		return '';
	}

	/** @override */
	public getUserDefinedProperties(): string[] {
		return ['userApiUrl', 'userToken'];
	}

	/** @override */
	public async getProfileUrl(): Promise<string> {
		return Promise.resolve('');
	}

	/** @override */
	public async getAuthUrl(): Promise<string> {
		return Promise.resolve('');
	}

	/** @override */
	protected getBaseProfileUrl(): string {
		return '';
	}

	/** @override */
	public getSongInfo(): Promise<Record<string, never>> {
		return Promise.resolve({});
	}

	/** @override */
	public toggleLove(): Promise<ServiceCallResult> {
		return Promise.resolve(ServiceCallResult.ERROR_OTHER);
	}

	/** @override */
	public async getSession(): Promise<SessionData> {
		const data = await this.storage.get();
		const userApiUrl = data?.properties?.userApiUrl;
		if (!userApiUrl || !data.properties?.userToken) {
			throw new Error(ServiceCallResult.ERROR_AUTH);
		}
		const token = data.token;
		return {
			sessionID: userApiUrl,
			sessionName:
				(token?.identifier === userApiUrl && token.handle) ||
				userApiUrl,
		};
	}

	/** @override */
	public isReadyForGrantAccess(): Promise<boolean> {
		return Promise.resolve(false);
	}

	/** @override */
	public sendNowPlaying(song: BaseSong): Promise<ServiceCallResult> {
		const now = Date.now();
		const remaining =
			(song.getDuration() ?? 0) - (song.parsed.currentTime ?? 0);
		return this.sendRequest('com.atproto.repo.putRecord', {
			collection: STATUS_COLLECTION,
			rkey: 'self',
			record: {
				$type: STATUS_COLLECTION,
				time: new Date(now).toISOString(),
				// Teal.fm defaults to 10 minutes without an expiry
				...(remaining > 0 && {
					expiry: new Date(now + remaining * 1000).toISOString(),
				}),
				item: this.makeTrackMetadata(song),
			},
		});
	}

	/** @override */
	async sendPaused(): Promise<ServiceCallResult> {
		return Promise.resolve(ServiceCallResult.RESULT_OK);
	}

	/** @override */
	async sendResumedPlaying(): Promise<ServiceCallResult> {
		return Promise.resolve(ServiceCallResult.RESULT_OK);
	}

	/** @override */
	public async scrobble(songs: BaseSong[]): Promise<ServiceCallResult[]> {
		const resultArray: Promise<ServiceCallResult>[] = [];
		for (const song of songs.slice(0, 50)) {
			resultArray.push(
				this.sendRequest('com.atproto.repo.createRecord', {
					collection: PLAY_COLLECTION,
					record: {
						$type: PLAY_COLLECTION,
						...this.makeTrackMetadata(song),
					},
				}),
			);
		}
		return Promise.all(resultArray);
	}

	/** Private methods */

	private async sendRequest(
		method: string,
		input: object,
	): Promise<ServiceCallResult> {
		try {
			let session = await this.getTealSession();
			const write = () =>
				this.xrpc(`${session.pds}/xrpc/${method}`, session.accessJwt, {
					repo: session.did,
					...input,
				});

			try {
				await write();
			} catch (err) {
				if (
					!(err instanceof Error) ||
					err.message !== ServiceCallResult.ERROR_AUTH
				) {
					throw err;
				}
				session = await this.getTealSession(session.accessJwt);
				await write();
			}
		} catch {
			this.debugLog('Error while sending request', 'error');
			return ServiceCallResult.ERROR_OTHER;
		}

		return ServiceCallResult.RESULT_OK;
	}

	/**
	 * Get the stored session, or log in if there is no usable one.
	 * @param rejectedJwt - Access token that the PDS has rejected
	 * @returns Session
	 */
	private async getTealSession(rejectedJwt?: string): Promise<TealSession> {
		const token = (await this.storage.get())?.token;
		if (
			token?.identifier === this.userApiUrl &&
			token.accessJwt !== rejectedJwt
		) {
			return token;
		}
		this.pendingSession ??= this.createSession().finally(() => {
			this.pendingSession = undefined;
		});
		return this.pendingSession;
	}

	private async createSession(): Promise<TealSession> {
		if (!this.userApiUrl || !this.userToken) {
			throw new Error(ServiceCallResult.ERROR_AUTH);
		}
		const identifier = this.userApiUrl.replace(/^@/, '');
		const pds = await this.resolvePds(identifier);
		const { did, handle, accessJwt } = await this.xrpc<
			Pick<TealSession, 'did' | 'handle' | 'accessJwt'>
		>(`${pds}/xrpc/com.atproto.server.createSession`, undefined, {
			identifier,
			password: this.userToken,
		});
		const session = {
			identifier: this.userApiUrl,
			did,
			handle,
			pds,
			accessJwt,
		};
		await this.storage.update({ token: session });
		return session;
	}

	/**
	 * Find the PDS that hosts an account.
	 * @param identifier - Handle or DID
	 * @returns PDS URL
	 */
	private async resolvePds(identifier: string): Promise<string> {
		let did = identifier;
		if (!did.startsWith('did:')) {
			({ did } = await this.xrpc<{ did: string }>(
				`https://bsky.social/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(identifier)}`,
			));
		}

		let documentUrl;
		if (did.startsWith('did:plc:')) {
			documentUrl = `https://plc.directory/${did}`;
		} else if (did.startsWith('did:web:')) {
			documentUrl = `https://${did.slice('did:web:'.length)}/.well-known/did.json`;
		} else {
			throw new Error(ServiceCallResult.ERROR_OTHER);
		}

		const document = await this.xrpc<TealDidDocument>(documentUrl);
		const pds = document.service?.find((service) =>
			service.id.endsWith('#atproto_pds'),
		)?.serviceEndpoint;
		if (!pds?.startsWith('https://')) {
			throw new Error(ServiceCallResult.ERROR_OTHER);
		}
		return pds.replace(/\/$/, '');
	}

	/**
	 * Send a request, as POST if it has a token or a body.
	 * @param url - Request URL
	 * @param token - Access token
	 * @param body - Request body
	 * @returns Response data
	 */
	private async xrpc<T>(
		url: string,
		token?: string,
		body?: object,
	): Promise<T> {
		const headers: Record<string, string> = {};
		if (token) {
			headers.Authorization = `Bearer ${token}`;
		}
		if (body) {
			headers['Content-Type'] = 'application/json';
		}

		const promise = fetch(url, {
			method: token || body ? 'POST' : 'GET',
			headers,
			body: body && JSON.stringify(body),
		});
		const response = await timeoutPromise(this.REQUEST_TIMEOUT, promise);
		const json = (await response.json().catch(() => null)) as
			| (T & { error?: string })
			| null;

		if (!response.ok) {
			const authFailed =
				response.status === 401 ||
				json?.error === 'ExpiredToken' ||
				json?.error === 'InvalidToken';
			throw new Error(
				authFailed
					? ServiceCallResult.ERROR_AUTH
					: ServiceCallResult.ERROR_OTHER,
			);
		}
		return json as T;
	}

	private makeTrackMetadata(song: BaseSong): TealTrackMetadata {
		const trackMeta: TealTrackMetadata = {
			trackName: song.getTrack() ?? '',
			artists: [{ artistName: song.getArtist() ?? '' }],
			playedTime: new Date(
				song.metadata.startTimestamp * 1000,
			).toISOString(),
			submissionClientAgent: `web-scrobbler/${getExtensionVersion()}`,
		};

		const album = song.getAlbum();
		if (album) {
			trackMeta.releaseName = album;
		}

		const duration = song.getDuration();
		if (duration) {
			trackMeta.duration = Math.round(duration);
		}

		const originUrl = song.getOriginUrl();
		const serviceUrl = originUrl?.match(/^https?:\/\/[^/?#]+/)?.[0];
		if (originUrl && serviceUrl) {
			trackMeta.originUri = originUrl;
			trackMeta.musicServiceUri = serviceUrl;
		}

		return trackMeta;
	}
}
