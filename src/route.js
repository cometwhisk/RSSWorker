import { Hono } from 'hono';
import steam_news from './lib/steam/news';
import twitch_live from './lib/twitch/live';
import weibo_user from './lib/weibo/user';

const route = new Hono();

let plugins = [twitch_live, weibo_user, steam_news];

for (let plugin of plugins) {
	plugin.setup(route);
}

export default route;
