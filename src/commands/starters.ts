import { db, type CommandRecord } from '../db/database'

export const STARTER_COMMANDS: Omit<CommandRecord, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'cmd_anilist_lookup',
    name: 'AniList Manga/Anime',
    description: 'Fetches cover, year, chapters/episodes, genres, and summary into Vault via AniList GraphQL.',
    icon: 'BookOpen',
    color: '#4A82B5',
    placement: 'vault',
    enabled: true,
    order: 0,
    code: `const input = await ctx.form([
  { key: 'query', label: 'Title', type: 'text', placeholder: 'e.g. Berserk or Frieren' },
  { key: 'type', label: 'Format', type: 'select', options: ['MANGA', 'ANIME'], defaultValue: 'MANGA' }
]);
if (!input || !input.query?.trim()) return;

ctx.log('Querying AniList for:', input.query);
const gql = \`
query ($search: String, $type: MediaType) {
  Media(search: $search, type: $type) {
    title { romaji english }
    description(asHtml: false)
    chapters
    episodes
    averageScore
    seasonYear
    startDate { year }
    genres
    coverImage { large }
    siteUrl
    staff(perPage: 1) { nodes { name { full } } }
  }
}\`;

const res = await ctx.fetchJSON('https://graphql.anilist.co', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  body: JSON.stringify({ query: gql, variables: { search: input.query.trim(), type: input.type } })
});

const m = res?.data?.Media;
if (!m) {
  ctx.toast('No match found on AniList');
  return;
}

const title = m.title?.english || m.title?.romaji || input.query.trim();
const isManga = input.type === 'MANGA';
const total = isManga ? m.chapters : m.episodes;
const cleanDesc = (m.description || '').replace(/<[^>]+>/g, '').trim();

await ctx.addToVault({
  title,
  altTitle: m.title?.romaji && m.title.romaji !== title ? m.title.romaji : '',
  shelf: isManga ? 'Manga' : 'Anime',
  status: 'planned',
  rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
  progressCurrent: 0,
  progressTotal: total || null,
  unit: isManga ? 'Ch' : 'Ep',
  year: m.seasonYear || m.startDate?.year || null,
  creator: m.staff?.nodes?.[0]?.name?.full || '',
  genres: Array.isArray(m.genres) ? m.genres.slice(0, 5) : [],
  coverUrl: m.coverImage?.large || null,
  sourceUrl: m.siteUrl || null,
  review: cleanDesc
});
ctx.log('Saved to Vault:', title);
ctx.toast(\`Added “\${title}” to Vault\`);`,
  },
  {
    id: 'cmd_tvmaze_show',
    name: 'TVMaze Show',
    description: 'Fetches TV show cover, rating, genres, year, and summary into your Shows shelf.',
    icon: 'Film',
    color: '#E56B52',
    placement: 'vault',
    enabled: true,
    order: 1,
    code: `const query = await ctx.prompt('Show Title', 'Severance');
if (!query || !query.trim()) return;

ctx.log('Searching TVMaze:', query);
const data = await ctx.fetchJSON(
  'https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(query.trim())
);
if (!data || !data.name) {
  ctx.toast('Show not found on TVMaze');
  return;
}

const summary = (data.summary || '').replace(/<[^>]+>/g, '').trim();
const year = data.premiered ? parseInt(data.premiered.slice(0, 4), 10) : null;

await ctx.addToVault({
  title: data.name,
  shelf: 'Shows',
  status: 'planned',
  rating: data.rating?.average ?? null,
  progressCurrent: 0,
  progressTotal: null,
  unit: 'Ep',
  year: Number.isFinite(year) ? year : null,
  creator: data.network?.name || data.webChannel?.name || '',
  genres: Array.isArray(data.genres) ? data.genres : [],
  coverUrl: data.image?.original || data.image?.medium || null,
  sourceUrl: data.url || null,
  review: summary
});
ctx.log('Added show:', data.name);
ctx.toast(\`Added “\${data.name}” to Shows\`);`,
  },
  {
    id: 'cmd_youtube_card',
    name: 'YouTube Note Card',
    description: 'Fetches video title & channel via oEmbed and inserts a heading + tap-to-play embed.',
    icon: 'Youtube',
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
    'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url.trim())
  );
  if (oembed?.title) title = oembed.title;
  if (oembed?.author_name) author = oembed.author_name;
} catch (err) {
  ctx.log('oEmbed fallback:', err?.message || err);
}

const metaLine = author ? \`**Channel:** \${author}\\n\\n\` : '';
const snippet = \`\\n## \${title}\\n\${metaLine}\${url.trim()}\\n\`;
ctx.insertText(snippet);
ctx.toast('Inserted YouTube card');`,
  },
]

export async function ensureDefaultCommandsSeeded(): Promise<void> {
  await db.open()
  const count = await db.commands.count()
  if (count === 0) {
    const now = Date.now()
    await db.commands.bulkPut(
      STARTER_COMMANDS.map((c) => ({ ...c, createdAt: now, updatedAt: now }))
    )
  }
}

export const COMMAND_HELPER_SNIPPETS: { label: string; snippet: string }[] = [
  { label: 'ctx.prompt', snippet: `const val = await ctx.prompt('Title', '');\n` },
  { label: 'ctx.fetch', snippet: `const res = await ctx.fetch('https://example.com');\n` },
  { label: 'ctx.fetchHTML', snippet: `const { doc, status } = await ctx.fetchHTML('https://example.com');\nconst title = doc.querySelector('title')?.textContent;\n` },
  { label: 'ctx.fetchJSON', snippet: `const data = await ctx.fetchJSON('https://api.example.com/data');\nctx.log(data);\n` },
  { label: 'ctx.addToVault', snippet: `await ctx.addToVault({\n  title: '',\n  shelf: 'Movies',\n  status: 'planned',\n  rating: null,\n  coverUrl: null,\n  review: ''\n});\n` },
  { label: 'ctx.insertText', snippet: `ctx.insertText('\\n## Heading\\n');\n` },
  { label: 'ctx.saveImage', snippet: `const mediaRef = await ctx.saveImage('https://example.com/img.jpg');\n` },
  { label: 'ctx.toast', snippet: `ctx.toast('Done!');\n` },
]
