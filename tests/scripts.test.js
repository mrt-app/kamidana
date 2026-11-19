const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/scripts.js'), 'utf8');

function createBadge(href, cta) {
  const attributes = { href };
  const listeners = {};
  return {
    attributes,
    listeners,
    closest: (sel) => (sel === '[data-journal-cta]' ? (cta || null) : null),
    getAttribute: (name) => attributes[name] || null,
    setAttribute: (name, value) => { attributes[name] = value; },
    addEventListener: (name, listener) => { listeners[name] = listener; }
  };
}

function createLink(href, cta, ancestorSelector = null) {
  const attributes = { href };
  const listeners = {};
  return {
    attributes,
    listeners,
    closest: (sel) => {
      if (sel === '[data-journal-cta]') return cta || null;
      if (ancestorSelector && sel.includes(ancestorSelector)) return {};
      return null;
    },
    getAttribute: (name) => attributes[name] || null,
    setAttribute: (name, value) => { attributes[name] = value; },
    addEventListener: (name, listener) => { listeners[name] = listener; }
  };
}

function createClassList() {
  const set = new Set();
  return {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    contains: (c) => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return !!force;
    }
  };
}

function runPage({
  pathname = '/journal/en/omamori-guide',
  search = '',
  badges = [],
  lpLinks = [],
  stickyEl = null,
  storage = new Map(),
  actionSections = [],
  scrollY = 0,
  filterButtons = [],
  filterCards = [],
  countEl = null
} = {}) {
  const events = [];
  let onReady;
  let observerCallback;
  const observed = [];
  const winListeners = {};
  const document = {
    addEventListener: (name, listener) => { if (name === 'DOMContentLoaded') onReady = listener; },
    querySelector: (selector) => {
      if (selector === '.sticky-cta') return stickyEl;
      if (selector === '[data-journal-count]') return countEl;
      return null;
    },
    querySelectorAll: (selector) => {
      if (selector === '.store-badge') return badges;
      if (selector === '[data-journal-cta] .store-badge') {
        return badges.filter((badge) => badge.closest('[data-journal-cta]'));
      }
      if (selector === '[data-action-section]') return actionSections;
      if (selector.includes('journal-lp-link')) return lpLinks;
      if (selector === '[data-journal-filter]') return filterButtons;
      if (selector === '.journal-list .journal-card[data-category]') return filterCards;
      return [];
    }
  };
  const win = {
    scrollY,
    location: { href: `https://kamidana.app${pathname}${search}`, pathname, search },
    sessionStorage: {
      getItem: (key) => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => storage.set(key, value)
    },
    addEventListener: (name, listener) => { winListeners[name] = listener; }
  };
  const context = {
    console,
    document,
    URL,
    URLSearchParams,
    WeakSet,
    Object,
    window: win,
    gtag: (...args) => events.push(args),
    IntersectionObserver: class {
      constructor(callback, options) {
        observerCallback = callback;
        this.options = options;
      }
      observe(target) { observed.push(target); }
      unobserve() {}
    }
  };
  vm.runInNewContext(source, context);
  onReady();
  return { events, observed, observerCallback, storage, win, winListeners };
}

const appleUrl = 'https://apps.apple.com/app/apple-store/id1231920500';
const playUrl = 'https://play.google.com/store/apps/details?id=com.gmail.mrt.another';
const cta = {
  dataset: {
    articleSlug: 'omamori-guide',
    articleTopic: 'omamori',
    ctaPlacement: 'article_end',
    storeCampaign: 'jrnl_en_omamori_end'
  }
};

test('rewrites an approved App Store destination', () => {
  const badge = createBadge(appleUrl);
  runPage({ badges: [badge] });
  const url = new URL(badge.attributes.href);
  assert.equal(url.hostname, 'apps.apple.com');
  assert.equal(url.searchParams.get('pt'), '118649014');
  assert.equal(url.searchParams.get('ct'), 'website_referral_official_web');
});

test('rewrites an approved Google Play destination with first-touch UTM', () => {
  const badge = createBadge(playUrl);
  runPage({ search: '?utm_source=note&utm_medium=referral&utm_campaign=launch', badges: [badge] });
  const referrer = new URL(badge.attributes.href).searchParams.get('referrer');
  assert.equal(referrer, 'utm_source=note&utm_medium=referral&utm_campaign=launch');
});

test('preserves external first-touch UTM even on a Journal CTA page', () => {
  const appleBadge = createBadge(appleUrl, cta);
  const playBadge = createBadge(playUrl, cta);
  runPage({
    search: '?utm_source=threads&utm_medium=social&utm_campaign=autumn',
    badges: [appleBadge, playBadge]
  });
  assert.equal(new URL(appleBadge.attributes.href).searchParams.get('ct'), 'autumn_threads');
  const referrer = new URL(playBadge.attributes.href).searchParams.get('referrer');
  assert.equal(referrer, 'utm_source=threads&utm_medium=social&utm_campaign=autumn');
});

