// (function () {
// 	function getBrowserLanguage() {
// 	var nav = window.navigator;
// 	var lang =
// 		nav.language ||
// 		nav.browserLanguage ||
// 		nav.userLanguage ||
// 		'ja';
// 	return String(lang).toLowerCase();
// 	}
//
// 	var language = getBrowserLanguage();
// 	var isJapanese = language.startsWith('ja');
//
// 	if (
// 	!location.search.includes('lang') &&
// 	!isJapanese &&
// 	!location.pathname.includes('index-en')
// 	) {
// 	location.href = './index-en.html';
// 	}
// })();

// UTM Parameter Configuration
const APP_STORE_PROVIDER_TOKEN = '118649014'; // App Store Provider Token (pt)
const DEFAULT_UTM_SOURCE = 'official_web';
const DEFAULT_UTM_MEDIUM = 'organic';
const DEFAULT_UTM_CAMPAIGN = 'website_referral';
const FIRST_TOUCH_STORAGE_KEY = 'kamidana_first_touch_utm_v1';
const JOURNAL_ORIGIN_STORAGE_KEY = 'kamidana_journal_origin_v1';
const STICKY_CTA_REVEAL_SCROLL_Y = 280;

function renderKoyomiPage() {
  const calendar = typeof window !== 'undefined' ? window.KamidanaKoyomi : null;
  if (!calendar || typeof document.querySelectorAll !== 'function') return false;

  const pages = document.querySelectorAll('[data-koyomi-page]');
  pages.forEach(function(page) {
    if (!page || typeof page.querySelector !== 'function') return;

    const data = calendar.calculateToday();
    const setText = function(selector, value) {
      const element = page.querySelector(selector);
      if (element) element.textContent = value;
    };

    setText('[data-year]', `${data.year}年`);
    setText('[data-date-main]', `${data.month}月${data.day}日`);
    setText('[data-weekday]', data.weekdayLabel);
    setText('[data-moon-age]', data.moonAge.toFixed(1));
    setText('[data-moon-name]', data.moonName);
    setText('[data-moon-phase]', data.moonPhase);
    setText('[data-rokuyo]', data.rokuyo || '—');
    setText('[data-rokuyo-description]', data.rokuyoDescription || 'この期間の六曜データはありません。');
    setText('[data-junichoku]', data.junichoku || '—');
    setText('[data-junichoku-description]', data.junichokuDescription || 'この期間の十二直データはありません。');
    setText('[data-senjitsu]', data.senjitsu.length > 0 ? data.senjitsu.join('、') : '特になし');
    setText(
      '[data-senjitsu-description]',
      data.senjitsuDescription.length > 0
        ? data.senjitsuDescription.join('\n')
        : '今日の暦には、特定の選日はありません。'
    );
    setText(
      '[data-actions-context]',
      data.actionContext
        ? `「${data.actionContext}」を手がかりに、今日の小さな選択を。`
        : '今日の暦を手がかりに、今日の小さな選択を。'
    );
    const actionList = page.querySelector('[data-action-list]');
    if (actionList && Array.isArray(data.actionSuggestions)) {
      actionList.replaceChildren();
      data.actionSuggestions.forEach(function(action) {
        const item = document.createElement('li');
        item.className = 'action-item';
        item.textContent = action;
        actionList.appendChild(item);
      });
    }
    setText(
      '[data-advice]',
      `${data.advice} ${data.moonAdvice}`
    );
    setText(
      '[data-calendar-meta]',
      `旧暦 ${data.lunar ? `${data.lunar.month}月${data.lunar.day}日` : '—'} · 日干支 ${data.hieto}`
    );

    const dateElement = page.querySelector('[data-date]');
    if (dateElement) {
      dateElement.setAttribute('datetime', data.isoDate);
    }

    const moonImage = page.querySelector('[data-moon-image]');
    if (moonImage) {
      const assetPrefix = page.getAttribute('data-asset-prefix') || '';
      moonImage.setAttribute('src', `${assetPrefix}images/moon/moon_age_${data.moonImageNumber}.png`);
      moonImage.setAttribute('alt', `${data.moonName}の月`);
    }

    if (typeof gtag === 'function') {
      gtag('event', 'view_today', {
        page_path: page.dataset && page.dataset.pagePath ? page.dataset.pagePath : window.location.pathname
      });
    }
  });
  return true;
}

