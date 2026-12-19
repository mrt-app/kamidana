const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const articleUrls = [];
const allCampaigns = new Map();
const existingPages = new Set([
  '/',
  '/index-en',
  '/koyomi/',
  '/fox-den-story',
  '/fox-den-story-en',
  '/privacy-policy',
  '/privacy-en',
  '/journal/',
  '/journal/en/',
  '/journal/ja/'
]);

const slugsByLang = { en: new Set(), ja: new Set() };
for (const lang of ['en', 'ja']) {
  const dir = path.join(root, 'journal', lang);
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.html') && name !== 'index.html')) {
    const slug = file.replace(/\.html$/, '');
    slugsByLang[lang].add(slug);
    existingPages.add(`/journal/${lang}/${slug}`);
  }
}

const inboundCounts = new Map();
for (const lang of ['en', 'ja']) {
  for (const slug of slugsByLang[lang]) {
    inboundCounts.set(`/journal/${lang}/${slug}`, 0);
  }
}

for (const lang of ['en', 'ja']) {
  const dir = path.join(root, 'journal', lang);
  const otherLang = lang === 'en' ? 'ja' : 'en';
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.html') && name !== 'index.html').sort()) {
    const slug = file.replace(/\.html$/, '');
    const pagePath = `/journal/${lang}/${slug}`;
    const url = `https://kamidana.app${pagePath}`;
    const html = fs.readFileSync(path.join(dir, file), 'utf8');
    articleUrls.push(url);

    // Canonical, OG, Twitter, clean URLs
    assert.match(html, new RegExp(`<link rel="canonical" href="${url}"`), `${lang}/${file}: canonical`);
    assert.match(html, new RegExp(`<meta property="og:url" content="${url}"`), `${lang}/${file}: og:url`);
    assert.match(html, /<meta property="og:type" content="article"/, `${lang}/${file}: og:type`);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image"/, `${lang}/${file}: twitter:card`);
    assert.doesNotMatch(html, /https:\/\/kamidana\.app\/journal\/(?:en|ja)\/[^"<]+\.html/, `${lang}/${file}: .html URL`);

    // OG image must exist and not be .avif or app_icon.png
    const ogImgMatch = html.match(/<meta property="og:image" content="([^"]+)"/);
    assert.ok(ogImgMatch, `${lang}/${file}: og:image present`);
    const ogImg = ogImgMatch[1];
    assert.ok(!ogImg.endsWith('.avif'), `${lang}/${file}: og:image must not be .avif (${ogImg})`);
    assert.ok(!ogImg.includes('app_icon.png'), `${lang}/${file}: og:image should use article image, not app_icon.png`);
    if (ogImg.startsWith('https://kamidana.app/')) {
      const rel = ogImg.replace('https://kamidana.app/', '');
      assert.ok(fs.existsSync(path.join(root, rel)), `${lang}/${file}: og:image exists on disk (${rel})`);
    }

    // Visible dates
    assert.equal((html.match(/<p class="journal-article-meta">/g) || []).length, 1, `${lang}/${file}: visible article metadata`);
    assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}">(?:Published|公開)/, `${lang}/${file}: published date`);
    assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}">(?:Updated|更新)/, `${lang}/${file}: updated date`);

    // Title & meta description length guardrails
    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    assert.ok(titleMatch, `${lang}/${file}: title present`);
    const titleText = titleMatch[1].replace(/&amp;/g, '&').trim();
    if (lang === 'en') {
      assert.ok(titleText.length <= 65, `${lang}/${file}: EN title <= 65 chars (got ${titleText.length}: ${titleText})`);
    } else {
      assert.ok(titleText.length <= 45, `${lang}/${file}: JA title <= 45 chars (got ${titleText.length}: ${titleText})`);
    }
    const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]*)"/is);
    assert.ok(descMatch, `${lang}/${file}: description present`);
    const descText = descMatch[1].replace(/&amp;/g, '&').trim();
    if (lang === 'en') {
      assert.ok(descText.length <= 160, `${lang}/${file}: EN description <= 160 chars (got ${descText.length})`);
    }

    // Hero LCP image: no loading="lazy", has fetchpriority="high", non-empty alt
    const heroMatch = html.match(/<figure class="journal-hero-image">[\s\S]*?<img\s+([^>]*?)>/i);
    assert.ok(heroMatch, `${lang}/${file}: hero image present`);
    assert.doesNotMatch(heroMatch[1], /loading="lazy"/i, `${lang}/${file}: hero image must not be lazy-loaded`);
    assert.match(heroMatch[1], /fetchpriority="high"/i, `${lang}/${file}: hero image should set fetchpriority="high"`);
    assert.doesNotMatch(heroMatch[1], /alt=""/i, `${lang}/${file}: hero image must have non-empty alt`);

    // English articles must not embed Japanese UI screenshots
    if (lang === 'en') {
      assert.doesNotMatch(html, /-ja\.avif/, `${lang}/${file}: English article must not embed Japanese screenshot`);
    }

    // Local images must exist on disk
    for (const imgMatch of html.matchAll(/<img\s+[^>]*src="([^"]+)"/gi)) {
      const src = imgMatch[1];
      if (!src.startsWith('http')) {
        const resolved = path.resolve(dir, src);
        assert.ok(fs.existsSync(resolved), `${lang}/${file}: image exists (${src})`);
      }
    }

    // JSON-LD: Article + BreadcrumbList
    const jsonLdBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    const schemas = jsonLdBlocks.map((match) => JSON.parse(match[1]));
    const articleSchemas = schemas.filter((value) => value['@type'] === 'Article');
    const breadcrumbSchemas = schemas.filter((value) => value['@type'] === 'BreadcrumbList');
    assert.equal(articleSchemas.length, 1, `${lang}/${file}: one Article schema`);
    assert.equal(breadcrumbSchemas.length, 1, `${lang}/${file}: one BreadcrumbList schema`);

    const article = articleSchemas[0];
    assert.equal(article.mainEntityOfPage, url, `${lang}/${file}: Article mainEntityOfPage`);
    assert.match(article.datePublished, /^\d{4}-\d{2}-\d{2}$/, `${lang}/${file}: Article datePublished`);
    assert.match(article.dateModified, /^\d{4}-\d{2}-\d{2}$/, `${lang}/${file}: Article dateModified`);
    assert.equal(article.inLanguage, lang, `${lang}/${file}: Article inLanguage`);
    assert.ok(article.author?.name, `${lang}/${file}: Article author`);
    assert.ok(article.publisher?.name, `${lang}/${file}: Article publisher`);

    // Hreflang pairing
    if (slugsByLang[otherLang].has(slug)) {
      assert.match(html, new RegExp(`href="https://kamidana.app/journal/en/${slug}" hreflang="en"`), `${lang}/${file}: en hreflang`);
      assert.match(html, new RegExp(`href="https://kamidana.app/journal/ja/${slug}" hreflang="ja"`), `${lang}/${file}: ja hreflang`);
    }

    // CTA attribution: unique, language-scoped, <= 40 chars, plus LP link
    const ctaCampaigns = [...html.matchAll(/data-store-campaign="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(ctaCampaigns.length >= 2, `${lang}/${file}: article_end and sticky CTA campaigns`);
    for (const camp of ctaCampaigns) {
      assert.ok(camp.startsWith(`jrnl_${lang}_`), `${lang}/${file}: campaign must be language-scoped (${camp})`);
      assert.ok(camp.length <= 40, `${lang}/${file}: campaign <= 40 chars (${camp})`);
      if (!allCampaigns.has(camp)) allCampaigns.set(camp, []);
      allCampaigns.get(camp).push(pagePath);
    }
    assert.match(html, /journal-lp-link/, `${lang}/${file}: LP link present`);

    // Internal links check & inbound link tracking
    const body = html.replace(/<head[\s\S]*?<\/head>/i, '');
    const seenTargets = new Set();
    for (const linkMatch of body.matchAll(/href="(\/[^"?#]*)"/g)) {
      const target = linkMatch[1];
      assert.ok(existingPages.has(target), `${lang}/${file}: internal link target exists (${target})`);
      if (inboundCounts.has(target) && target !== pagePath && !seenTargets.has(target)) {
        seenTargets.add(target);
        inboundCounts.set(target, inboundCounts.get(target) + 1);
      }
    }
  }
}

for (const indexPath of ['journal/index.html', 'journal/en/index.html', 'journal/ja/index.html']) {
  const html = fs.readFileSync(path.join(root, indexPath), 'utf8');
  for (const hreflang of ['en', 'ja', 'x-default']) {
    assert.match(html, new RegExp(`hreflang="${hreflang}"`), `${indexPath}: ${hreflang}`);
  }
  for (const m of html.matchAll(/data-store-campaign="([^"]+)"/g)) {
    const camp = m[1];
    assert.ok(camp.length <= 40, `${indexPath}: campaign <= 40 chars (${camp})`);
    if (!allCampaigns.has(camp)) allCampaigns.set(camp, []);
    allCampaigns.get(camp).push(`/${indexPath}`);
  }
}

