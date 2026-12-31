export {};

/*
	Since BiliBili is a video site, accurately scrobbling song information from the title can be challenging.
	However, people often include the artist's name and track title in the video tags.

	Therefore, this connector uses tags and video metadata to identify artist and track information
	and determines whether we should scrobble this video.
	The video title is then used to determine which tag is most likely to contain the artist or track name.
*/

/**
 * Quick link to debug and test the connector: https://www.bilibili.com/video/BV1sy7VzrESV
 *
 * the scrobble info will shown beside the video info, under the video title.
 *
 * special behaviors:
 * if the video has bgm tag(a tag with music symbol in front of it), it'll be recognized as track name
 * if the video has no track or artist related tag, this connector will try grepping it from video title
 */

interface BilibiliApiTag {
	tag_name?: string;
	tag_type?: string;
	music_id?: string;
}

interface BilibiliViewDetailResponse {
	code?: number;
	data?: {
		View?: {
			title?: string;
			tid?: number;
			tid_v2?: number;
			owner?: { name?: string; mid?: number };
		};
		Tags?: BilibiliApiTag[];
	};
}

interface CachedVideoMeta {
	status: 'loading' | 'ready' | 'error';
	failedAt: number | null;
	title: string | null;
	uploader: string | null;
	uploaderId: string | null;
	tags: string[];
	bgmTag: string | null;
	tid: number | null;
	tidV2: number | null;
}

/**
 * selectors used by this connector
 */
const videoTitleSelectors = [
	'.video-title',
	'.video-toobar_title',
	'.bpx-player-top-left-title',
];
const videoSelector = 'video';
const tagPanelSelector = '.tag-panel';
const tagLinkSelector = '.tag-link';
const uploaderSelectors = [
	'.up-name',
	'.staff-name',
	'.video-staffs-item .info-name',
];
const uploaderLinkSelector = '.up-name, .staff-name, .video-staffs-info';
const bgmTagSelector = '.bgm-tag .tag-link .tag-txt';

/**
 * selectors used by Connector core
 */
const PlayerSelector = '.bpx-player-container';
const currentTimeSelector = '.bpx-player-ctrl-time-current';
const durationSelector = '.bpx-player-ctrl-time-duration';
/**
 * patterns that used to match possible song info
 */
const trackPattern = /[《『「](.*?)[》』」]/g;
const artistPattern = /[【](.*?)[】]/g;
const decorationPattern = /[(（](.*?)[)）]/g;
// do not use lookbehind pattern like this, firefox does not support it
// const coveredByPattern = /(?<=covered by).*/i;
const coveredByPattern = /by\s*(.*)|CV.\s*(.*)/i;
const bgmDiscoverPattern = /^发现\s*《(.+)》$/;
const bvidPattern = /^BV[0-9A-Za-z]+$/;

/**
 * symbols that usually used in title to determine artist and track
 */
const artistLeftSeparators = ['-', '—'];
const artistRightSeparators = ['/', '／'];

// Bilibili v1 music partitions (excluding 243 commentary and 244 tutorials)
const MUSIC_TIDS = new Set([
	3, 28, 29, 30, 31, 59, 130, 193, 194, 265, 266, 267,
]);
// Bilibili v2 music partitions under parent 1003 (excluding 2025 tutorials and 2026 commentary)
const MUSIC_TID_V2S = new Set([
	1003, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2027,
]);
const EXCLUDED_MUSIC_TIDS = new Set([243, 244]);
const EXCLUDED_MUSIC_TID_V2S = new Set([2025, 2026]);

const MAX_VIDEO_META_CACHE = 100;
const VIEW_DETAIL_TIMEOUT_MS = 5000;
const ERROR_CACHE_TTL_MS = 30000;

let lastSongCacheKey: string | null = null;
let lastObservedBvid: string | null = null;

/**
 * Object that holds information about song.
 */
let songInfo: {
	artist: string | null;
	track: string | null;
} | null = null;

/**
 * Object that holds information about current video.
 */
let videoInfo: {
	title: string;
	upLoader: string;
	tags: string[];
	bgmTag: string | null;
} = {
	title: '',
	upLoader: '',
	tags: [],
	bgmTag: null,
};

const videoMetaCache = new Map<string, CachedVideoMeta>();

/*
	only scrobbling if the video is categorized as music
*/
const onlyScrobbleContainsMusicTag = true;

/**
 * don't scrobble a video if a video's tags contains text in tagFilterKeyWords
 */
const useScrobbleTagFilter = true;

/**
 * used when useScrobbleTagFilter is enabled.
 * if a video's tags contains text in this array, it won't be scrobbled
 */