document.addEventListener('DOMContentLoaded', function() {
  // The calendar module is loaded before this script, but retry briefly for
  // browsers that restore a cached page and release deferred scripts late.
  if (!renderKoyomiPage() && typeof window.setInterval === 'function') {
    let attempts = 0;
    const retryTimer = window.setInterval(function() {
      attempts += 1;
      if (renderKoyomiPage() || attempts >= 20) window.clearInterval(retryTimer);
    }, 50);
  }

  // 1. Persist the first inbound UTM set for the current browser session.
  const urlParams = new URLSearchParams(window.location.search);
  const inboundUtm = {
    source: urlParams.get('utm_source'),
    medium: urlParams.get('utm_medium'),
    campaign: urlParams.get('utm_campaign'),
    content: urlParams.get('utm_content'),
    term: urlParams.get('utm_term')
  };
  let firstTouchUtm = null;

  try {
    const storedUtm = window.sessionStorage.getItem(FIRST_TOUCH_STORAGE_KEY);
    if (storedUtm) {
      firstTouchUtm = JSON.parse(storedUtm);
    } else if (Object.values(inboundUtm).some(Boolean)) {
      firstTouchUtm = inboundUtm;
      window.sessionStorage.setItem(FIRST_TOUCH_STORAGE_KEY, JSON.stringify(inboundUtm));
    }
  } catch (e) {
    firstTouchUtm = null;
  }

  const effectiveUtm = firstTouchUtm || inboundUtm;
  const utmSource = effectiveUtm.source;
  const utmMedium = effectiveUtm.medium;
  const inboundCampaign = effectiveUtm.campaign;
  const inboundContent = effectiveUtm.content;
  const utmTerm = effectiveUtm.term;
  const hasExternalUtm = Boolean(utmSource || utmMedium || inboundCampaign || inboundContent || utmTerm);

  let journalOrigin = null;
  try {
    const storedOrigin = window.sessionStorage.getItem(JOURNAL_ORIGIN_STORAGE_KEY);
    if (storedOrigin) {
      journalOrigin = JSON.parse(storedOrigin);
    }
  } catch (e) {
    journalOrigin = null;
  }

  function buildJournalOriginCampaign(origin) {
    if (!origin || !origin.slug) return null;
    const langPrefix = origin.lang === 'ja' ? 'ja' : 'en';
    const compactSlug = String(origin.slug).replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 24);
    return `jrnl_${langPrefix}_${compactSlug}_lp`.substring(0, 40);
  }

  function getJournalCtaContext(element) {
    const cta = element.closest('[data-journal-cta]');
    if (!cta) return null;

    const articleSlug = cta.dataset.articleSlug;
    const articleTopic = cta.dataset.articleTopic;
    const placement = cta.dataset.ctaPlacement;
    const storeCampaign = cta.dataset.storeCampaign;

    if (!articleSlug || !articleTopic || !placement || !storeCampaign) return null;

    return {
      articleSlug: articleSlug,
      articleTopic: articleTopic,
      placement: placement,
      storeCampaign: storeCampaign
    };
  }

  function getStore(urlValue) {
    try {
      const url = new URL(urlValue, window.location.href);
      const isApple = url.hostname === 'apps.apple.com' && url.pathname === '/app/apple-store/id1231920500';
      const isGoogle = url.hostname === 'play.google.com' &&
        url.pathname === '/store/apps/details' &&
        url.searchParams.get('id') === 'com.gmail.mrt.another';

      if (isApple) return { name: 'apple', url: url };
      if (isGoogle) return { name: 'google', url: url };
    } catch (e) {
      return null;
    }
    return null;
  }

  function getJournalCtaEventParams(badge) {
    const context = getJournalCtaContext(badge);
    if (!context) return null;

    const store = getStore(badge.getAttribute('href') || '');
    if (!store) return null;

    return {
      article_slug: context.articleSlug,
      article_topic: context.articleTopic,
      cta_placement: context.placement,
      store_name: store.name
    };
  }

  // 2. Update all store badge links with UTM parameters
  // Priority: external first-touch UTM > Journal CTA context > Journal->LP session origin > site default.
  const storeBadges = document.querySelectorAll('.store-badge');
  storeBadges.forEach(function(badge) {
    const originalHref = badge.getAttribute('href');
    if (!originalHref) return;
    const store = getStore(originalHref);
    if (!store) return;

    const ctaContext = getJournalCtaContext(badge);
    const originCampaign = (!hasExternalUtm && !ctaContext) ? buildJournalOriginCampaign(journalOrigin) : null;

    let badgeSource = DEFAULT_UTM_SOURCE;
    let badgeMedium = DEFAULT_UTM_MEDIUM;
    let campaign = DEFAULT_UTM_CAMPAIGN;
    let content = inboundContent;

    if (hasExternalUtm) {
      badgeSource = utmSource || DEFAULT_UTM_SOURCE;
      badgeMedium = utmMedium || DEFAULT_UTM_MEDIUM;
      campaign = inboundCampaign || DEFAULT_UTM_CAMPAIGN;
      content = inboundContent;
    } else if (ctaContext) {
      badgeSource = 'journal';
      badgeMedium = ctaContext.placement || 'article';
      campaign = ctaContext.storeCampaign;
      content = ctaContext.articleTopic || ctaContext.placement;
    } else if (originCampaign) {
      badgeSource = 'journal';
      badgeMedium = 'lp_from_journal';
      campaign = originCampaign;
      content = (journalOrigin && journalOrigin.topic) || 'general';
    }

    try {
      const urlObj = store.url;
      if (store.name === 'apple') {
        // Construct Campaign Token (ct) for App Store (max 40 characters)
        let ctValue = '';
        if (hasExternalUtm) {
          if (inboundCampaign) {
            ctValue = utmSource ? inboundCampaign + '_' + utmSource : inboundCampaign;
          } else if (utmSource) {
            ctValue = utmSource;
          } else {
            ctValue = DEFAULT_UTM_CAMPAIGN + '_' + DEFAULT_UTM_SOURCE;
          }
        } else if (ctaContext) {
          ctValue = ctaContext.storeCampaign;
        } else if (originCampaign) {
          ctValue = originCampaign;
        } else {
          ctValue = DEFAULT_UTM_CAMPAIGN + '_' + DEFAULT_UTM_SOURCE;
        }
        ctValue = ctValue.substring(0, 40);

        // Build unified URL: https://apps.apple.com/app/apple-store/id1231920500?pt=118649014&ct={param}&mt=8
        const unifiedUrl = new URL('https://apps.apple.com/app/apple-store/id1231920500');
        unifiedUrl.searchParams.set('pt', APP_STORE_PROVIDER_TOKEN);
        unifiedUrl.searchParams.set('ct', ctValue);
        unifiedUrl.searchParams.set('mt', '8');
        urlObj.href = unifiedUrl.toString();
      } else if (store.name === 'google') {
        // Construct Referrer for Google Play Store
        const playParams = [];
        if (badgeSource) playParams.push('utm_source=' + encodeURIComponent(badgeSource));
        if (badgeMedium) playParams.push('utm_medium=' + encodeURIComponent(badgeMedium));
        if (campaign) playParams.push('utm_campaign=' + encodeURIComponent(campaign));
        if (content) playParams.push('utm_content=' + encodeURIComponent(content));
        if (utmTerm) playParams.push('utm_term=' + encodeURIComponent(utmTerm));

        if (playParams.length > 0) {
          const referrerString = playParams.join('&');
          urlObj.searchParams.set('referrer', referrerString);
        }
      }
      badge.setAttribute('href', urlObj.toString());
    } catch (e) {
      console.error('Failed to update store badge URL:', e);
    }

    // 3. Add GA4 event tracking listener
    badge.addEventListener('click', function() {
      const url = badge.getAttribute('href');
      const journalCtaParams = getJournalCtaEventParams(badge);
      const destinationStore = getStore(url || '');
      if (!destinationStore) return;

      if (typeof gtag === 'function') {
        const eventParams = {
          'store_name': destinationStore.name,
          'destination_url': url,
          'transport_type': 'beacon',
          ...(journalCtaParams || {})
        };
        if (!journalCtaParams) {
          eventParams.page_path = window.location.pathname;
        }
        gtag('event', 'click_store_badge', eventParams);
      }
    });
  });

  // Track each journal store badge once when at least half of it is visible.
  // Sticky CTA bars are revealed only after the reader scrolls, and their
  // view_journal_cta event is deferred until the bar actually becomes visible.
  const stickyCtaEl = typeof document.querySelector === 'function' ? document.querySelector('.sticky-cta') : null;
  const stickyBadgesToObserveLater = [];
  let journalCtaObserver = null;

  if (typeof IntersectionObserver === 'function') {
    const seenJournalCtaBadges = new WeakSet();
    journalCtaObserver = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (!entry.isIntersecting || seenJournalCtaBadges.has(entry.target)) return;

        const journalCtaParams = getJournalCtaEventParams(entry.target);
        if (!journalCtaParams || typeof gtag !== 'function') return;

        seenJournalCtaBadges.add(entry.target);
        gtag('event', 'view_journal_cta', journalCtaParams);
        journalCtaObserver.unobserve(entry.target);
      });
    }, { threshold: 0.5 });

    document.querySelectorAll('[data-journal-cta] .store-badge').forEach(function(badge) {
      if (!getStore(badge.getAttribute('href') || '')) return;
      const ctaCtx = getJournalCtaContext(badge);
      if (stickyCtaEl && ctaCtx && ctaCtx.placement === 'sticky' && typeof window.addEventListener === 'function') {
        stickyBadgesToObserveLater.push(badge);
      } else {
        journalCtaObserver.observe(badge);
      }
    });
  }

  if (stickyCtaEl && stickyCtaEl.classList && typeof window.addEventListener === 'function') {
    stickyCtaEl.classList.add('sticky-cta--managed');
    let stickyObserved = false;

    const updateStickyVisibility = function() {
      const scrollY = typeof window.scrollY === 'number' ? window.scrollY : 0;
      const shouldShow = scrollY >= STICKY_CTA_REVEAL_SCROLL_Y;
      if (shouldShow) {
        stickyCtaEl.classList.add('is-visible');
        if (!stickyObserved && journalCtaObserver) {
          stickyObserved = true;
          stickyBadgesToObserveLater.forEach(function(badge) {
            journalCtaObserver.observe(badge);
          });
        }
      } else {
        stickyCtaEl.classList.remove('is-visible');
      }
    };

    updateStickyVisibility();
    window.addEventListener('scroll', updateStickyVisibility, { passive: true });
  }

  // Track when the calendar has led into the small, action-oriented next step.
  if (typeof IntersectionObserver === 'function') {
    const actionSections = Array.from(document.querySelectorAll('[data-action-section]'));
    if (actionSections.length > 0) {
      const seenActionSections = new WeakSet();
      const actionObserver = new IntersectionObserver(function(entries) {
        entries.forEach(function(entry) {
          const section = entry.target;
          if (!entry.isIntersecting || seenActionSections.has(section)) return;

          seenActionSections.add(section);
          if (typeof gtag === 'function') {
            gtag('event', 'view_today_actions', {
              page_path: window.location.pathname,
              suggestion_count: section.querySelectorAll('[data-action-list] .action-item').length
            });
          }
          actionObserver.unobserve(section);
        });
      }, { threshold: 0.5 });

      actionSections.forEach(function(section) {
        actionObserver.observe(section);
      });
    }
  }

  // 4. Track Journal -> LP clicks without appending utm_* to internal URLs
  // (avoids splitting GA4 sessions / overwriting original organic attribution).
  if (window.location.pathname.includes('/journal')) {
    const isEn = window.location.pathname.includes('/journal/en');
    const defaultLpPath = isEn ? '/index-en' : '/';
    const pageCtaElem = document.querySelector('[data-journal-cta]');
    const pathParts = window.location.pathname.split('/').filter(Boolean);
    const rawLast = pathParts.length > 0 ? pathParts[pathParts.length - 1].replace(/\.html$/, '') : '';
    const fallbackSlug = (rawLast && rawLast !== 'en' && rawLast !== 'ja' && rawLast !== 'journal') ? rawLast : 'journal_index';
    const fallbackTopic = pageCtaElem && pageCtaElem.dataset.articleTopic ? pageCtaElem.dataset.articleTopic : 'general';

    const journalLpLinks = document.querySelectorAll(
      'a.journal-lp-link, [data-journal-lp-link], .header-cta a[href="/"], .header-cta a[href*="index"], .site-header a[href="/"], .site-header a[href*="index"], .breadcrumb a[href="/"], .breadcrumb a[href*="index"]'
    );

    journalLpLinks.forEach(function(link) {
      const ctaContext = getJournalCtaContext(link);
      let placement = 'in_article';
      if (ctaContext) {
        placement = ctaContext.placement;
      } else if (link.closest('.site-header, .header-cta')) {
        placement = 'header';
      } else if (link.closest('.breadcrumb')) {
        placement = 'breadcrumb';
      } else if (link.closest('.site-footer')) {
        placement = 'footer';
      }

      const slug = (ctaContext && ctaContext.articleSlug) || (pageCtaElem && pageCtaElem.dataset.articleSlug) || fallbackSlug;
      const topic = (ctaContext && ctaContext.articleTopic) || (pageCtaElem && pageCtaElem.dataset.articleTopic) || fallbackTopic;

      link.addEventListener('click', function() {
        try {
          window.sessionStorage.setItem(JOURNAL_ORIGIN_STORAGE_KEY, JSON.stringify({
            slug: slug,
            topic: topic,
            placement: placement,
            lang: isEn ? 'en' : 'ja'
          }));
        } catch (e) {
          // ignore storage errors
        }

        if (typeof gtag === 'function') {
          gtag('event', 'click_journal_to_lp', {
            article_slug: slug,
            article_topic: topic,
            link_placement: placement,
            destination_url: link.getAttribute('href') || defaultLpPath,
            transport_type: 'beacon'
          });
        }
      });
    });

    // 5. Progressive-enhancement category filter on Journal index pages
    const filterButtons = Array.from(document.querySelectorAll('[data-journal-filter]'));
    if (filterButtons.length > 0) {
      const cards = Array.from(document.querySelectorAll('.journal-list .journal-card[data-category]'));
      const countEl = document.querySelector('[data-journal-count]');

      const applyFilter = function(category) {
        let visibleCount = 0;
        cards.forEach(function(card) {
          const match = category === 'all' || card.dataset.category === category;
          card.hidden = !match;
          if (match) visibleCount += 1;
        });
        filterButtons.forEach(function(btn) {
          const active = btn.dataset.journalFilter === category;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        if (countEl) {
          const suffix = countEl.dataset.countSuffix || '';
          countEl.textContent = `${visibleCount}${suffix}`;
        }
      };

      filterButtons.forEach(function(btn) {
        btn.addEventListener('click', function() {
          applyFilter(btn.dataset.journalFilter || 'all');
        });
      });
    }
  }

  // Track the quiet, post-reading app CTA only after it enters the viewport.
  if (typeof IntersectionObserver === 'function') {
    const appCtas = Array.from(document.querySelectorAll('[data-app-cta]')).filter(function(cta) {
      return cta && cta.dataset && cta.dataset.ctaPlacement;
    });
    if (appCtas.length === 0) return;

    const seenAppCtas = new WeakSet();
    const appCtaObserver = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        const cta = entry.target;
        if (!entry.isIntersecting || seenAppCtas.has(cta) || !cta.dataset || !cta.dataset.ctaPlacement) return;
        seenAppCtas.add(cta);
        if (typeof gtag === 'function') {
          gtag('event', 'view_app_cta', {
            page_path: window.location.pathname,
            cta_placement: cta.dataset.ctaPlacement
          });
        }
        appCtaObserver.unobserve(cta);
      });
    }, { threshold: 0.5 });

    appCtas.forEach(function(cta) {
      appCtaObserver.observe(cta);
    });
  }
});
