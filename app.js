/* Tathvi website: renders the auto-updating YouTube + Instagram sections. */
(function () {
  'use strict';
  const C = window.TATHVI || {};
  const demo = C.demo === true || location.hash === '#demo';
  const YT = `https://www.youtube.com/@${C.handle || ''}`;
  const SUB = `${YT}?sub_confirmation=1`;
  const IG = `https://www.instagram.com/${C.instagram || ''}`;
  const $ = s => document.querySelector(s);
  const PLAY = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';

  // ---------- helpers
  function el(tag, attrs = {}, kids = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v);
    }
    (Array.isArray(kids) ? kids : [kids]).forEach(c => c && e.append(c));
    return e;
  }
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  function ago(iso) {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (!isFinite(s)) return '';
    const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    for (const [u, n] of units) if (Math.abs(s) >= n) return rtf.format(-Math.round(s / n), u);
    return 'just now';
  }
  const nf = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const views = n => (n ? `${nf.format(n)} view${n === 1 ? '' : 's'}` : '');
  const meta = v => [views(v.views), v.status === 'live' ? 'Streaming now' : v.status === 'upcoming' ? 'Upcoming' : ago(v.published)].filter(Boolean).join(' · ');
  const watchUrl = (v, short) => demo ? YT : short ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;

  function thumbImg(v, kind) {
    // best available YouTube thumbnail, with graceful fallbacks
    const id = v.id, local = !/^https?:/.test(v.thumb || '');
    const tries = local ? [v.thumb] : kind === 'short'
      ? [`https://i.ytimg.com/vi/${id}/oar2.jpg`, `https://i.ytimg.com/vi/${id}/oardefault.jpg`, `https://i.ytimg.com/vi/${id}/hq720.jpg`, v.thumb]
      : [`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${id}/hq720.jpg`, v.thumb];
    const img = el('img', { src: tries[0], alt: '', loading: 'lazy', decoding: 'async' });
    let i = 0;
    img.addEventListener('error', () => { if (++i < tries.length) img.src = tries[i]; });
    // YouTube serves a 120×90 grey placeholder instead of a 404 for missing maxres images
    img.addEventListener('load', () => { if (img.naturalWidth === 120 && ++i < tries.length) img.src = tries[i]; });
    return img;
  }
  function thumb(v, kind, href) {
    const t = el('a', { class: 'thumb', href, 'data-id': v.id, 'data-kind': kind, 'aria-label': `Play: ${v.title}` }, [thumbImg(v, kind)]);
    if (v.status === 'live') t.append(el('span', { class: 'badge live', text: 'Live' }));
    else if (v.status === 'upcoming') t.append(el('span', { class: 'badge up', text: 'Upcoming' }));
    else if (kind === 'short') t.append(el('span', { class: 'badge', text: 'Short' }));
    t.append(el('span', { class: 'play', html: PLAY }));
    return t;
  }
  function vcard(v, kind = 'video') {
    const href = watchUrl(v, kind === 'short');
    const c = el('div', { class: kind === 'short' ? 'scard' : 'vcard' }, [
      thumb(v, kind, href),
      el('div', {}, [el('h3', {}, [el('a', { href, 'data-id': v.id, 'data-kind': kind, text: v.title })]), el('div', { class: 'meta', text: meta(v) })]),
    ]);
    return c;
  }
  function empty(icon, title, text) {
    return el('div', { class: 'empty' }, [
      el('div', { class: 'ico', html: icon }),
      el('div', {}, [el('h3', { text: title }), el('p', { text })]),
      el('a', { class: 'btn btn-ink', href: SUB, html: '<svg class="yt-ico" width="18" height="18" viewBox="0 0 24 24"><rect x="1.5" y="4.5" width="21" height="15" rx="4.5"/><path d="M10 8.8v6.4l5.6-3.2z"/></svg>Subscribe' }),
    ]);
  }
  const ICON_VIDEO = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg>';

  // ---------- data sources
  async function fromApi() {
    const key = C.youtubeApiKey, base = (C.channelId || '').slice(2);
    if (!key || !base) return null;
    const api = (p, q) => fetch(`https://www.googleapis.com/youtube/v3/${p}?${q}&key=${key}`).then(r => r.ok ? r.json() : { items: [] });
    const lists = await Promise.all(['UULF', 'UUSH'].map(pre => api('playlistItems', `part=contentDetails&maxResults=12&playlistId=${pre}${base}`)));
    const ids = [...new Set(lists.flatMap(l => (l.items || []).map(i => i.contentDetails.videoId)))];
    if (!ids.length) return { videos: [], shorts: [] };
    const det = {};
    for (let i = 0; i < ids.length; i += 50) {
      (await api('videos', `part=snippet,statistics,liveStreamingDetails&id=${ids.slice(i, i + 50).join(',')}`)).items.forEach(v => det[v.id] = v);
    }
    const map = l => (l.items || []).map(i => det[i.contentDetails.videoId]).filter(Boolean).map(v => {
      const d = v.liveStreamingDetails || {};
      return { id: v.id, title: v.snippet.title, published: d.actualStartTime || v.snippet.publishedAt, views: +(v.statistics || {}).viewCount || 0,
        thumb: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
        status: v.snippet.liveBroadcastContent === 'live' ? 'live' : v.snippet.liveBroadcastContent === 'upcoming' ? 'upcoming' : '' };
    });
    const [videos, shorts] = lists.map(map);
    return { videos, shorts };
  }
  async function instagramClient() {
    if (!C.beholdFeedUrl) return [];
    try {
      const j = await (await fetch(C.beholdFeedUrl)).json();
      return (Array.isArray(j) ? j : j.posts || []).slice(0, 9).map(p => ({ id: p.id, url: p.permalink,
        img: (p.sizes && p.sizes.medium && p.sizes.medium.mediaUrl) || p.thumbnailUrl || p.mediaUrl, caption: p.prunedCaption || p.caption || '' }));
    } catch (e) { return []; }
  }

  // ---------- renderers (each one only runs if its container is on the current page)
  function feature(v, label) {
    const href = watchUrl(v);
    return el('div', { class: 'feature' }, [
      thumb(v, 'video', href),
      el('div', {}, [
        el('div', { class: 'eyebrow', text: label }),
        el('h3', { style: 'margin-top:14px', text: v.title }),
        el('div', { class: 'meta', text: meta(v) }),
        el('div', { class: 'acts' }, [
          el('a', { class: 'btn btn-ink', href, 'data-id': v.id, 'data-kind': 'video', html: PLAY + (v.status === 'live' ? 'Watch live' : 'Watch now') }),
          el('a', { class: 'btn btn-line', href: YT, text: 'Open YouTube' }),
        ]),
      ]),
    ]);
  }
  function renderVideos(F) {
    const box = $('#videos-body'); if (!box) return;
    const v = F.videos || [], limit = +box.dataset.limit || 24;
    if (!v.length) { box.append(empty(ICON_VIDEO, 'The first video is on its way.', 'Subscribe and you’ll be the first to watch it.')); return; }
    const [first, ...rest] = v;
    box.append(feature(first, 'Latest video'));
    if (rest.length) box.append(el('div', { class: 'vgrid' }, rest.slice(0, limit - 1).map(x => vcard(x))));
    const cta = $('#hero-latest');
    if (cta) { cta.href = watchUrl(first); cta.dataset.id = first.id; cta.dataset.kind = 'video'; cta.lastChild.textContent = 'Watch the latest video'; }
  }
  function renderShorts(F) {
    const box = $('#shorts-body'); if (!box) return;
    const s = F.shorts || [], limit = +box.dataset.limit || 30, sec = box.closest('section');
    if (!s.length) {
      if (sec.dataset.hideEmpty !== undefined) sec.classList.add('hidden');
      else box.append(empty(ICON_VIDEO, 'Shorts are coming soon.', 'One story, under a minute. Subscribe to catch the first one.'));
      return;
    }
    sec.classList.remove('hidden');
    box.append(el('div', { class: box.dataset.layout === 'grid' ? 'sgrid' : 'srow' }, s.slice(0, limit).map(x => vcard(x, 'short'))));
  }
  function renderInstagram(F) {
    const box = $('#ig-body'); if (!box) return;
    const posts = F.instagram || [];
    if (posts.length) {
      box.append(el('div', { class: 'igrid' }, posts.slice(0, 6).map(p =>
        el('a', { href: demo ? IG : p.url, 'aria-label': p.caption ? `Instagram post: ${p.caption.slice(0, 80)}` : 'Instagram post' },
          [el('img', { src: p.img, alt: '', loading: 'lazy' })]))));
    }
    box.append(el('div', { class: 'ig-follow', style: posts.length ? 'margin-top:28px' : '' }, [
      el('div', { class: 'av', html: document.querySelector('.brand .mark').outerHTML.replace(/width="\d+"/, 'width="34"').replace(/height="\d+"/, 'height="34"') }),
      el('div', { style: 'flex:1;min-width:200px' }, [el('div', { class: 'h', text: '@' + (C.instagram || '') }),
        el('p', { text: 'Quick facts, behind the scenes, and what’s coming next.' })]),
      el('a', { class: 'btn btn-white', href: IG, text: 'Follow on Instagram' }),
    ]));
  }

  // ---------- corrections (data in corrections.js)
  const CORR = () => (demo ? (window.TATHVI_DEMO || {}).corrections : window.TATHVI_CORRECTIONS) || [];
  const secs = t => String(t || '').split(':').reduce((a, n) => a * 60 + (+n || 0), 0);
  const fmtDate = d => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };
  function renderCorrections() {
    const box = $('#corrections-body'); if (!box) return;
    const list = CORR().filter(c => c && (c.fixes || []).length).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!list.length) {
      box.append(el('div', { class: 'empty' }, [
        el('div', { class: 'ico', html: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' }),
        el('div', {}, [el('h3', { text: 'No corrections so far.' }), el('p', { text: 'Every fact is checked before a video goes live. Spotted a mistake? Message us on Instagram and it will be listed here with the timestamp.' })]),
        el('a', { class: 'btn btn-ink', href: IG, text: 'Report a mistake' }),
      ]));
      return;
    }
    box.append(el('div', { class: 'corr-list' }, list.map(c => {
      const url = c.videoId ? `https://www.youtube.com/watch?v=${c.videoId}` : YT;
      const n = c.fixes.length;
      return el('article', { class: 'corr', id: c.videoId ? `c-${c.videoId}` : null }, [
        el('div', { class: 'eyebrow', text: `${n} correction${n === 1 ? '' : 's'}${c.date ? ' · ' + fmtDate(c.date) : ''}` }),
        el('h3', {}, [el('a', { href: url, 'data-id': demo ? null : c.videoId, 'data-kind': 'video', text: c.title || 'Video' })]),
        el('ol', { class: 'corr-fixes' }, c.fixes.map(f => el('li', {}, [
          el('a', { class: 'corr-t', href: c.videoId && !demo ? `${url}&t=${secs(f.time)}s` : url, text: f.time || 'Watch', 'aria-label': `Watch from ${f.time}` }),
          el('div', { class: 'corr-b' }, [
            el('div', { class: 'said' }, [el('span', { class: 'k', text: 'We said' }), el('span', { text: f.said || '' })]),
            el('div', { class: 'fix' }, [el('span', { class: 'k', text: 'Correct' }), el('span', { text: f.correct || '' })]),
            f.source ? el('a', { class: 'src', href: f.source, rel: 'noopener', target: '_blank', html: 'Source <span aria-hidden="true">↗</span>' }) : null,
          ]),
        ]))),
      ]);
    })));
  }
  function markCorrected() {
    const ids = new Set(CORR().filter(c => c && c.videoId && (c.fixes || []).length).map(c => c.videoId));
    if (!ids.size) return;
    document.querySelectorAll('.vcard, .feature').forEach(card => {
      const a = card.querySelector('a[data-id]'), m = card.querySelector('.meta');
      if (a && m && ids.has(a.dataset.id)) m.append(' · ', el('a', { class: 'corr-note', href: `corrections.html#c-${a.dataset.id}`, text: 'Correction' }));
    });
  }

  // ---------- correction report form (Corrections page)
  function renderCorrForm(F) {
    const form = $('#corr-form'); if (!form) return;
    const sel = $('#cf-video'), msg = $('#cf-msg');
    const all = [...(F.videos || []).map(v => ({ ...v, kind: 'video' })), ...(F.shorts || []).map(v => ({ ...v, kind: 'short' }))]
      .sort((a, b) => String(b.published).localeCompare(String(a.published)));
    sel.replaceChildren(el('option', { value: '', text: all.length ? 'Choose a video (latest first)' : 'Choose a video' }),
      ...all.map(v => el('option', { value: v.id, text: `${v.title}${v.kind === 'short' ? ' · Short' : ''} · ${fmtDate(v.published)}` })),
      el('option', { value: 'other', text: 'Other / not in this list' }));
    const pre = new URLSearchParams(location.search).get('v'); if (pre && all.some(v => v.id === pre)) sel.value = pre;
    const say = (t, kind) => { msg.textContent = t; msg.className = 'cform-msg ' + (kind || ''); };
    // time: two digit-only boxes (minutes : seconds), checked against the type of video
    const mIn = $('#cf-min'), sIn = $('#cf-sec'), hint = $('#cf-time-hint'), HINT = hint.textContent;
    const digits = inp => inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, ''); });
    digits(mIn); digits(sIn);
    mIn.addEventListener('keydown', e => { if (e.key === ':' || e.key === '.') { e.preventDefault(); sIn.focus(); } });
    sIn.addEventListener('blur', () => { if (sIn.value.length === 1) sIn.value = '0' + sIn.value; });
    function checkTime(videoId) {
      const m = mIn.value.trim(), s = sIn.value.trim();
      if (m === '' && s === '') return 'Please add the time in the video, e.g. 2 min 35 sec.';
      if (!/^\d{1,3}$/.test(m || '0') || !/^\d{1,2}$/.test(s || '0')) return 'Use numbers only for minutes and seconds.';
      if (+(s || 0) > 59) return 'Seconds must be between 0 and 59.';
      const v = all.find(x => x.id === videoId), total = +(m || 0) * 60 + +(s || 0);
      if (v && v.kind === 'short' && total > 180) return 'Shorts are at most 3 minutes long. Please check the time.';
      if (total > 6 * 3600) return 'That time looks too long. Please check it.';
      return '';
    }
    const timeStr = () => `${+(mIn.value || 0)}:${String(+(sIn.value || 0)).padStart(2, '0')}`;
    [mIn, sIn].forEach(i => i.addEventListener('input', () => { $('#cf-time-field').classList.remove('bad'); hint.textContent = HINT; hint.classList.remove('err'); }));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      form.querySelectorAll('.bad').forEach(n => n.classList.remove('bad'));
      const bad = [], tErr = checkTime(d.video);
      if (!d.video) bad.push('cf-video');
      if (tErr) { bad.push('cf-min'); hint.textContent = tErr; hint.classList.add('err'); }
      if (!(d.incorrect || '').trim()) bad.push('cf-wrong');
      if (bad.length) { bad.forEach(id => $('#' + id).closest('.field').classList.add('bad')); $('#' + bad[0]).focus(); say(tErr && bad.length === 1 ? tErr : 'Please fill in the required fields.', 'err'); return; }
      if (d.botcheck) return;
      d.time = timeStr();
      const v = all.find(x => x.id === d.video), title = v ? v.title : 'Other / not in the list';
      const url = v ? (v.kind === 'short' ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}&t=${secs(d.time)}s`) : '';
      const report = ['Correction report', `Video: ${title}`, url, `Time: ${d.time}`, `What is incorrect: ${d.incorrect}`, `Correct info / source: ${d.correct || '(not given)'}`].filter(Boolean).join('\n');
      const btn = form.querySelector('button[type="submit"]'); btn.disabled = true;
      if (C.correctionsFormKey) {
        say('Sending…');
        try {
          const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ access_key: C.correctionsFormKey, subject: `Correction report: ${title}`, from_name: 'Tathvi website', video: title, video_link: url, time: d.time, incorrect: d.incorrect, correct: d.correct || '(not given)' }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || j.success === false) throw new Error(j.message || 'failed');
          form.replaceChildren(el('div', { class: 'cform-done' }, [el('h3', { text: 'Thank you. Report received.' }),
            el('p', { text: 'We will check it against the sources. If it is a mistake, it will be listed on this page with the fix.' })]));
          return;
        } catch (err) { say('Could not send right now. Please try again in a minute.', 'err'); btn.disabled = false; return; }
      }
      // not connected yet: copy the report and open Instagram
      try { await navigator.clipboard.writeText(report); } catch (err) { /* ignore */ }
      say('Report copied. Paste it in a message to us on Instagram (opening now).', 'ok');
      window.open(IG, '_blank', 'noopener'); btn.disabled = false;
    });
  }

  // ---------- blog (data in posts.js)
  const POSTS = () => (window.TATHVI_POSTS || []).filter(p => p && p.slug && p.title).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const postUrl = p => `blog/${encodeURIComponent(p.slug)}/`;
  const escH = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = s => escH(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  function md(src) {
    return String(src || '').trim().split(/\n\s*\n/).map(b => {
      b = b.trim();
      if (/^### /.test(b)) return `<h3>${inline(b.slice(4))}</h3>`;
      if (/^## /.test(b)) { const t = b.slice(3); return `<h2 id="${t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}">${inline(t)}</h2>`; }
      if (/^---$/.test(b)) return '<hr>';
      if (/^> /.test(b)) return `<blockquote>${inline(b.replace(/^> ?/gm, ''))}</blockquote>`;
      if (/^- /.test(b)) return `<ul>${b.split(/\n(?=- )/).map(li => `<li>${inline(li.replace(/^- /, ''))}</li>`).join('')}</ul>`;
      return `<p>${inline(b.replace(/\n/g, ' '))}</p>`;
    }).join('\n');
  }
  const readMins = p => Math.max(1, Math.round(String(p.body || '').split(/\s+/).length / 200));
  const postMeta = p => [fmtDate(p.date), `${readMins(p)} min read`].filter(Boolean).join(' · ');
  const ICON = {
    youtube: '<svg class="yt-ico" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="4.5" width="21" height="15" rx="4.5"/><path d="M10 8.8v6.4l5.6-3.2z"/></svg>',
    instagram: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/></svg>',
    facebook: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v4h2.5v8h4v-8h3l.5-4h-3.5V8.9c0-.6.3-.9 1-.9z"/></svg>',
  };
  const PLATFORMS = [['youtube', 'Watch on YouTube', 'YouTube'], ['instagram', 'View on Instagram', 'Instagram'], ['facebook', 'View on Facebook', 'Facebook']];
  function platformButtons(p) {
    const L = p.links || {};
    return el('div', { class: 'plat' }, PLATFORMS.map(([k, label]) => L[k]
      ? el('a', { class: `pbtn p-${k}`, href: L[k], target: '_blank', rel: 'noopener', html: `${ICON[k]}<span>${label}</span>` })
      : el('span', { class: `pbtn p-${k} off`, title: 'Not posted yet', html: `${ICON[k]}<span>${label}</span><em>Coming soon</em>` })));
  }
  const dots = p => el('span', { class: 'pdots' }, PLATFORMS.filter(([k]) => (p.links || {})[k]).map(([k, , n]) => el('span', { class: `pdot p-${k}`, title: n, html: ICON[k] })));
  function postCard(p, lead) {
    const no = String(p.no || '').padStart(2, '0');
    return el('article', { class: lead ? 'pcard lead' : 'pcard' }, [
      el('a', { class: 'pcover', href: postUrl(p), 'aria-hidden': 'true', tabindex: '-1' }, [
        el('span', { class: 'pno', text: no ? `No. ${no}` : '' }), el('span', { class: 'ptopic', text: p.topic || '' })]),
      el('div', { class: 'pbody' }, [
        el('div', { class: 'eyebrow', text: p.topic || 'Blog' }),
        el(lead ? 'h2' : 'h3', {}, [el('a', { href: postUrl(p), text: p.title })]),
        p.dek ? el('p', { class: 'pdek', text: p.dek }) : null,
        el('div', { class: 'pfoot' }, [el('span', { class: 'meta', text: postMeta(p) }), dots(p), el('a', { class: 'link-more', href: postUrl(p), html: 'Read <span aria-hidden="true">→</span>' })]),
      ]),
    ]);
  }
  function renderBlog() {
    const box = $('#blog-body'); if (!box) return;
    const all = POSTS();
    if (!all.length) { box.append(el('div', { class: 'empty' }, [el('div', { class: 'ico', html: ICON_VIDEO }), el('div', {}, [el('h3', { text: 'The first post is on its way.' }), el('p', { text: 'Every video gets a written version here.' })])])); return; }
    const topics = [...new Set(all.map(p => p.topic).filter(Boolean))];
    const bar = $('#topics'), count = $('#post-count');
    let cur = decodeURIComponent((location.hash.match(/^#topic=(.+)$/) || [])[1] || '');
    if (!topics.includes(cur)) cur = '';
    function draw() {
      const list = cur ? all.filter(p => p.topic === cur) : all;
      count.textContent = `${list.length} post${list.length === 1 ? '' : 's'}${cur ? ' in ' + cur : ''}`;
      bar.replaceChildren(...['', ...topics].map(t => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === cur), text: t || 'All topics' })));
      bar.querySelectorAll('.chip').forEach((b, i) => b.addEventListener('click', () => { cur = i ? topics[i - 1] : ''; history.replaceState(null, '', cur ? '#topic=' + encodeURIComponent(cur) : location.pathname); draw(); }));
      box.replaceChildren(el('div', { class: 'plist' }, list.map(p => postCard(p, false))));
    }
    draw();
  }
  function renderHomeBlog() {
    const box = $('#blog-home-body'); if (!box) return;
    const all = POSTS();
    if (!all.length) { box.closest('section').classList.add('hidden'); return; }
    box.replaceChildren(el('div', { class: 'plist' }, all.slice(0, 3).map(p => postCard(p, false))));
  }
  function renderPost() {
    const box = $('#post-body'); if (!box || box.hasAttribute('data-static')) return;
    const want = new URLSearchParams(location.search).get('p');
    if (want && POSTS().some(p => p.slug === want)) { location.replace(`blog/${encodeURIComponent(want)}/`); return; }
    const all = POSTS(), slug = new URLSearchParams(location.search).get('p'), i = all.findIndex(p => p.slug === slug), p = all[i];
    const wrap = box.querySelector('.post-wrap');
    if (!p) { wrap.replaceChildren(el('div', { class: 'post-missing' }, [el('h1', { text: 'Post not found.' }), el('p', {}, [el('a', { class: 'link-more', href: 'blog.html', text: '← All posts' })])])); return; }
    document.title = `${p.title} · Tathvi`;
    const md_ = document.querySelector('meta[name="description"]'); if (md_ && p.dek) md_.content = p.dek;
    const head = el('header', { class: 'post-head' }, [
      el('a', { class: 'back', href: 'blog.html', html: '<span aria-hidden="true">←</span> All posts' }),
      el('div', { class: 'eyebrow', text: [p.topic, p.no ? `No. ${String(p.no).padStart(2, '0')}` : ''].filter(Boolean).join(' · ') }),
      el('h1', { text: p.title }),
      p.dek ? el('p', { class: 'post-dek', text: p.dek }) : null,
      el('div', { class: 'byline' }, [el('img', { src: 'assets/sujal-800.jpg', alt: '', width: 44, height: 44 }),
        el('div', {}, [el('b', { text: 'Sujal Negi' }), el('span', { class: 'meta', text: postMeta(p) })])]),
    ]);
    const watch = el('aside', { class: 'post-watch' }, [el('div', { class: 'k', text: 'Watch this story' }), platformButtons(p)]);
    const body = el('div', { class: 'post-text', html: md(p.body) });
    const kids = [head, watch, body];
    if ((p.sources || []).length) kids.push(el('aside', { class: 'post-src' }, [el('div', { class: 'k', text: 'Sources' }),
      el('ol', {}, p.sources.map(s => el('li', {}, s.url ? [el('a', { href: s.url, target: '_blank', rel: 'noopener', text: s.label })] : [s.label])))]));
    kids.push(el('div', { class: 'post-end' }, [el('div', { class: 'sig', text: '~ Sujal' }),
      el('div', { class: 'post-watch end' }, [el('div', { class: 'k', text: 'Watch, follow, share' }), platformButtons(p)]),
      el('p', { class: 'post-note', html: 'Spotted a mistake? It goes on our <a href="corrections.html">Corrections</a> page with the fix and the source.' })]));
    const nav = [all[i + 1] && ['Older', all[i + 1]], all[i - 1] && ['Newer', all[i - 1]]].filter(Boolean);
    if (nav.length) kids.push(el('nav', { class: 'post-nav', 'aria-label': 'More posts' }, nav.map(([k, q]) => el('a', { href: postUrl(q) }, [el('span', { class: 'k', text: k }), el('b', { text: q.title })]))));
    wrap.replaceChildren(...kids);
  }

  // ---------- mobile menu
  (function menu() {
    const btn = $('#menu-btn'), nav = $('.nav');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); btn.focus(); } });
  })();

  // ---------- player (opens videos on the page instead of leaving the site)
  const dlg = $('#player');
  function openPlayer(id, kind) {
    dlg.classList.toggle('short', kind === 'short');
    dlg.querySelector('.frame').replaceChildren(el('iframe', {
      src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
      title: 'YouTube video player', allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share', allowfullscreen: '' }));
    dlg.showModal();
  }
  function closePlayer() { dlg.close(); }
  dlg.addEventListener('close', () => dlg.querySelector('.frame').replaceChildren());
  dlg.addEventListener('click', e => { if (e.target === dlg) closePlayer(); });
  dlg.querySelector('.x').addEventListener('click', closePlayer);
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-id]');
    if (!a || demo || e.metaKey || e.ctrlKey || e.shiftKey || !dlg.showModal) return;
    e.preventDefault(); openPlayer(a.dataset.id, a.dataset.kind);
  });

  // ---------- static links
  document.querySelectorAll('[data-link="youtube"]').forEach(a => a.href = YT);
  document.querySelectorAll('[data-link="subscribe"]').forEach(a => a.href = SUB);
  document.querySelectorAll('[data-link="instagram"]').forEach(a => a.href = IG);
  document.querySelectorAll('[data-link="facebook"]').forEach(a => { if (C.facebook) a.href = C.facebook; else a.remove(); });
  document.querySelectorAll('[data-text="handle"]').forEach(n => n.textContent = '@' + (C.handle || ''));
  $('#year').textContent = new Date().getFullYear();

  // ---------- front page date line
  const today = $('#today');
  if (today) today.textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  // ---------- go
  (async function init() {
    let F = demo ? window.TATHVI_DEMO : window.TATHVI_FEED;
    const hasYT = F && ((F.videos || []).length || (F.shorts || []).length);
    if (!demo && !hasYT && C.youtubeApiKey) {
      try { F = Object.assign({}, F || {}, await fromApi()); } catch (e) { /* stay with what we have */ }
    }
    F = F || {};
    if (!demo && !(F.instagram || []).length) F.instagram = await instagramClient();
    renderVideos(F); renderShorts(F); renderInstagram(F); renderCorrections(); markCorrected(); renderCorrForm(F); renderBlog(); renderHomeBlog(); renderPost();
    if (F.updated && !demo && $('#updated')) $('#updated').textContent = `Videos updated ${ago(F.updated)}`;
  })();
})();