const tagFilterKeyWords = ['教学'];

/**
 * tags that constantly shown in tag but not related to the track info
 */
const filterKeyWords = [
	'4K',
	'MV',
	'音乐',
	'hires',
	'无损',
	'hdr',
	'翻唱',
	'原创',
	'弹唱',
	'cover',
	'live',
	'动画',
	'综合',
	'演唱',
	'Hi-Res',
	'中字',
	'双语',
	'vocaloid',
	'字幕',
	'女声',
	'男声',
	'现场',
	'完整版',
	'开口跪',
	'op',
	'ed',
	'片尾曲',
	'片头曲',
	'拜年纪',
];

function getBvid(): string | null {
	const currentURL = Connector.getOriginUrl();
	if (!currentURL) {
		return null;
	}

	const pathMatch = currentURL.match(/\/video\/(BV[0-9A-Za-z]+)/);
	if (pathMatch) {
		return pathMatch[1];
	}

	try {
		const queryBvid = new URL(currentURL).searchParams.get('bvid');
		return queryBvid && bvidPattern.test(queryBvid) ? queryBvid : null;
	} catch {
		return null;
	}
}

function cleanBgmTitle(raw: string | null | undefined): string | null {
	if (!raw) {
		return null;
	}
	const cleaned = raw
		.trim()
		.replace(bgmDiscoverPattern, '$1')
		.replace(decorationPattern, '')
		.trim();
	return cleaned || null;
}

function extractSpaceId(href: string | null | undefined): string | null {
	if (!href) {
		return null;
	}
	try {
		const url = new URL(href, 'https://www.bilibili.com/');
		if (!url.hostname.includes('space.bilibili.com')) {
			return null;
		}
		const id = url.pathname.split('/').filter(Boolean)[0];
		return id && /^\d+$/.test(id) ? id : null;
	} catch {
		return null;
	}
}

function isMetaScrobbleable(meta: CachedVideoMeta): boolean {
	if (useScrobbleTagFilter) {
		const isExcludedPartition =
			(meta.tid !== null && EXCLUDED_MUSIC_TIDS.has(meta.tid)) ||
			(meta.tidV2 !== null && EXCLUDED_MUSIC_TID_V2S.has(meta.tidV2));
		if (
			isExcludedPartition ||
			meta.tags.some((tag) => isIncludeElems(tag, tagFilterKeyWords))
		) {
			return false;
		}
	}

	if (onlyScrobbleContainsMusicTag) {
		const isMusicPartition =
			(meta.tid !== null && MUSIC_TIDS.has(meta.tid)) ||
			(meta.tidV2 !== null && MUSIC_TID_V2S.has(meta.tidV2));
		return isMusicPartition || meta.tags.includes('音乐');
	}

	return true;
}

async function loadVideoMeta(
	bvid: string,
	entry: CachedVideoMeta,
): Promise<void> {
	let lastErr: unknown = null;

	for (let attempt = 0; attempt < 2; attempt++) {
		const controller = new AbortController();
		const timeoutId = setTimeout(() => {
			controller.abort();
		}, VIEW_DETAIL_TIMEOUT_MS);
		try {
			const detailUrl = new URL(
				'https://api.bilibili.com/x/web-interface/view/detail',
			);
			detailUrl.searchParams.set('bvid', bvid);
			const resp = await fetch(detailUrl.toString(), {
				credentials: 'include',
				signal: controller.signal,
			});
			if (!resp.ok) {
				throw new Error(`HTTP ${resp.status}`);
			}
			const json = (await resp.json()) as BilibiliViewDetailResponse;
			const view = json.data?.View;
			if (json.code !== 0 || !view) {
				throw new Error(`Bilibili API code ${json.code ?? 'unknown'}`);
			}

			const rawTags = json.data?.Tags ?? [];
			const bgmApiTag = rawTags.find(
				(tag) => tag.tag_type === 'bgm' || Boolean(tag.music_id),
			);

			entry.title = view.title?.trim() ?? null;
			entry.uploader = view.owner?.name?.trim() ?? null;
			entry.uploaderId =
				typeof view.owner?.mid === 'number'
					? String(view.owner.mid)
					: null;
			entry.tags = rawTags
				.filter((tag) => tag.tag_type !== 'bgm' && !tag.music_id)
				.map((tag) => tag.tag_name?.trim() ?? '')
				.filter(Boolean);
			entry.bgmTag = cleanBgmTitle(bgmApiTag?.tag_name);
			entry.tid = typeof view.tid === 'number' ? view.tid : null;
			entry.tidV2 = typeof view.tid_v2 === 'number' ? view.tid_v2 : null;
			entry.failedAt = null;
			entry.status = 'ready';

			if (getBvid() === bvid) {
				Connector.onStateChanged();
			}
			return;
		} catch (err) {
			lastErr = err;
		} finally {
			clearTimeout(timeoutId);
		}
	}

	Util.debugLog(
		`Failed to fetch video detail for ${bvid}: ${String(lastErr)}`,
		'warn',
	);
	entry.status = 'error';
	entry.failedAt = Date.now();
	if (getBvid() === bvid) {
		Connector.onStateChanged();
	}
}

