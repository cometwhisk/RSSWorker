import { bbcodeToHtml } from './bbcode.mjs';

const STEAM_API_URL = 'https://store.steampowered.com/events/ajaxgetpartnereventspageable/';
const STEAM_COMMUNITY_ROOT = 'https://steamcommunity.com';
const STEAM_CLAN_IMAGE_ROOT = 'https://clan.fastly.steamstatic.com/images';
const STEAM_SHARED_IMAGE_ROOT = 'https://shared.fastly.steamstatic.com';
const DEFAULT_LANGUAGE = 'english';
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 100;
const REQUEST_TIMEOUT_MS = 10_000;

export const STEAM_LANGUAGES = Object.freeze({
	english: 'en',
	spanish: 'es',
	french: 'fr',
	italian: 'it',
	german: 'de',
	greek: 'el',
	koreana: 'ko',
	korean: 'ko',
	schinese: 'zh-Hans',
	tchinese: 'zh-Hant',
	russian: 'ru',
	thai: 'th',
	japanese: 'ja',
	portuguese: 'pt-PT',
	brazilian: 'pt-BR',
	polish: 'pl',
	danish: 'da',
	dutch: 'nl',
	finnish: 'fi',
	norwegian: 'no',
	swedish: 'sv',
	czech: 'cs',
	hungarian: 'hu',
	romanian: 'ro',
	bulgarian: 'bg',
	turkish: 'tr',
	ukrainian: 'uk',
	vietnamese: 'vi',
	latam: 'es-419',
	arabic: 'ar',
});

export class InvalidSteamAppIdError extends Error {
	constructor() {
		super('Invalid Steam app ID');
		this.name = 'InvalidSteamAppIdError';
	}
}

export class InvalidSteamLanguageError extends Error {
	constructor() {
		super('Invalid Steam language');
		this.name = 'InvalidSteamLanguageError';
	}
}

