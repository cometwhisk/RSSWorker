import { renderRss2 } from '../../utils/util';
import {
	escapeCdata,
	getSteamNewsData,
	InvalidSteamAppIdError,
	InvalidSteamLanguageError,
} from './news-data.mjs';

const parseLimit = (value) => {
	if (value === undefined || value === null || String(value).trim() === '') {
		return 100;
	}
	const limit = Number(value);
	return Number.isInteger(limit) && limit > 0 ? limit : 100;
};

const deal = async (ctx) => {
	let feed;
	try {
		feed = await getSteamNewsData(ctx.req.param('appid'), ctx.req.param('language'), {
			limit: parseLimit(ctx.req.query('limit')),
		});
	} catch (error) {
		if (error instanceof InvalidSteamAppIdError) {
			return ctx.text('Invalid Steam app ID', 400);
		}
		if (error instanceof InvalidSteamLanguageError) {
			return ctx.text('Invalid Steam language', 400);
		}
		return ctx.text('Failed to fetch Steam news', 502);
	}

	const rss = renderRss2({
		title: escapeCdata(feed.title),
		link: feed.link,
		description: feed.description,
		language: feed.language,
		category: feed.category,
		image: feed.image,
		items: feed.items,
	});
	ctx.header('Content-Type', 'application/xml');
	return ctx.body(rss);
};

const setup = (route) => {
	route.get('/steam/news/:appid', deal);
	route.get('/steam/news/:appid/:language', deal);
};

export default { setup };