function ensureVideoMeta(bvid: string): CachedVideoMeta {
	const isNavigatedTo = lastObservedBvid !== bvid;
	lastObservedBvid = bvid;

	const existing = videoMetaCache.get(bvid);
	if (existing) {
		if (
			existing.status === 'error' &&
			isNavigatedTo &&
			existing.failedAt !== null &&
			Date.now() - existing.failedAt >= ERROR_CACHE_TTL_MS
		) {
			existing.status = 'loading';
			existing.failedAt = null;
			void loadVideoMeta(bvid, existing);
		}
		return existing;
	}

	if (videoMetaCache.size >= MAX_VIDEO_META_CACHE) {
		const oldestKey = videoMetaCache.keys().next().value;
		if (oldestKey) {
			videoMetaCache.delete(oldestKey);
		}
	}

	const entry: CachedVideoMeta = {
		status: 'loading',
		failedAt: null,
		title: null,
		uploader: null,
		uploaderId: null,
		tags: [],
		bgmTag: null,
		tid: null,
		tidV2: null,
	};

	videoMetaCache.set(bvid, entry);
	void loadVideoMeta(bvid, entry);
	return entry;
}

function getDomTags(): string[] {
	const tagPanel = document.querySelector(tagPanelSelector);
	if (!tagPanel) {
		return [];
	}

	return Array.from(tagPanel.querySelectorAll(tagLinkSelector))
		.filter((el) => !el.classList.contains('bgm-link'))
		.map((el) => (el.textContent || '').trim())
		.filter(Boolean);
}

/**
 * get current video info
 */
function getVideoInfo(bvid: string | null): CachedVideoMeta | null {
	if (!bvid) {
		lastObservedBvid = null;
	}

	const meta = bvid ? ensureVideoMeta(bvid) : null;

	if (meta && meta.status === 'ready') {
		videoInfo.title = meta.title ?? '';
		videoInfo.upLoader = meta.uploader ?? '';
		videoInfo.tags = meta.tags;
		videoInfo.bgmTag = meta.bgmTag;
	} else {
		videoInfo.title = Util.getTextFromSelectors(videoTitleSelectors) ?? '';
		videoInfo.upLoader = Util.getTextFromSelectors(uploaderSelectors) ?? '';
		videoInfo.tags = getDomTags();
		videoInfo.bgmTag = cleanBgmTitle(
			Util.getTextFromSelectors(bgmTagSelector),
		);
	}

	return meta;
}

Connector.playerSelector = PlayerSelector;

Connector.currentTimeSelector = currentTimeSelector;

Connector.durationSelector = durationSelector;

// scrobble info is shown beside the video info
Connector.scrobbleInfoLocationSelector =
	'.video-info-detail-list, .video-info-detail';
Connector.scrobbleInfoStyle = {
	...Connector.scrobbleInfoStyle,
	fontSize: '13px',
	fontWeight: '400',
	marginLeft: '10px',
	whiteSpace: 'nowrap',
	overflow: 'hidden',
	minWidth: '0',
};

Connector.isPlaying = () => {
	const video = document.querySelector(videoSelector) as HTMLVideoElement;
	if (!video) {
		return false;
	}
	return video.currentTime > 0 && !video.paused && !video.ended;
};

// using BV number(BiliBili's video unique identifier) as unique ID
Connector.getUniqueID = () => getBvid();

// href is like this: href="//space.bilibili.com/1459104794"
Connector.getChannelId = () => {
	const bvid = getBvid();
	const meta = bvid ? videoMetaCache.get(bvid) : null;
	if (meta?.status === 'ready' && meta.uploaderId) {
		return meta.uploaderId;
	}

	return extractSpaceId(
		document
			.querySelector<HTMLAnchorElement>(uploaderLinkSelector)
			?.getAttribute('href'),
	);
};

