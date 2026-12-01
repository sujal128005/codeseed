// Builds the blog for search engines: one real HTML page per post (blog/<slug>/index.html),
// a static list on blog.html and the home page, sitemap.xml and robots.txt.
// Run after editing posts.js:  node scripts/build-blog.mjs   (Node 18+, no dependencies)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };
const window = {};
new Function('window', read('config.js'))(window);
new Function('window', read('posts.js'))(window);
const C = window.TATHVI || {}, SITE = (C.siteUrl || '').replace(/\/$/, '');
const posts = (window.TATHVI_POSTS || []).filter(p => p && p.slug && p.title).sort((a, b) => String(b.date).localeCompare(String(a.date)));

// ---------- helpers (same Markdown rules as app.js)
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = s => esc(s)
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\*([^*]+)\*/g, '<em>$1</em>');
const slugify = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function md(src) {
  return String(src || '').trim().split(/\n\s*\n/).map(b => {
    b = b.trim();
    if (/^### /.test(b)) return `<h3>${inline(b.slice(4))}</h3>`;
    if (/^## /.test(b)) return `<h2 id="${slugify(b.slice(3))}">${inline(b.slice(3))}</h2>`;
    if (/^---$/.test(b)) return '<hr>';
    if (/^> /.test(b)) return `<blockquote>${inline(b.replace(/^> ?/gm, ''))}</blockquote>`;
    if (/^- /.test(b)) return `<ul>${b.split(/\n(?=- )/).map(li => `<li>${inline(li.replace(/^- /, ''))}</li>`).join('')}</ul>`;
    return `<p>${inline(b.replace(/\n/g, ' '))}</p>`;
  }).join('\n');
}
const words = p => String(p.body || '').split(/\s+/).filter(Boolean).length;
const mins = p => Math.max(1, Math.round(words(p) / 200));
const fmt = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const no2 = p => p.no ? `No. ${String(p.no).padStart(2, '0')}` : '';
const url = p => `${SITE}/blog/${p.slug}/`;
const ogImg = p => fs.existsSync(path.join(root, `assets/blog/${p.slug}.jpg`)) ? `${SITE}/assets/blog/${p.slug}.jpg` : `${SITE}/assets/og-image.jpg`;
const ytId = u => (String(u || '').match(/(?:shorts\/|v=|youtu\.be\/)([\w-]{11})/) || [])[1];
const ICON = {
  youtube: '<svg class="yt-ico" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="4.5" width="21" height="15" rx="4.5"/><path d="M10 8.8v6.4l5.6-3.2z"/></svg>',
  instagram: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/></svg>',
  facebook: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v4h2.5v8h4v-8h3l.5-4h-3.5V8.9c0-.6.3-.9 1-.9z"/></svg>',
};
const PLAT = [['youtube', 'Watch on YouTube', 'YouTube'], ['instagram', 'View on Instagram', 'Instagram'], ['facebook', 'View on Facebook', 'Facebook']];
const buttons = p => `<div class="plat">${PLAT.map(([k, label]) => (p.links || {})[k]
  ? `<a class="pbtn p-${k}" href="${esc(p.links[k])}" target="_blank" rel="noopener">${ICON[k]}<span>${label}</span></a>`
  : `<span class="pbtn p-${k} off" title="Not posted yet">${ICON[k]}<span>${label}</span><em>Coming soon</em></span>`).join('')}</div>`;
const dots = p => `<span class="pdots">${PLAT.filter(([k]) => (p.links || {})[k]).map(([k, , n]) => `<span class="pdot p-${k}" title="${n}">${ICON[k]}</span>`).join('')}</span>`;

// ---------- the static post card (same markup as app.js)
const card = (p, prefix = '') => `<article class="pcard"><a class="pcover" href="${prefix}blog/${p.slug}/" aria-hidden="true" tabindex="-1"><span class="pno">${no2(p)}</span><span class="ptopic">${esc(p.topic || '')}</span></a>` +
  `<div class="pbody"><div class="eyebrow">${esc(p.topic || 'Blog')}</div><h3><a href="${prefix}blog/${p.slug}/">${esc(p.title)}</a></h3>` +
  (p.dek ? `<p class="pdek">${esc(p.dek)}</p>` : '') +
  `<div class="pfoot"><span class="meta">${fmt(p.date)} · ${mins(p)} min read</span>${dots(p)}<a class="link-more" href="${prefix}blog/${p.slug}/">Read <span aria-hidden="true">→</span></a></div></div></article>`;
const list = ps => `<div class="plist">${ps.map(p => card(p)).join('')}</div>`;
const between = (s, id, html) => {
  const re = new RegExp(`(<div id="${id}"[^>]*>)[\\s\\S]*?(</div><!--/${id}-->)`);
  if (re.test(s)) return s.replace(re, `$1${html}$2`);
  return s.replace(new RegExp(`(<div id="${id}"[^>]*>)</div>`), `$1${html}</div><!--/${id}-->`);
};

// ---------- per-post pages
const shell = read('post.html');
for (const [i, p] of posts.entries()) {
  const title = `${p.seoTitle || p.title} | Tathvi`, desc = p.description || p.dek || '';
  const vid = ytId((p.links || {}).youtube), isShort = /shorts\//.test((p.links || {}).youtube || '');
  const ld = [{
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.seoTitle || p.title, name: p.title, description: desc,
    datePublished: p.date, dateModified: p.updated || p.date, inLanguage: 'en-IN', wordCount: words(p), articleSection: p.topic,
    keywords: p.keywords || undefined, image: [ogImg(p)], url: url(p), mainEntityOfPage: { '@type': 'WebPage', '@id': url(p) },
    author: { '@type': 'Person', name: 'Sujal Negi', url: `${SITE}/sujal.html` },
    publisher: { '@type': 'Organization', name: 'Tathvi', url: SITE + '/', logo: { '@type': 'ImageObject', url: `${SITE}/assets/apple-touch-icon.png` } },
    sameAs: Object.values(p.links || {}).filter(Boolean),
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE}/blog.html` },
      { '@type': 'ListItem', position: 3, name: p.title, item: url(p) }],
  }];
  if (vid) ld.push({ '@context': 'https://schema.org', '@type': 'VideoObject', name: p.seoTitle || p.title, description: desc,
    thumbnailUrl: [`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`], uploadDate: p.videoDate || `${p.date}T00:00:00+05:30`,
    contentUrl: p.links.youtube, embedUrl: `https://www.youtube.com/embed/${vid}` });
  const head = `<base href="/">
<meta name="theme-color" content="#0D0F21">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${p.keywords ? `<meta name="keywords" content="${esc(p.keywords)}">\n` : ''}<meta name="author" content="Sujal Negi">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${url(p)}">
<meta property="og:site_name" content="Tathvi">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(p.seoTitle || p.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url(p)}">
<meta property="og:image" content="${ogImg(p)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:locale" content="en_IN">
<meta property="article:published_time" content="${p.date}">
<meta property="article:author" content="Sujal Negi">
<meta property="article:section" content="${esc(p.topic || '')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.seoTitle || p.title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${ogImg(p)}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  const player = vid ? `<a class="lite${isShort ? ' short' : ''}" href="${esc(p.links.youtube)}" data-id="${vid}" data-kind="${isShort ? 'short' : 'video'}" aria-label="Play the video: ${esc(p.title)}"><img src="https://i.ytimg.com/vi/${vid}/${isShort ? 'oar2' : 'hqdefault'}.jpg" alt="" loading="lazy" onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${vid}/hqdefault.jpg'"><span class="play"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span></a>` : '';
  const older = posts[i + 1], newer = posts[i - 1];
  const article = `<article class="post" id="post-body" data-static>
  <div class="wrap post-wrap">
<header class="post-head">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><a href="blog.html">Blog</a><span aria-hidden="true">/</span><span>${esc(p.topic || '')}</span></nav>
  <div class="eyebrow">${[esc(p.topic), no2(p)].filter(Boolean).join(' · ')}</div>
  <h1>${esc(p.title)}</h1>
  ${p.dek ? `<p class="post-dek">${esc(p.dek)}</p>` : ''}
  <div class="byline"><img src="assets/sujal-800.jpg" alt="Sujal Negi" width="44" height="44"><div><b>Sujal Negi</b><span class="meta"><time datetime="${p.date}">${fmt(p.date)}</time> · ${mins(p)} min read</span></div></div>
</header>
<aside class="post-watch${vid ? ' has-video' : ''}">${player}<div class="pw-side"><div class="k">Watch this story</div>${buttons(p)}</div></aside>
<div class="post-text">
${md(p.body)}
</div>
${(p.sources || []).length ? `<aside class="post-src"><div class="k">Sources</div><ol>${p.sources.map(s => `<li>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>` : esc(s.label)}</li>`).join('')}</ol></aside>` : ''}
<div class="post-end"><div class="sig">~ Sujal</div>
<div class="post-watch end"><div class="k">Watch, follow, share</div>${buttons(p)}</div>
<p class="post-note">Spotted a mistake? <a href="corrections.html#report">Report it here</a>. Confirmed mistakes go on our Corrections page with the fix and the source.</p></div>
${older || newer ? `<nav class="post-nav" aria-label="More posts">${[older && ['Older', older], newer && ['Newer', newer]].filter(Boolean).map(([k, q]) => `<a href="blog/${q.slug}/"><span class="k">${k}</span><b>${esc(q.title)}</b></a>`).join('')}</nav>` : ''}
<section class="more-posts" aria-label="More from the blog"><div class="np-h"><h2>More from the blog</h2><a class="link-more" href="blog.html">All posts <span aria-hidden="true">→</span></a></div>${posts.length > 1 ? list(posts.filter(q => q !== p).slice(0, 3)) : `<p class="post-note">More posts are coming with every new video. <a href="videos.html">Watch the videos</a>.</p>`}</section>
  </div>
</article>`;
  let s = shell
    .replace(/<title>[\s\S]*?<\/title>[\s\S]*?<meta name="twitter:card"[^>]*>/, head)
    .replace(/<article class="post" id="post-body">[\s\S]*?<\/article>/, article);
  write(`blog/${p.slug}/index.html`, s);
  console.log('page', `blog/${p.slug}/`);
}

// ---------- static lists (crawlable; app.js keeps them interactive)
write('blog.html', between(read('blog.html'), 'blog-body', list(posts)));
write('index.html', between(read('index.html'), 'blog-home-body', list(posts.slice(0, 3))));

// ---------- sitemap + robots
const today = new Date().toISOString().slice(0, 10);
const pages = [['', '1.0', today], ['blog.html', '0.9', posts[0]?.date || today], ['videos.html', '0.8', today], ['corrections.html', '0.6', today], ['about.html', '0.5', today], ['sujal.html', '0.5', today],
  ...posts.map(p => [`blog/${p.slug}/`, '0.9', p.updated || p.date])];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(([u, pr, d]) => `  <url><loc>${SITE}/${u}</loc><lastmod>${d}</lastmod><priority>${pr}</priority></url>`).join('\n')}
</urlset>
`);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`built ${posts.length} post(s), sitemap with ${pages.length} URLs`);