test('falls back to journal campaign when no external UTM is present', () => {
  const appleBadge = createBadge(appleUrl, cta);
  const playBadge = createBadge(playUrl, cta);
  runPage({ badges: [appleBadge, playBadge] });
  assert.equal(new URL(appleBadge.attributes.href).searchParams.get('ct'), 'jrnl_en_omamori_end');
  const referrer = new URL(playBadge.attributes.href).searchParams.get('referrer');
  assert.equal(referrer, 'utm_source=journal&utm_medium=article_end&utm_campaign=jrnl_en_omamori_end&utm_content=omamori');
});

test('does not rewrite or track an unapproved store-like destination', () => {
  const original = 'https://evil.example/?next=apps.apple.com';
  const badge = createBadge(original);
  const page = runPage({ badges: [badge] });
  assert.equal(badge.attributes.href, original);
  assert.equal(badge.listeners.click, undefined);
  assert.equal(page.observed.length, 0);
});

test('keeps the first UTM set for the session', () => {
  const storage = new Map();
  runPage({ search: '?utm_source=note&utm_campaign=first', badges: [], storage });
  const badge = createBadge(playUrl);
  runPage({ search: '?utm_source=x&utm_campaign=second', badges: [badge], storage });
  const referrer = new URL(badge.attributes.href).searchParams.get('referrer');
  assert.match(referrer, /utm_source=note/);
  assert.match(referrer, /utm_campaign=first/);
  assert.doesNotMatch(referrer, /second/);
});

test('sends article-end click parameters with beacon transport', () => {
  const badge = createBadge(appleUrl, cta);
  const page = runPage({ badges: [badge] });
  badge.listeners.click();
  const [, eventName, params] = page.events[0];
  assert.equal(eventName, 'click_store_badge');
  assert.deepEqual(
    JSON.parse(JSON.stringify(params)),
    {
      store_name: 'apple',
      destination_url: badge.attributes.href,
      transport_type: 'beacon',
      article_slug: 'omamori-guide',
      article_topic: 'omamori',
      cta_placement: 'article_end'
    }
  );
});

test('sends sticky click parameters', () => {
  const stickyCta = { dataset: { ...cta.dataset, ctaPlacement: 'sticky', storeCampaign: 'jrnl_en_omamori_sticky' } };
  const badge = createBadge(playUrl, stickyCta);
  const page = runPage({ badges: [badge] });
  badge.listeners.click();
  assert.equal(page.events[0][2].cta_placement, 'sticky');
  assert.equal(page.events[0][2].transport_type, 'beacon');
});

test('defers sticky CTA visibility and view_journal_cta until scrolled', () => {
  const stickyCta = { dataset: { ...cta.dataset, ctaPlacement: 'sticky', storeCampaign: 'jrnl_en_omamori_sticky' } };
  const stickyBadge = createBadge(appleUrl, stickyCta);
  const endBadge = createBadge(appleUrl, cta);
  const stickyEl = { classList: createClassList() };

  const page = runPage({ badges: [endBadge, stickyBadge], stickyEl, scrollY: 0 });
  assert.equal(stickyEl.classList.contains('sticky-cta--managed'), true);
  assert.equal(stickyEl.classList.contains('is-visible'), false);
  assert.equal(page.observed.length, 1);
  assert.equal(page.observed[0], endBadge);

  page.win.scrollY = 320;
  page.winListeners.scroll();
  assert.equal(stickyEl.classList.contains('is-visible'), true);
  assert.equal(page.observed.length, 2);
  assert.equal(page.observed[1], stickyBadge);
});

test('does not append utm_* to internal Journal->LP links and preserves journal origin in sessionStorage', () => {
  const storage = new Map();
  const lpLink = createLink('/index-en', cta);
  const journalPage = runPage({ pathname: '/journal/en/omamori-guide', lpLinks: [lpLink], storage });

  assert.equal(lpLink.attributes.href, '/index-en');
  lpLink.listeners.click();
  assert.equal(journalPage.events[0][1], 'click_journal_to_lp');
  assert.equal(journalPage.events[0][2].transport_type, 'beacon');

  const lpAppleBadge = createBadge(appleUrl);
  const lpPlayBadge = createBadge(playUrl);
  runPage({ pathname: '/index-en', badges: [lpAppleBadge, lpPlayBadge], storage });
  assert.equal(new URL(lpAppleBadge.attributes.href).searchParams.get('ct'), 'jrnl_en_omamori_guide_lp');
  assert.equal(
    new URL(lpPlayBadge.attributes.href).searchParams.get('referrer'),
    'utm_source=journal&utm_medium=lp_from_journal&utm_campaign=jrnl_en_omamori_guide_lp&utm_content=omamori'
  );
});