Connector.getChannelLabel = () => {
	const bvid = getBvid();
	const meta = bvid ? videoMetaCache.get(bvid) : null;
	if (meta?.status === 'ready' && meta.uploader) {
		return meta.uploader;
	}

	return Util.getTextFromSelectors(uploaderSelectors);
};

Connector.scrobblingDisallowedReason = () => {
	const bvid = getBvid();
	const meta = getVideoInfo(bvid);

	if (meta && meta.status === 'loading') {
		return 'IsLoading';
	}

	if (meta && meta.status === 'ready') {
		return isMetaScrobbleable(meta) ? null : 'FilteredTag';
	}

	const tags = videoInfo.tags;

	if (onlyScrobbleContainsMusicTag) {
		if (!tags.includes('音乐')) {
			return 'FilteredTag';
		}
	}
	if (useScrobbleTagFilter) {
		if (tags.some((tag) => isIncludeElems(tag, tagFilterKeyWords))) {
			return 'FilteredTag';
		}
	}
	return null;
};

Connector.getArtistTrack = () => {
	getSongInfo();
	return songInfo;
};

/*
	helper functions
*/

function resetSongInfo() {
	songInfo = null;
	lastSongCacheKey = null;
}

function resetVideoInfo() {
	videoInfo = {
		title: '',
		upLoader: '',
		tags: [],
		bgmTag: null,
	};
}

/**
 * Recompute songInfo whenever video metadata or tags change (including SPA navigation and async API updates).
 */
function getSongInfo() {
	const bvid = getBvid();
	const meta = getVideoInfo(bvid);

	if (meta && meta.status === 'loading') {
		songInfo = null;
		lastSongCacheKey = null;
		return;
	}

	const cacheKey = `${bvid ?? ''}|${videoInfo.title}|${videoInfo.upLoader}|${
		videoInfo.bgmTag ?? ''
	}|${videoInfo.tags.join(',')}`;

	if (lastSongCacheKey !== cacheKey) {
		lastSongCacheKey = cacheKey;
		try {
			songInfo = grepSongInfo();
		} catch (err) {
			const error = err as string;
			Util.debugLog(`Error:${error}`, 'error');
			resetSongInfo();
			resetVideoInfo();
		}
	}
}

/**
 * case insensitive filter
 * @param items - tags to be filtered
 * @param filterKeyWords - words that any tag contains word in this array will be removed from output
 * @returns an array of tags does not contain any keywords defined in filterKeyWords
 */
function itemFilter(items: string[], filterKeyWords: string[]) {
	return items.filter(
		(item) =>
			!filterKeyWords.some((keyword) => {
				return item.toLowerCase().includes(keyword.toLowerCase());
			}),
	);
}
/**
 * main function used to get song info.
 * @returns \{artist, track\}
 */