// Index pages: canonical/og:url, title lengths, CollectionPage/ItemList + BreadcrumbList
for (const lang of ['en', 'ja']) {
  const page = { file: `journal/${lang}/index.html`, url: `https://kamidana.app/journal/${lang}/` };
  const html = fs.readFileSync(path.join(root, page.file), 'utf8');
  assert.match(html, new RegExp(`<link rel="canonical" href="${page.url}"`), `${page.file}: canonical`);
  assert.match(html, new RegExp(`<meta property="og:url" content="${page.url}"`), `${page.file}: og:url matches canonical`);
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  assert.ok(titleMatch, `${page.file}: title present`);
  const titleText = titleMatch[1].replace(/&amp;/g, '&').trim();
  const ogTitleMatch = html.match(/<meta property="og:title" content="([^"]*)"/i);
  assert.ok(ogTitleMatch, `${page.file}: og:title present`);
  const ogTitleText = ogTitleMatch[1].replace(/&amp;/g, '&').trim();
  const maxTitleLen = lang === 'en' ? 65 : 45;
  assert.ok(titleText.length <= maxTitleLen, `${page.file}: title <= ${maxTitleLen} chars (got ${titleText.length})`);
  assert.ok(ogTitleText.length <= maxTitleLen, `${page.file}: og:title <= ${maxTitleLen} chars (got ${ogTitleText.length})`);
  const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const collection = schemas.find((s) => s['@type'] === 'CollectionPage');
  assert.ok(collection, `${page.file}: CollectionPage schema`);
  assert.equal(collection.url, page.url, `${page.file}: CollectionPage url`);
  assert.equal(collection.inLanguage, lang, `${page.file}: CollectionPage inLanguage`);
  const listed = collection.mainEntity.itemListElement.map((item) => item.url);
  const cardLinks = [...html.matchAll(/<h2 class="journal-card-title">\s*<a href="([^"]+)"/g)].map((m) => `https://kamidana.app${m[1]}`);
  assert.ok(cardLinks.length > 0, `${page.file}: has cards`);
  assert.deepEqual(listed, cardLinks, `${page.file}: ItemList matches visible cards`);
  assert.equal(collection.mainEntity.numberOfItems, cardLinks.length, `${page.file}: numberOfItems`);
  for (const link of cardLinks) {
    assert.ok(existingPages.has(link.replace('https://kamidana.app', '')), `${page.file}: card target exists (${link})`);
  }
  const breadcrumb = schemas.find((s) => s['@type'] === 'BreadcrumbList');
  assert.ok(breadcrumb, `${page.file}: BreadcrumbList schema`);
  assert.equal(breadcrumb.itemListElement.at(-1).item, page.url, `${page.file}: breadcrumb ends at page`);
}

