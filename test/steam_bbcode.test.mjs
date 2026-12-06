import test from 'node:test';
import assert from 'node:assert/strict';

import { bbcodeToHtml } from '../src/lib/steam/bbcode.mjs';

test('renders common Steam announcement formatting as safe HTML', () => {
	const html = bbcodeToHtml([
		'Hello [b]world[/b]',
		'[list][*]One[*]Two[/list]',
		'[url=https://example.com/a?x=1&y=2]Link[/url]',
		'[img]{STEAM_CLAN_IMAGE}/123/pic.jpg[/img]',
		'[previewyoutube=abc;full][/previewyoutube]',
		'<script>alert(1)</script>',
	].join('\n'));

	assert.match(html, /Hello <b>world<\/b>/);
	assert.match(html, /<ul><li>One<\/li><li>Two<\/li><\/ul>/);
	assert.match(html, /<a href="https:\/\/example\.com\/a\?x=1&amp;y=2"/);
	assert.match(html, /<img src="https:\/\/clan\.fastly\.steamstatic\.com\/images\/123\/pic\.jpg"/);
	assert.match(html, /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/abc"/);
	assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
	assert.doesNotMatch(html, /<script>/);
});

test('supports ordered lists, bare URL tags, and paragraph tags', () => {
	const html = bbcodeToHtml('[p]Intro[/p][list=1][*]First[*]Second[/list][url]https://example.com/[/url]');
	assert.match(html, /<p>Intro<\/p>/);
	assert.match(html, /<ol><li>First<\/li><li>Second<\/li><\/ol>/);
	assert.match(html, /<a href="https:\/\/example\.com\/"/);
});

test('drops unsafe URLs while retaining their text and ignores unknown tags', () => {
	const html = bbcodeToHtml('[url=javascript:alert(1)]bad[/url] [foo]bar[/foo] [img=javascript:alert(1)]alt[/img]');
	assert.doesNotMatch(html, /javascript:/);
	assert.match(html, /bad/);
	assert.match(html, /bar/);
	assert.match(html, /alt/);
});

test('closes malformed nested markup instead of leaking tags', () => {
	const html = bbcodeToHtml('[b]unclosed [list][*]one[/list]');
	assert.equal((html.match(/<b>/g) || []).length, 1);
	assert.equal((html.match(/<\/b>/g) || []).length, 1);
	assert.match(html, /<\/ul>/);
});
