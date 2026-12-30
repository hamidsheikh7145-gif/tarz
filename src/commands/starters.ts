import { db, type CommandRecord } from '../db/database'

export const STARTER_COMMANDS: Omit<CommandRecord, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'cmd_anilist_lookup',
    name: 'Jikan Anime/Manga',
    description: 'Fetches cover, author/studio, episodes/chapters, rating, and summary via Jikan v4 (AniList fallback).',
    icon: 'BookOpen',
    color: '#4A82B5',
    placement: 'vault',
    enabled: true,
    order: 0,
    code: `const input = await ctx.form([
  { key: 'query', label: 'Title', type: 'text', placeholder: 'e.g. Berserk or Frieren' },
  { key: 'type', label: 'Format', type: 'select', options: ['manga', 'anime'], defaultValue: 'manga' }
]);
if (!input || !input.query?.trim()) return;

const q = input.query.trim();
const kind = input.type;
ctx.log('Querying Jikan v4:', kind, q);

const jikan = await ctx.fetchJSON(
  'https://api.jikan.moe/v4/' + kind + '?q=' + encodeURIComponent(q) + '&limit=1&sfw=true'
);
const item = jikan?.data?.[0];
if (!item) {
  ctx.toast('No match found on Jikan');
  return;
}

const isManga = kind === 'manga';
const title = item.title_english || item.title || q;
const creator = isManga
  ? (item.authors || []).map((a) => a.name).join(', ')
  : (item.studios || []).map((s) => s.name).join(', ');
const year = item.year || (isManga ? item.published?.prop?.from?.year : item.aired?.prop?.from?.year) || null;

await ctx.addToVault({
  title,
  shelf: isManga ? 'Manga' : 'Anime',
  status: 'planned',
  rating: typeof item.score === 'number' ? Number(item.score.toFixed(1)) : null,
  progressCurrent: 0,
  progressTotal: isManga ? item.chapters || null : item.episodes || null,
  unit: isManga ? 'Ch' : 'Ep',
  year,
  creator,
  genres: (item.genres || []).map((g) => g.name).slice(0, 4),
  coverUrl: item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || null,
  sourceUrl: item.url || null,
  review: (item.synopsis || '').trim()
});
ctx.log('Saved to Vault:', title);
ctx.toast(\`Added “\${title}” to Vault\`);`,
  },
  {
    id: 'cmd_tvmaze_show',
    name: 'IMDb Movie / Show',
    description: 'Fetches poster, cast/actors, and year from IMDb Suggestion JSON into Movies or Shows.',
    icon: 'Film',
    color: '#E56B52',
    placement: 'vault',
    enabled: true,
    order: 1,
    code: `const query = await ctx.prompt('Movie or Show Title', 'Inception');
if (!query || !query.trim()) return;

const q = query.trim();
const first = (q[0] || 'x').toLowerCase().replace(/[^a-z0-9]/, 'x') || 'x';
ctx.log('Searching IMDb suggestions:', q);

const data = await ctx.fetchJSON(
  'https://v3.sg.media-imdb.com/suggestion/' + first + '/' + encodeURIComponent(q) + '.json'
);
const m = (data?.d || []).find((x) => x.l);
if (!m) {
  ctx.toast('No match found');
  return;
}

const isShow = m.qid === 'tvSeries' || m.qid === 'tvMiniSeries';
const poster = m.i?.imageUrl ? m.i.imageUrl.replace(/\\._V1_.*?\\./, '._V1_UX480_.') : null;

await ctx.addToVault({
  title: m.l,
  shelf: isShow ? 'Shows' : 'Movies',
  status: 'planned',
  rating: null,
  progressCurrent: 0,
  progressTotal: null,
  unit: isShow ? 'Ep' : 'Min',
  year: m.y || null,
  creator: m.s || '',
  coverUrl: poster,
  sourceUrl: m.id ? 'https://www.imdb.com/title/' + m.id + '/' : null,
  review: ''
});
ctx.log('Added from IMDb:', m.l);
ctx.toast(\`Added “\${m.l}” to \${isShow ? 'Shows' : 'Movies'}\`);`,
  },
  {
    id: 'cmd_youtube_card',
    name: 'YouTube Note Card',
    description: 'Fetches video title & channel via oEmbed and inserts a heading + tap-to-play embed.',
    icon: 'Video',
    color: '#C68535',
    placement: 'editor',
    enabled: true,
    order: 2,
    code: `const url = await ctx.prompt('YouTube URL', 'https://youtu.be/');
if (!url || !url.trim()) return;

let title = 'YouTube Video';
let author = '';
try {
  const oembed = await ctx.fetchJSON(
    'https://www.youtube.com/oembed?url=' + encodeURIComponent(url.trim()) + '&format=json'
  );
  title = oembed.title || title;
  author = oembed.author_name || '';
} catch (err) {
  ctx.log('oEmbed skipped:', err?.message || err);
}

const snippet = \`\\n## \${title}\\n\${author ? \`*Channel: \${author}*\\n\` : ''}\\n\${url.trim()}\\n\`;
ctx.insertText(snippet);
ctx.log('Inserted YouTube card:', title);
ctx.toast('Inserted YouTube note card');`,
  },
]

export async function ensureDefaultCommandsSeeded(): Promise<void> {
  await db.open()
  const count = await db.commands.count()
  if (count > 0) return
  const now = Date.now()
  await db.commands.bulkPut(
    STARTER_COMMANDS.map((c) => ({ ...c, createdAt: now, updatedAt: now }))
  )
}

export const COMMAND_HELPER_SNIPPETS: { label: string; snippet: string }[] = [
  {
    label: 'ctx.prompt',
    snippet: `const val = await ctx.prompt('Enter value', '');\n`,
  },
  {
    label: 'ctx.fetch',
    snippet: `const res = await ctx.fetch('https://example.com');\nctx.log(res.status);\n`,
  },
  {
    label: 'ctx.fetchHTML',
    snippet: `const { doc } = await ctx.fetchHTML('https://example.com');\nconst title = doc.querySelector('h1')?.textContent?.trim();\nctx.log(title);\n`,
  },
  {
    label: 'ctx.fetchJSON',
    snippet: `const data = await ctx.fetchJSON('https://api.example.com/item');\nctx.log(data);\n`,
  },
  {
    label: 'ctx.addToVault',
    snippet: `await ctx.addToVault({\n  title: 'Title',\n  shelf: 'Movies',\n  status: 'planned',\n  year: 2025,\n  creator: 'Director / Cast',\n  coverUrl: null\n});\n`,
  },
  {
    label: 'ctx.insertText',
    snippet: `ctx.insertText('\\n## Section\\n- Item\\n');\n`,
  },
  {
    label: 'ctx.saveImage',
    snippet: `const mediaRef = await ctx.saveImage('https://example.com/cover.jpg');\nctx.insertText(\`![cover](\${mediaRef})\`);\n`,
  },
  {
    label: 'ctx.toast',
    snippet: `ctx.toast('Done!');\n`,
  },
]