// Ensure all store campaigns are globally unique
const dupCampaigns = [...allCampaigns.entries()].filter(([, pages]) => pages.length > 1);
assert.deepEqual(dupCampaigns, [], `Duplicate store campaigns found: ${JSON.stringify(dupCampaigns)}`);

// Ensure no article is orphaned (0 inbound links from other articles)
const orphans = [...inboundCounts.entries()].filter(([, count]) => count === 0).map(([p]) => p);
assert.deepEqual(orphans, [], `Orphan articles with 0 inbound links: ${JSON.stringify(orphans)}`);

// Sitemap check
const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
for (const url of articleUrls) {
  assert.match(sitemap, new RegExp(`<loc>${url}</loc>`), `sitemap: ${url}`);
}
assert.doesNotMatch(sitemap, /<loc>https:\/\/kamidana\.app\/journal\/(?:en|ja)\/[^<]+\.html<\/loc>/, 'sitemap: .html URL');

// _redirects chain & target check
const redirectsText = fs.readFileSync(path.join(root, '_redirects'), 'utf8');
const redirectMap = new Map();
for (const line of redirectsText.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const [from, to] = trimmed.split(/\s+/);
  if (from && to) redirectMap.set(from, to);
}
for (const [from, to] of redirectMap.entries()) {
  assert.ok(!redirectMap.has(to), `_redirects chain detected: ${from} -> ${to} -> ${redirectMap.get(to)}`);
  assert.ok(existingPages.has(to), `_redirects target does not exist: ${from} -> ${to}`);
}

console.log(`Journal SEO validation passed: ${articleUrls.length} articles, 3 indexes, ${allCampaigns.size} unique campaigns, 0 orphans, 0 redirect chains.`);
