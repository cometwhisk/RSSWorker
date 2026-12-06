import test from 'node:test';
import assert from 'node:assert/strict';

import {
	escapeCdata,
	getSteamNewsData,
	InvalidSteamAppIdError,
	InvalidSteamLanguageError,
	SteamNewsRequestError,
} from '../src/lib/steam/news-data.mjs';

const sampleBody = [
	'Hello [b]world[/b]',
	'[list][*]One[*]Two[/list]',
	'[url=https://example.com/a?x=1&y=2]Link[/url]',
	'[img]{STEAM_CLAN_IMAGE}/123/pic.jpg[/img]',
	'[previewyoutube=abc;full][/previewyoutube]',
	'<script>alert(1)</script>',
].join('\n');

const sampleEvent = {
	gid: '100',
	event_name: 'Patch ]]> notes',
	jsondata: JSON.stringify({ localized_capsule_image: ['capsule.jpg'] }),
	announcement_body: {
		gid: '100',
		clanid: '123',
		posttime: 1700000000,
		updatetime: 1700000100,
		body: sampleBody,
		tags: ['patch', 'mod_reviewed', 'ModAct_1_2'],
	},
};

const payload = (events = [sampleEvent]) => ({ success: true, events });

const jsonResponse = (body, { ok = true } = {}) => ({
	ok,
	json: async () => body,
});

const createFetcher = (body = payload()) => {
	const calls = [];
	const fetcher = async (url, options) => {
		calls.push({ url, options });
		return jsonResponse(body);
	};
	return { fetcher, calls };
};

test('requests the Steam news API with appid, language, and a bounded count', async () => {
	const { fetcher, calls } = createFetcher();
	const feed = await getSteamNewsData('958260', 'schinese', { fetchImpl: fetcher, limit: 3 });

	assert.equal(calls.length, 1);
	const url = new URL(calls[0].url);
	assert.equal(url.origin + url.pathname, 'https://store.steampowered.com/events/ajaxgetpartnereventspageable/');
	assert.equal(url.searchParams.get('clan_accountid'), '0');
	assert.equal(url.searchParams.get('appid'), '958260');
	assert.equal(url.searchParams.get('offset'), '0');
	assert.equal(url.searchParams.get('count'), '3');
	assert.equal(url.searchParams.get('l'), 'schinese');
	assert.equal(calls[0].options.headers.Accept, 'application/json');
	assert.ok(calls[0].options.signal instanceof AbortSignal);
	assert.equal(feed.language, 'zh-Hans');
});

test('maps Steam announcements to escaped feed items', async () => {
	const { fetcher } = createFetcher();
	const feed = await getSteamNewsData('958260', 'english', { fetchImpl: fetcher });

	assert.equal(feed.title, 'App 958260 News');
	assert.equal(feed.link, 'https://steamcommunity.com/app/958260/allnews/');
	assert.equal(feed.category, 'game');
	assert.equal(feed.image, 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/958260/hero_capsule.jpg');
	assert.equal(feed.items.length, 1);

	const [item] = feed.items;
	assert.equal(item.title, escapeCdata('Patch ]]> notes'));
	assert.equal(item.link, 'https://steamcommunity.com/games/958260/announcements/detail/100');
	assert.equal(item.guid, '100');
	assert.equal(item.guidIsNotPermalink, true);
	assert.equal(item.category, '');
	assert.equal(item.pubDate, new Date(1700000000 * 1000).toUTCString());
	assert.deepEqual(item.categories, ['patch']);
	assert.match(item.description, /<b>world<\/b>/);
	assert.match(item.description, /<ul><li>One<\/li><li>Two<\/li><\/ul>/);
	assert.match(item.description, /<a href="https:\/\/example\.com\/a\?x=1&amp;y=2" rel="noopener noreferrer" target="_blank">Link<\/a>/);
	assert.match(item.description, /<img src="https:\/\/clan\.fastly\.steamstatic\.com\/images\/123\/pic\.jpg"/);
	assert.match(item.description, /https:\/\/www\.youtube-nocookie\.com\/embed\/abc/);
	assert.match(item.description, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
	assert.doesNotMatch(item.description, /<script>/);
});

test('keeps the optional language out of the URL path default', async () => {
	const { fetcher, calls } = createFetcher();
	const feed = await getSteamNewsData('958260', undefined, { fetchImpl: fetcher });
	assert.equal(new URL(calls[0].url).searchParams.get('l'), 'english');
	assert.equal(feed.language, 'en');
});

test('rejects malformed app IDs and unknown languages before fetching', async () => {
	let called = false;
	const fetcher = async () => {
		called = true;
		return jsonResponse(payload());
	};

	for (const appid of ['', '../958260', '958260x', '12345678901']) {
		await assert.rejects(getSteamNewsData(appid, 'english', { fetchImpl: fetcher }), InvalidSteamAppIdError);
	}
	for (const language of ['../english', 'klingon']) {
		await assert.rejects(getSteamNewsData('958260', language, { fetchImpl: fetcher }), InvalidSteamLanguageError);
	}
	assert.equal(called, false);
});

test('clamps the requested count and returns an empty feed for no events', async () => {
	const { fetcher, calls } = createFetcher(payload([]));
	const feed = await getSteamNewsData('958260', 'english', { fetchImpl: fetcher, limit: 500 });
	assert.equal(new URL(calls[0].url).searchParams.get('count'), '100');
	assert.deepEqual(feed.items, []);
});

test('rejects upstream failures and malformed payloads', async () => {
	await assert.rejects(
		getSteamNewsData('958260', 'english', {
			fetchImpl: async () => jsonResponse(payload(), { ok: false }),
		}),
		SteamNewsRequestError,
	);
	await assert.rejects(
		getSteamNewsData('958260', 'english', {
			fetchImpl: async () => ({
				ok: true,
				json: async () => {
					throw new Error('invalid json');
				},
			}),
		}),
		SteamNewsRequestError,
	);
	await assert.rejects(
		getSteamNewsData('958260', 'english', {
			fetchImpl: async () => jsonResponse({ success: false, events: [] }),
		}),
		SteamNewsRequestError,
	);
	await assert.rejects(
		getSteamNewsData('958260', 'english', {
			fetchImpl: async () => jsonResponse({ success: true, events: 'not-an-array' }),
		}),
		SteamNewsRequestError,
	);
});
