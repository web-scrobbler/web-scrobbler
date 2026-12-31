import { afterEach, describe, expect, it, vi } from 'vitest';

interface MockConnector {
	scrobbleInfoLocationSelector?: string | null;
	scrobbleInfoStyle?: Record<string, string>;
	getOriginUrl: () => string | null;
	onStateChanged: ReturnType<typeof vi.fn>;
	getUniqueID?: () => string | null;
	getChannelId?: () => string | null;
	getChannelLabel?: () => string | null;
	scrobblingDisallowedReason?: () => string | null;
	getArtistTrack?: () => {
		artist: string | null;
		track: string | null;
	} | null;
}

interface MockResponse {
	ok: boolean;
	status: number;
	json: () => Promise<unknown>;
}

interface ViewOpts {
	code?: number;
	title?: string;
	tid?: number;
	tidV2?: number;
	ownerName?: string;
	ownerMid?: number;
	tags?: { tag_name: string; tag_type?: string; music_id?: string }[];
}

function viewResponse(opts: ViewOpts, status = 200): MockResponse {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => ({
			code: opts.code ?? 0,
			data: {
				View: {
					title: opts.title ?? '',
					tid: opts.tid,
					tid_v2: opts.tidV2,
					owner:
						opts.ownerName || opts.ownerMid !== undefined
							? { name: opts.ownerName, mid: opts.ownerMid }
							: undefined,
				},
				Tags: opts.tags ?? [],
			},
		}),
	};
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function loadConnector(options: {
	url: string;
	domText?: Record<string, string>;
	domTags?: { text: string; isBgm?: boolean }[];
	uploaderHref?: string | null;
	fetchHandler?: (url: string, init?: RequestInit) => Promise<MockResponse>;
}) {
	let currentUrl = options.url;
	let domText = { ...(options.domText ?? {}) };
	let domTags = [...(options.domTags ?? [])];
	let uploaderHref = options.uploaderHref ?? null;

	const connector: MockConnector = {
		scrobbleInfoStyle: {},
		getOriginUrl: () => currentUrl,
		onStateChanged: vi.fn(),
	};
	const fetchMock = vi.fn(
		options.fetchHandler ?? (async () => viewResponse({}, 500)),
	);

	vi.stubGlobal('Connector', connector);
	vi.stubGlobal('Util', {
		getTextFromSelectors: (selectors: string | string[]) => {
			for (const s of Array.isArray(selectors)
				? selectors
				: [selectors]) {
				if (s in domText) {
					return domText[s].trim() || null;
				}
			}
			return null;
		},
		debugLog: vi.fn(),
	});
	vi.stubGlobal('document', {
		querySelector: (selector: string) => {
			if (selector === '.tag-panel' && domTags.length > 0) {
				return {
					querySelectorAll: () =>
						domTags.map((t) => ({
							textContent: t.text,
							classList: {
								contains: (c: string) =>
									c === 'bgm-link' && Boolean(t.isBgm),
							},
						})),
				};
			}
			if (
				selector === '.up-name, .staff-name, .video-staffs-info' &&
				uploaderHref
			) {
				return {
					href: uploaderHref,
					getAttribute: (n: string) =>
						n === 'href' ? uploaderHref : null,
				};
			}
			return null;
		},
	});
	vi.stubGlobal('fetch', fetchMock);

	await import('@/connectors/bilibili');

	return {
		connector,
		fetchMock,
		setUrl: (u: string) => {
			currentUrl = u;
		},
		setDom: (next: {
			domText?: Record<string, string>;
			domTags?: { text: string; isBgm?: boolean }[];
			uploaderHref?: string | null;
		}) => {
			if (next.domText !== undefined) {
				domText = { ...next.domText };
			}
			if (next.domTags !== undefined) {
				domTags = [...next.domTags];
			}
			if (next.uploaderHref !== undefined) {
				uploaderHref = next.uploaderHref;
			}
		},
	};
}