export class SteamNewsRequestError extends Error {
	constructor() {
		super('Steam news request failed');
		this.name = 'SteamNewsRequestError';
	}
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const sanitizeXmlCharacters = (value) => {
	let sanitized = '';
	for (const character of String(value ?? '')) {
		const codePoint = character.codePointAt(0);
		if (
			codePoint === 0x09 ||
			codePoint === 0x0a ||
			codePoint === 0x0d ||
			(codePoint >= 0x20 && codePoint <= 0xd7ff) ||
			(codePoint >= 0xe000 && codePoint <= 0xfffd) ||
			(codePoint >= 0x10000 && codePoint <= 0x10ffff)
		) {
			sanitized += character;
		}
	}
	return sanitized;
};

export const escapeCdata = (value) => sanitizeXmlCharacters(value).replaceAll(']]>', ']]]]><![CDATA[>');

const normalizeAppId = (value) => {
	const appid = String(value ?? '').trim();
	if (!/^\d{1,10}$/.test(appid)) {
		throw new InvalidSteamAppIdError();
	}
	return appid;
};

const normalizeLanguage = (value) => {
	if (value === undefined || value === null || String(value).trim() === '') {
		return DEFAULT_LANGUAGE;
	}
	const language = String(value).trim().toLowerCase();
	if (!Object.hasOwn(STEAM_LANGUAGES, language)) {
		throw new InvalidSteamLanguageError();
	}
	return language;
};

const normalizeLimit = (value) => {
	const limit = Number(value);
	if (!Number.isInteger(limit) || limit < 1) {
		return DEFAULT_LIMIT;
	}
	return Math.min(limit, MAX_LIMIT);
};

const getHttpsUrl = (value) => {
	if (typeof value !== 'string' || !value.trim()) {
		return '';
	}
	try {
		const url = new URL(value);
		return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
	} catch {
		return '';
	}
};

const resolveClanImage = (path, clanId) => {
	if (typeof path !== 'string' || !path.trim()) {
		return '';
	}
	const directUrl = getHttpsUrl(path.trim());
	if (directUrl) {
		return directUrl;
	}
	if (!/^\d+$/.test(String(clanId ?? ''))) {
		return '';
	}
	const normalizedPath = path.trim().replace(/^\/+/, '');
	if (!/^[A-Za-z0-9._~/-]+$/.test(normalizedPath) || normalizedPath.includes('..')) {
		return '';
	}
	return `${STEAM_CLAN_IMAGE_ROOT}/${clanId}/${normalizedPath}`;
};

const parseJsonRecord = (value) => {
	if (isRecord(value)) {
		return value;
	}
	if (typeof value !== 'string' || !value.trim()) {
		return {};
	}
	try {
		const parsed = JSON.parse(value);
		return isRecord(parsed) ? parsed : {};
	} catch {
		return {};
	}
};

const firstString = (value) => (Array.isArray(value) && typeof value[0] === 'string' ? value[0] : '');

const getUnixDate = (...values) => {
	for (const value of values) {
		const timestamp = Number(value);
		if (!Number.isFinite(timestamp) || timestamp <= 0) {
			continue;
		}
		const date = new Date(timestamp * 1000);
		if (!Number.isNaN(date.getTime())) {
			return date.toUTCString();
		}
	}
	return '';
};

const buildItem = (event, appid, language) => {
	if (!isRecord(event) || !isRecord(event.announcement_body)) {
		return null;
	}
	const announcement = event.announcement_body;
	const title = typeof event.event_name === 'string' && event.event_name.trim()
		? event.event_name.trim()
		: (typeof announcement.headline === 'string' ? announcement.headline.trim() : '');
	const gid = String(announcement.gid ?? event.gid ?? '').trim();
	if (!title || !gid) {
		return null;
	}

	const jsondata = parseJsonRecord(event.jsondata);
	const clanId = String(announcement.clanid ?? '').trim();
	const image = resolveClanImage(firstString(jsondata.localized_capsule_image), clanId);
	const langCode = STEAM_LANGUAGES[language] ?? '';
	const body = typeof announcement.body === 'string' ? announcement.body : '';
	const link = `${STEAM_COMMUNITY_ROOT}/games/${appid}/announcements/detail/${encodeURIComponent(gid)}`;
	const categories = Array.isArray(announcement.tags)
		? [...new Set(announcement.tags
			.filter((tag) => typeof tag === 'string' && tag.trim() && tag !== 'mod_reviewed' && !tag.startsWith('ModAct_'))
			.map((tag) => sanitizeXmlCharacters(tag.trim())))]
		: [];

	return {
		title: escapeCdata(title),
		link,
		description: escapeCdata(`<div lang="${langCode}">${bbcodeToHtml(body)}</div>`),
		pubDate: getUnixDate(announcement.posttime, announcement.updatetime, event.rtime32_start_time),
		guid: sanitizeXmlCharacters(gid),
		guidIsNotPermalink: true,
		// Keep this empty so Mustache does not fall back to the channel category.
		category: '',
		categories,
		image,
	};
};

export const getSteamNewsData = async (
	inputAppId,
	inputLanguage = DEFAULT_LANGUAGE,
	{ fetchImpl = globalThis.fetch, limit = DEFAULT_LIMIT } = {},
) => {
	const appid = normalizeAppId(inputAppId);
	const language = normalizeLanguage(inputLanguage);
	const count = normalizeLimit(limit);
	if (typeof fetchImpl !== 'function') {
		throw new SteamNewsRequestError();
	}

	const apiUrl = new URL(STEAM_API_URL);
	apiUrl.search = new URLSearchParams({
		clan_accountid: '0',
		appid,
		offset: '0',
		count: String(count),
		l: language,
	}).toString();

	let response;
	try {
		response = await fetchImpl(apiUrl.href, {
			headers: { Accept: 'application/json' },
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
	} catch {
		throw new SteamNewsRequestError();
	}
	if (!response?.ok) {
		throw new SteamNewsRequestError();
	}

	let payload;
	try {
		payload = await response.json();
	} catch {
		throw new SteamNewsRequestError();
	}
	if (!isRecord(payload) || payload.success === false || !Array.isArray(payload.events)) {
		throw new SteamNewsRequestError();
	}

	const items = payload.events
		.slice(0, count)
		.map((event) => buildItem(event, appid, language))
		.filter(Boolean);

	return {
		title: `App ${appid} News`,
		link: `${STEAM_COMMUNITY_ROOT}/app/${appid}/allnews/`,
		description: `Steam news for app ${appid}`,
		language: STEAM_LANGUAGES[language],
		category: 'game',
		image: `${STEAM_SHARED_IMAGE_ROOT}/store_item_assets/steam/apps/${appid}/hero_capsule.jpg`,
		items,
	};
};