test('sends one view event when an approved CTA is visible', () => {
  const badge = createBadge(appleUrl, cta);
  const page = runPage({ badges: [badge] });
  assert.equal(page.observed.length, 1);
  page.observerCallback([{ target: badge, isIntersecting: true }]);
  page.observerCallback([{ target: badge, isIntersecting: true }]);
  assert.equal(page.events.filter((event) => event[1] === 'view_journal_cta').length, 1);
});

test('limits the App Store campaign token to 40 characters', () => {
  const badge = createBadge(appleUrl);
  runPage({ search: `?utm_source=${'s'.repeat(30)}&utm_campaign=${'c'.repeat(30)}`, badges: [badge] });
  assert.equal(new URL(badge.attributes.href).searchParams.get('ct').length, 40);
});

test('tracks the calendar action section once when it is visible', () => {
  const actionSection = {
    querySelectorAll: (selector) => selector === '[data-action-list] .action-item'
      ? [{}, {}, {}]
      : []
  };
  const page = runPage({ actionSections: [actionSection] });

  assert.equal(page.observed.length, 1);
  page.observerCallback([{ target: actionSection, isIntersecting: true }]);
  page.observerCallback([{ target: actionSection, isIntersecting: true }]);
  assert.deepEqual(page.events[0].slice(0, 2), ['event', 'view_today_actions']);
  assert.deepEqual(
    JSON.parse(JSON.stringify(page.events[0][2])),
    { page_path: '/journal/en/omamori-guide', suggestion_count: 3 }
  );
});

test('keeps external first-touch UTM over journal origin when navigating Journal -> LP', () => {
  const storage = new Map();
  const lpLink = createLink('/index-en', cta);
  runPage({
    pathname: '/journal/en/omamori-guide',
    search: '?utm_source=threads&utm_medium=social&utm_campaign=winter',
    lpLinks: [lpLink],
    storage
  });
  lpLink.listeners.click();

  const lpAppleBadge = createBadge(appleUrl);
  const lpPlayBadge = createBadge(playUrl);
  runPage({ pathname: '/index-en', badges: [lpAppleBadge, lpPlayBadge], storage });
  assert.equal(new URL(lpAppleBadge.attributes.href).searchParams.get('ct'), 'winter_threads');
  assert.equal(
    new URL(lpPlayBadge.attributes.href).searchParams.get('referrer'),
    'utm_source=threads&utm_medium=social&utm_campaign=winter'
  );
});

test('filters Journal index cards by category and updates count and aria-pressed', () => {
  function createFilterButton(category, active = false) {
    const attributes = { 'aria-pressed': active ? 'true' : 'false' };
    const listeners = {};
    const classList = createClassList();
    if (active) classList.add('is-active');
    return {
      dataset: { journalFilter: category },
      classList,
      attributes,
      listeners,
      setAttribute: (name, value) => { attributes[name] = value; },
      addEventListener: (name, listener) => { listeners[name] = listener; }
    };
  }
  const btnAll = createFilterButton('all', true);
  const btnBasics = createFilterButton('basics');
  const btnCalendar = createFilterButton('calendar');
  const cards = [
    { dataset: { category: 'basics' }, hidden: false },
    { dataset: { category: 'calendar' }, hidden: false },
    { dataset: { category: 'basics' }, hidden: false }
  ];
  const countEl = { dataset: { countSuffix: ' guides' }, textContent: '3 guides' };

  runPage({
    pathname: '/journal/en/',
    filterButtons: [btnAll, btnBasics, btnCalendar],
    filterCards: cards,
    countEl
  });

  btnBasics.listeners.click();
  assert.deepEqual(cards.map((c) => c.hidden), [false, true, false]);
  assert.equal(btnBasics.classList.contains('is-active'), true);
  assert.equal(btnBasics.attributes['aria-pressed'], 'true');
  assert.equal(btnAll.classList.contains('is-active'), false);
  assert.equal(btnAll.attributes['aria-pressed'], 'false');
  assert.equal(countEl.textContent, '2 guides');

  btnAll.listeners.click();
  assert.deepEqual(cards.map((c) => c.hidden), [false, false, false]);
  assert.equal(btnAll.classList.contains('is-active'), true);
  assert.equal(btnAll.attributes['aria-pressed'], 'true');
  assert.equal(countEl.textContent, '3 guides');
});