describe('BiliBili connector', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	it('extracts BV uniqueID from /video/ paths and query params', async () => {
		const { connector, setUrl } = await loadConnector({
			url: 'https://www.bilibili.com/video/BV1sy7VzrESV/?p=1',
		});

		expect(connector.getUniqueID?.()).toBe('BV1sy7VzrESV');
		setUrl(
			'https://www.bilibili.com/festival/bnj2026?bvid=BV1HBZLBREwX&p=1',
		);
		expect(connector.getUniqueID?.()).toBe('BV1HBZLBREwX');
		setUrl('https://www.bilibili.com/');
		expect(connector.getUniqueID?.()).toBeNull();
	});

	it('allows music partitions via view/detail, strips 发现《...》, and configures single-line infobox', async () => {
		const { connector, fetchMock, setUrl } = await loadConnector({
			url: 'https://www.bilibili.com/video/BV1Unrelated1/',
			fetchHandler: async (url) => {
				if (url.includes('BV1Unrelated1')) {
					return viewResponse({
						title: '完全无关的视频标题',
						tid: 28,
						tidV2: 2067,
						ownerName: 'OfficialUploader',
						ownerMid: 10001,
						tags: [
							{
								tag_name:
									'发现《不朽的歌（《英雄之路》司马迁主题曲）》',
								tag_type: 'bgm',
								music_id: 'MA999',
							},
						],
					});
				}
				if (url.includes('BV1FanCam001')) {
					return viewResponse({
						title: '现场直拍',
						tid: 266,
						tidV2: 2019,
						ownerName: 'FanCamUp',
						ownerMid: 26601,
					});
				}
				return viewResponse({
					title: '生辰奇妙夜【2026拜年纪单品】',
					tid: 252,
					tidV2: 2016,
					ownerName: '尼哇哇Newawa',
					ownerMid: 6674063,
				});
			},
		});

		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		expect(connector.getArtistTrack?.()).toBeNull();
		await flush();

		// tid-only match (28/2067) + BGM wrapper stripped even with unrelated title
		expect(connector.scrobblingDisallowedReason?.()).toBeNull();
		expect(connector.getArtistTrack?.()).toEqual({
			artist: 'OfficialUploader',
			track: '不朽的歌',
		});
		expect(connector.getChannelId?.()).toBe('10001');
		expect(connector.getChannelLabel?.()).toBe('OfficialUploader');
		expect(connector.onStateChanged).toHaveBeenCalledTimes(1);
		expect(fetchMock).toHaveBeenCalledWith(
			expect.stringContaining('view/detail?bvid=BV1Unrelated1'),
			expect.objectContaining({ credentials: 'include' }),
		);
		expect(connector.scrobbleInfoLocationSelector).toContain(
			'.video-info-detail-list',
		);
		expect(connector.scrobbleInfoStyle?.whiteSpace).toBe('nowrap');

		// v1 266 fancam / v2 2019 allowed
		setUrl('https://www.bilibili.com/video/BV1FanCam001/');
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await flush();
		expect(connector.scrobblingDisallowedReason?.()).toBeNull();
		expect(connector.getChannelId?.()).toBe('26601');

		// festival tid_v2-only (252/2016) + 拜年纪 bracket keyword filtered
		setUrl(
			'https://www.bilibili.com/festival/bnj2026?bvid=BV1dRZ7BQELB&p=1',
		);
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await flush();
		expect(connector.scrobblingDisallowedReason?.()).toBeNull();
		expect(connector.getArtistTrack?.()).toEqual({
			artist: '尼哇哇Newawa',
			track: '生辰奇妙夜',
		});
	});

	it('disallows non-music videos (even with BGM) and tutorial/commentary partitions', async () => {
		const { connector, setUrl } = await loadConnector({
			url: 'https://www.bilibili.com/video/BV1Yw22znEgh/',
			domText: { '.bgm-tag .tag-link .tag-txt': '发现《不赴》' },
			fetchHandler: async (url) => {
				if (url.includes('BV1Yw22znEgh')) {
					return viewResponse({
						title: '在你首页上躺一会',
						tid: 138,
						tidV2: 2050,
						ownerName: '逗比的雀巢',
						ownerMid: 5294454,
						tags: [
							{
								tag_name: '发现《不赴》',
								tag_type: 'bgm',
								music_id: 'MA1',
							},
							{ tag_name: '搞笑' },
						],
					});
				}
				return viewResponse({
					title: '钢琴入门教学',
					tid: 244,
					tidV2: 2025,
					ownerName: 'Teacher',
					ownerMid: 456,
					tags: [{ tag_name: '音乐' }],
				});
			},
		});

		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await flush();
		expect(connector.scrobblingDisallowedReason?.()).toBe('FilteredTag');
		expect(connector.getChannelId?.()).toBe('5294454');

		setUrl('https://www.bilibili.com/video/BV1Tutorial99/');
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await flush();
		expect(connector.scrobblingDisallowedReason?.()).toBe('FilteredTag');
		expect(connector.getChannelId?.()).toBe('456');
	});

	it('does not leak stale DOM tags/BGM when ready API metadata has none', async () => {
		const { connector } = await loadConnector({
			url: 'https://www.bilibili.com/video/BV1FreshNoBgm/',
			domText: {
				'.video-title': '旧视频标题',
				'.bgm-tag .tag-link .tag-txt': '发现《旧歌》',
			},
			domTags: [{ text: '音乐' }, { text: '旧歌手' }],
			fetchHandler: async () =>
				viewResponse({
					title: '新歌名',
					tid: 28,
					tidV2: 2016,
					ownerName: '新歌手',
					ownerMid: 777,
				}),
		});

		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await flush();
		expect(connector.scrobblingDisallowedReason?.()).toBeNull();
		expect(connector.getArtistTrack?.()).toEqual({
			artist: '新歌手',
			track: '新歌名',
		});
	});

	it('falls back to strict DOM checks, collab .staff-name, and festival selectors on API error', async () => {
		const { connector, setUrl, setDom } = await loadConnector({
			url: 'https://www.bilibili.com/video/BV1ApiFail001/',
			domText: {
				'.video-title': '纯标题无括号',
				'.staff-name': 'CollabSingerOnly',
				'.bgm-tag .tag-link .tag-txt': '发现《独立歌名》',
			},
			domTags: [
				{ text: '发现《独立歌名》', isBgm: true },
				{ text: '音乐' },
			],
			uploaderHref: '//space.bilibili.com/28457',
			fetchHandler: async () => viewResponse({ code: -412 }),
		});

		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await flush();
		expect(connector.scrobblingDisallowedReason?.()).toBeNull();
		expect(connector.getArtistTrack?.()).toEqual({
			artist: 'CollabSingerOnly',
			track: '独立歌名',
		});
		expect(connector.getChannelId?.()).toBe('28457');

		// Tagless festival page returns FilteredTag on API error while still providing DOM metadata
		setDom({
			domText: {
				'.video-toobar_title': '拜年纪歌曲【2026拜年纪单品】',
				'.video-staffs-item .info-name': 'FestivalUploader',
			},
			domTags: [],
			uploaderHref: '//space.bilibili.com/9988',
		});
		setUrl(
			'https://www.bilibili.com/festival/bnj2026?bvid=BV1ApiReject2&p=1',
		);
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await flush();
		expect(connector.scrobblingDisallowedReason?.()).toBe('FilteredTag');
		expect(connector.getArtistTrack?.()).toEqual({
			artist: 'FestivalUploader',
			track: '拜年纪歌曲',
		});
		expect(connector.getChannelId?.()).toBe('9988');
	});

	it('ignores late API responses after navigation, aborts timeouts, and retries expired errors on re-navigation', async () => {
		vi.useFakeTimers();
		let resolveOld!: (res: MockResponse) => void;
		let failCalls = 0;
		let abortedCount = 0;

		const { connector, setUrl } = await loadConnector({
			url: 'https://www.bilibili.com/video/BV1OldVideo01/',
			fetchHandler: (url, init) => {
				if (url.includes('BV1OldVideo01')) {
					return new Promise((r) => {
						resolveOld = r;
					});
				}
				if (url.includes('BV1Timeout01')) {
					return new Promise((_r, reject) => {
						init?.signal?.addEventListener('abort', () => {
							abortedCount++;
							reject(new Error('Aborted'));
						});
					});
				}
				if (url.includes('BV1RetryTest1')) {
					failCalls++;
					if (failCalls <= 2) {
						return Promise.reject(new Error('network error'));
					}
					return Promise.resolve(
						viewResponse({
							title: '恢复的歌',
							tid: 28,
							tidV2: 2016,
							ownerName: '歌手A',
							ownerMid: 333,
						}),
					);
				}
				return Promise.resolve(
					viewResponse({
						title: '新曲',
						tid: 30,
						tidV2: 2022,
						ownerName: '新UP主',
						ownerMid: 222,
					}),
				);
			},
		});

		// Late old response after navigation is ignored
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		setUrl('https://www.bilibili.com/video/BV1NewVideo02/');
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await vi.advanceTimersByTimeAsync(0);
		expect(connector.onStateChanged).toHaveBeenCalledTimes(1);

		resolveOld(
			viewResponse({
				title: '旧曲',
				tid: 30,
				tidV2: 2022,
				ownerName: '旧UP主',
				ownerMid: 111,
			}),
		);
		await vi.advanceTimersByTimeAsync(0);
		expect(connector.onStateChanged).toHaveBeenCalledTimes(1);
		expect(connector.getArtistTrack?.()).toEqual({
			artist: '新UP主',
			track: '新曲',
		});

		// Timeout aborts both attempts cleanly
		setUrl('https://www.bilibili.com/video/BV1Timeout01/');
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await vi.advanceTimersByTimeAsync(5000);
		await vi.advanceTimersByTimeAsync(5000);
		expect(abortedCount).toBe(2);
		expect(connector.scrobblingDisallowedReason?.()).toBe('FilteredTag');

		// Transient failure retries once, does not refetch mid-playback, refetches after TTL on re-navigation
		setUrl('https://www.bilibili.com/video/BV1RetryTest1/');
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await vi.advanceTimersByTimeAsync(0);
		expect(failCalls).toBe(2);
		expect(connector.scrobblingDisallowedReason?.()).toBe('FilteredTag');

		await vi.advanceTimersByTimeAsync(35000);
		expect(connector.scrobblingDisallowedReason?.()).toBe('FilteredTag');
		expect(failCalls).toBe(2);

		setUrl('https://www.bilibili.com/video/BV1NewVideo02/');
		expect(connector.scrobblingDisallowedReason?.()).toBeNull();

		setUrl('https://www.bilibili.com/video/BV1RetryTest1/');
		expect(connector.scrobblingDisallowedReason?.()).toBe('IsLoading');
		await vi.advanceTimersByTimeAsync(0);
		expect(failCalls).toBe(3);
		expect(connector.scrobblingDisallowedReason?.()).toBeNull();
		expect(connector.getArtistTrack?.()).toEqual({
			artist: '歌手A',
			track: '恢复的歌',
		});
	});
});
