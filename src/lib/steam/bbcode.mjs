const CLAN_IMAGE_ROOT = 'https://clan.fastly.steamstatic.com/images';

const INLINE_TAGS = new Map([
	['b', ['<b>', '</b>']],
	['strong', ['<b>', '</b>']],
	['i', ['<i>', '</i>']],
	['em', ['<i>', '</i>']],
	['u', ['<u>', '</u>']],
	['s', ['<s>', '</s>']],
	['strike', ['<s>', '</s>']],
	['p', ['<p>', '</p>']],
	['h1', ['<h1>', '</h1>']],
	['h2', ['<h2>', '</h2>']],
	['h3', ['<h3>', '</h3>']],
	['h4', ['<h4>', '</h4>']],
	['h5', ['<h5>', '</h5>']],
	['h6', ['<h6>', '</h6>']],
	['quote', ['<blockquote>', '</blockquote>']],
	['spoiler', ['<details><summary>Spoiler</summary><div>', '</div></details>']],
	['code', ['<pre><code>', '</code></pre>']],
	['table', ['<table>', '</table>']],
	['tr', ['<tr>', '</tr>']],
	['td', ['<td>', '</td>']],
	['th', ['<th>', '</th>']],
]);

const escapeHtml = (value) =>
	String(value ?? '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;');

const escapeAttribute = (value) =>
	escapeHtml(value)
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');

const normalizeUrl = (value) => {
	if (typeof value !== 'string') {
		return '';
	}
	let candidate = value.trim().replace(/^["']|["']$/g, '');
	if (!candidate) {
		return '';
	}
	if (candidate.startsWith('//')) {
		candidate = `https:${candidate}`;
	}
	try {
		const url = new URL(candidate);
		if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
			return url.href;
		}
	} catch {
		// Ignore malformed or relative URLs.
	}
	return '';
};

const parseToken = (token) => {
	if (token === '*') {
		return { closing: false, name: '*', value: '' };
	}
	const closing = token.startsWith('/');
	const body = closing ? token.slice(1) : token;
	const equals = body.indexOf('=');
	const name = (equals === -1 ? body : body.slice(0, equals)).trim().toLowerCase();
	const value = equals === -1 ? '' : body.slice(equals + 1);
	return { closing, name, value };
};

const findLastIndex = (items, predicate) => {
	for (let index = items.length - 1; index >= 0; index -= 1) {
		if (predicate(items[index])) {
			return index;
		}
	}
	return -1;
};

/**
 * Convert the subset of Steam announcement BBCode used by the news API into
 * safe HTML. Unknown tags are stripped and text is always HTML-escaped.
 */
export const bbcodeToHtml = (input) => {
	const source = String(input ?? '').replaceAll('{STEAM_CLAN_IMAGE}', CLAN_IMAGE_ROOT);
	const stack = [];
	let output = '';
	let index = 0;

	const appendText = (text) => {
		if (!text) {
			return;
		}
		const inPre = stack.some((entry) => entry.name === 'code');
		const activeList = findLastIndex(stack, (entry) => entry.name === 'list') !== -1;
		if (activeList && !inPre && /^\s*$/.test(text)) {
			return;
		}
		output += escapeHtml(text).replace(/\r\n?/g, '\n').replace(/\n/g, inPre ? '\n' : '<br>');
	};

	const closeEntry = (entry) => {
		if (entry.name === 'list') {
			if (entry.liOpen) {
				output += '</li>';
			}
			output += entry.close;
			return;
		}
		output += entry.close;
	};

	const closeTop = () => {
		const entry = stack.pop();
		if (entry) {
			closeEntry(entry);
		}
	};

	const closeNamed = (name) => {
		const position = findLastIndex(stack, (entry) => entry.name === name);
		if (position === -1) {
			return;
		}
		while (stack.length > position + 1) {
			closeTop();
		}
		closeTop();
	};

	while (index < source.length) {
		const open = source.indexOf('[', index);
		if (open === -1) {
			appendText(source.slice(index));
			break;
		}
		appendText(source.slice(index, open));
		const close = source.indexOf(']', open + 1);
		if (close === -1) {
			appendText(source.slice(open));
			break;
		}

		const token = source.slice(open + 1, close);
		index = close + 1;
		const { closing, name, value } = parseToken(token);

		if (!name) {
			continue;
		}

		if (!closing && name === 'img') {
			const end = source.toLowerCase().indexOf('[/img]', index);
			if (end === -1) {
				continue;
			}
			const raw = source.slice(index, end);
			index = end + '[/img]'.length;
			const url = normalizeUrl(value || raw);
			if (url) {
				output += `<img src="${escapeAttribute(url)}" alt="" loading="lazy" />`;
			} else {
				appendText(raw);
			}
			continue;
		}

		if (!closing && name === 'url' && !value) {
			const end = source.toLowerCase().indexOf('[/url]', index);
			if (end === -1) {
				continue;
			}
			const inner = source.slice(index, end);
			index = end + '[/url]'.length;
			const url = normalizeUrl(inner);
			if (url) {
				output += `<a href="${escapeAttribute(url)}" rel="noopener noreferrer" target="_blank">${escapeHtml(inner)}</a>`;
			} else {
				appendText(inner);
			}
			continue;
		}

		if (!closing && name === 'previewyoutube') {
			const videoId = value.split(';')[0].trim();
			if (/^[\w-]{1,64}$/.test(videoId)) {
				output += `<iframe src="https://www.youtube-nocookie.com/embed/${escapeAttribute(videoId)}" title="YouTube video player" loading="lazy" allowfullscreen></iframe>`;
			}
			stack.push({ name: 'previewyoutube', close: '' });
			continue;
		}

		if (closing) {
			if (name === 'list' || name === 'olist') {
				const position = findLastIndex(stack, (entry) => entry.name === 'list');
				if (position !== -1) {
					while (stack.length > position + 1) {
						closeTop();
					}
					closeTop();
				}
				continue;
			}
			closeNamed(name);
			continue;
		}

		if (name === 'hr') {
			output += '<hr>';
			continue;
		}
		if (name === 'br') {
			output += '<br>';
			continue;
		}
		if (name === 'list' || name === 'olist') {
			const listTag = name === 'olist' || value ? 'ol' : 'ul';
			const closeTag = `</${listTag}>`;
			output += `<${listTag}>`;
			stack.push({ name: 'list', close: closeTag, liOpen: false });
			continue;
		}
		if (name === '*') {
			const position = findLastIndex(stack, (entry) => entry.name === 'list');
			if (position === -1) {
				output += '<br>• ';
				continue;
			}
			while (stack.length > position + 1) {
				closeTop();
			}
			const list = stack[position];
			if (list.liOpen) {
				output += '</li>';
			}
			output += '<li>';
			list.liOpen = true;
			continue;
		}
		if (name === 'url') {
			const url = normalizeUrl(value);
			if (!url) {
				stack.push({ name: 'url', close: '' });
				continue;
			}
			output += `<a href="${escapeAttribute(url)}" rel="noopener noreferrer" target="_blank">`;
			stack.push({ name: 'url', close: '</a>' });
			continue;
		}

		const tag = INLINE_TAGS.get(name);
		if (tag) {
			output += tag[0];
			stack.push({ name, close: tag[1] });
			continue;
		}
		// Unknown BBCode tags are ignored; their text content is retained.
	}

	while (stack.length > 0) {
		closeTop();
	}

	return output;
};