function grepSongInfo() {
	let track: string | null = null;
	let artist: string | null = null;
	const possibleArtist: string[] = [];
	const possibleTrack: string[] = [];

	const filteredTags = itemFilter(videoInfo.tags, filterKeyWords);
	const title = videoInfo.title;

	// possibleArtist array and possibleTrack array is ordered by priority
	let matched: string[] = [];
	// artists
	// if the video title contained 'covered by', the string after it has the biggest chance to be the artist
	matched = getMatchedTextArray(title, coveredByPattern);
	possibleArtist.push(...matched);

	// if the video title contains something warped by 【】 and does not contain filter key words, it has the second biggest chance to be the artist name
	matched = getMatchedTextArray(title, artistPattern);
	possibleArtist.push(...itemFilter(matched, filterKeyWords));

	// the uploader's name has third large chance to be the artist name
	const uploaderName = videoInfo.upLoader;
	possibleArtist.push(uploaderName);

	// tracks
	// if the video title contains something warped by 《》or『』or「」 and does not contain any filter key words in it, it has the largest chance to be the track name
	matched = getMatchedTextArray(title, trackPattern);
	possibleTrack.push(...itemFilter(matched, filterKeyWords));

	// get plain title without any decoration, and analyze it using separator patterns
	const titleWithoutDecoration = title
		.replace(trackPattern, '')
		.replace(artistPattern, '')
		.replace(decorationPattern, '');

	// both
	// the title without any decoration also has a big chance to be track name
	// needs to exclude title that contains separators, otherwise it's repeated
	if (
		!(
			isIncludeElems(title, artistLeftSeparators) ||
			isIncludeElems(title, artistRightSeparators)
		)
	) {
		possibleTrack.push(titleWithoutDecoration);
	}

	artistLeftSeparators.forEach((separator) => {
		const result = extractText(titleWithoutDecoration, separator);
		if (result) {
			const [leftPart, rightPart] = result;
			possibleTrack.push(rightPart);
			possibleArtist.push(leftPart);
		}
	});
	artistRightSeparators.forEach((separator) => {
		const result = extractText(titleWithoutDecoration, separator);
		if (result) {
			const [leftPart, rightPart] = result;
			possibleTrack.push(leftPart);
			possibleArtist.push(rightPart);
		}
	});

	// select
	Util.debugLog(
		`PossibleTrack: ${possibleTrack.toString()}
PossibleArtist: ${possibleArtist.toString()}
FilteredTags: ${filteredTags.toString()}`,
		'log',
	);

	// have tags related to the song, grep info from tag
	if (filteredTags.length !== 0) {
		Util.debugLog(`Filtered tags: ${filteredTags.toString()}`, 'log');

		const matchedArtist = getMatchedTags(possibleArtist, filteredTags);
		artist = getFirstNonNull(matchedArtist);

		const matchedTrack = getMatchedTags(possibleTrack, filteredTags);
		track = getFirstNonNull(matchedTrack);

		Util.debugLog(
			`Matched artist: ${matchedArtist.toString()}
Matched track: ${matchedTrack.toString()}
Filtered tags: ${filteredTags.toString()}`,
		);

		// fallback
		if (!track) {
			// if only have one related tag, it has chance to be the track name
			if (filteredTags.length === 1) {
				track = filteredTags[0];
			}
			// if only have two related tags, it has chance to be the track name and the artist name
			if (filteredTags.length === 2 && artist !== null) {
				const tagWithoutArtist = filteredTags.filter(
					(tag) => tag !== artist,
				);
				track = tagWithoutArtist[0];
			}
		}
		// same as above. if only have two related tags, it has chance to be the track name and the artist name
		if (!artist) {
			if (filteredTags.length === 2 && track !== null) {
				const tagWithoutTrack = filteredTags.filter(
					(tag) => tag !== track,
				);
				artist = tagWithoutTrack[0];
			}
		}
	} else {
		Util.debugLog('have no filtered tag');
	}

	// ensure
	// if the video have a specific bgm tag on it, the tag is the track name for sure
	const bgmTag = videoInfo.bgmTag;
	track = bgmTag ? bgmTag : track;

	// final fallback, if it's hard to find song info from tags, grep it from title
	if (!artist) {
		artist = getFirstNonNull(possibleArtist);
	}
	if (!track) {
		track = getFirstNonNull(possibleTrack);
	}

	return { artist, track };
}

/**
 * extract text using separators
 * @param text - text that needs to be separated
 * @param separator - separator that used to separate the text
 * @returns [left part of the separator, right part of the separator]
 */
function extractText(text: string, separator: string): [string, string] | null {
	const regex = new RegExp(`([^${separator}]+)\\s*${separator}\\s*(.+)`);
	const match = text.match(regex);

	if (match) {
		const leftPart = match[1];
		const rightPart = match[2];
		return [leftPart, rightPart];
	}

	return null;
}

/**
 * get first non-none elem in the array
 * @returns the first non-none in arr
 */
function getFirstNonNull(arr: (string | null)[]): string | null {
	for (const element of arr) {
		if (element) {
			return element;
		}
	}
	return null;
}

/**
 * case insensitive match
 * @returns tags that be contained in any elem in textFragment array
 */
function getMatchedTags(
	textFragment: (string | null)[],
	tags: string[],
): string[] {
	const matchedTags: string[] = [];
	// Traversing as textFragment's order
	if (textFragment) {
		textFragment.forEach((fragment) => {
			tags.forEach((tag) => {
				if (
					fragment &&
					fragment.toLowerCase().includes(tag.toLowerCase()) &&
					!matchedTags.includes(tag)
				) {
					matchedTags.push(tag);
				}
			});
		});
	}
	return matchedTags;
}

/**
 * @returns an array with text matched with regex pattern
 */
function getMatchedTextArray(text: string, pattern: RegExp): string[] {
	let match;
	const matchedArray: string[] = [];

	if (pattern.global) {
		pattern.lastIndex = 0;
		while ((match = pattern.exec(text)) !== null) {
			matchedArray.push(match[1]);
		}
	} else {
		match = text.match(pattern);
		if (match) {
			matchedArray.push(match[1]);
		}
	}

	return matchedArray;
}

/**
 * case insensitive filter
 * @returns bool, true if the item contains an elem in the elemList
 */
function isIncludeElems(item: string, elemList: string[]) {
	return elemList.some((elem) =>
		item.toLowerCase().includes(elem.toLowerCase()),
	);
}
