'use strict';

// Temu competitor shop collector: one full-catalog scan; filters live in Product Library

(() => {
  const RUN_FLAG = '__TEMU_TOP_SALES_SCANNER_RUNNING__';
  const CANCEL_FLAG = '__TEMU_TOP_SALES_SCANNER_CANCELLED__';
  const MAX_SEE_MORE_CLICKS = 1000;
  const LOAD_TIMEOUT_MS = 22000;
  const SECOND_CHANCE_TIMEOUT_MS = 16000;
  const MANUAL_ASSIST_TIMEOUT_MS = 30000;

  if (window[RUN_FLAG]) {
    showOrUpdateOverlay('Một lần quét đang chạy trên trang này.', 'warning');
    return;
  }

  window[RUN_FLAG] = true;
  window[CANCEL_FLAG] = false;

  const handleSaveStatus = (message) => {
    if (message?.type !== 'TEMU_SAVE_STATUS') return;

    if (message.ok) {
      showOrUpdateOverlay(
        message.message || 'Đã lưu vào database.',
        message.partial || message.priceIncomplete ? 'warning' : 'success',
        !message.partial && !message.priceIncomplete
      );
    } else {
      showOrUpdateOverlay(
        message.message || 'Lưu database thất bại.',
        'error',
        false
      );
    }

    window[RUN_FLAG] = false;
    chrome.runtime.onMessage.removeListener(handleSaveStatus);
  };

  chrome.runtime.onMessage.addListener(handleSaveStatus);

  chrome.runtime.sendMessage({ type: 'TEMU_SCAN_STARTED' }).catch(() => {});

  chrome.runtime.sendMessage({type:'TEMU_SCAN_CONFIG'})
    .then(config => {
      if(!config?.ok)
        throw new Error('Không lấy được chế độ quét từ Dashboard. Hãy thử lại.');
      return run();
    })
    .then((payload) => {
      showOrUpdateOverlay(
        `Đã đọc ${payload.products.length} sản phẩm (${payload.sortMode}). Đang lưu vào extension database...`,
        'working'
      );

      return chrome.runtime.sendMessage({
        type: 'TEMU_SCAN_RESULT',
        payload
      });
    })
    .catch((error) => {
      window[RUN_FLAG] = false;
      chrome.runtime.onMessage.removeListener(handleSaveStatus);
      showOrUpdateOverlay(error?.message || String(error), 'error', false);
      chrome.runtime.sendMessage({
        type: 'TEMU_SCAN_ERROR',
        error: error?.message || String(error)
      }).catch(() => {});
    });

  async function run() {
    showOrUpdateOverlay('Đang quét tất cả sản phẩm của shop...', 'working');

    const mallId = extractMallId(location.href);
    if (!mallId) {
      throw new Error('Không đọc được Mall ID từ URL shop.');
    }

    // An unavailable or truly empty shop has no Sort by controls. Report its
    // actual state for BOTH research modes instead of a misleading sort error.
    assertShopHasProducts();

    if (detectVerificationPage()) {
      throw new Error('Temu đang yêu cầu xác minh. Hoàn tất xác minh rồi quét lại.');
    }

    let listElement = await waitForProductList(10000);
    if (!listElement) {
      assertShopHasProducts();
      throw new Error(
        'SHOP_PRODUCTS_NOT_READY: Chưa tìm thấy danh sách sản phẩm của shop. ' +
        'Hãy kiểm tra trang đã tải xong và đang ở mục Items rồi thử lại. ' +
        'Sản phẩm trong Top picks for you không được tính là sản phẩm shop.'
      );
    }

    const expectedAllItems = readShopItemTotal();
    const collected = new Map();
    let seeMoreClicks = 0;
    let incompleteReason = '';

    while (!window[CANCEL_FLAG]) {
      if (detectVerificationPage()) {
        throw new Error('Temu yêu cầu xác minh trong lúc quét. Quá trình đã dừng.');
      }
      assertShopHasProducts();

      // Only shop cards above the "Top picks for you" heading belong to
      // this scan. The recommendation grid and its See more are excluded.
      if (!listElement?.isConnected || isRecommendationList(listElement)) {
        listElement = findPrimaryProductList();
      }

      if (!listElement) {
        listElement = await waitForProductList(5000);
        if (!listElement) {
          incompleteReason = 'Danh sách sản phẩm bị thay thế và chưa tải lại được. Kết quả chỉ gồm các item đã đọc.';
          break;
        }
      }

      const cards = getShopProductCards(listElement);
      const parsedInVisualOrder = cards
        .map((card, index) => parseProductCard(card, index))
        .filter(Boolean);

      const currentProducts = new Map();

      for (const product of parsedInVisualOrder) {
        if (!currentProducts.has(product.goodsId)) {
          currentProducts.set(product.goodsId, product);
        }
      }

      for (const product of currentProducts.values()) {
        const existing = collected.get(product.goodsId);

        collected.set(product.goodsId, {
          ...product,
          // Temu re-renders cards during See more; don't lose a price
          // already observed earlier in THIS scan when one render is blank.
          priceText: product.priceText || existing?.priceText || '',
          price: product.priceText ? product.price : (existing?.price ?? null),
          webOrder: existing?.webOrder ?? collected.size
        });
      }

      const allCurrent = [...collected.values()];
      const positives = allCurrent.filter((item) => item.sold > 0);
      // Sold is an attribute for Library filtering, never a stop condition.

      showOrUpdateOverlay(
        `Quét tất cả · ${collected.size}${expectedAllItems?`/${expectedAllItems}`:''} item đã thu thập · ${positives.length} có sold${
          seeMoreClicks ? ` · Đã mở thêm ${seeMoreClicks} lần` : ''
        }`,
        'working'
      );
      chrome.runtime.sendMessage({type:'TEMU_SCAN_PROGRESS',count:collected.size,seeMoreClicks}).catch(()=>{});

      // The shop often advertises its total in "Search all 94 items".
      // Once every unique Goods ID is present, the scanner is complete even
      // when Temu leaves a stale See more control in the DOM.
      if (expectedAllItems && collected.size >= expectedAllItems) {
        break;
      }

      let seeMoreButton = findShopSeeMoreButton(listElement);

      if (!seeMoreButton) {
        // Some shop pages lazy-load the next cards when scrolling. Give it a
        // chance to append items or reveal a See more control before finishing.
        const beforeIds = new Set(getShopProductCards(listElement).map(getGoodsIdFromCard).filter(Boolean));
        const bottomCard = cards[cards.length-1];
        (bottomCard || listElement).scrollIntoView({block:'end',behavior:'instant'});
        await sleep(600);
        if(!listElement.isConnected) listElement=findPrimaryProductList();
        if(!listElement) throw new Error('Khu vực sản phẩm chính biến mất trong khi quét.');
        const grew=await waitForNewProducts(beforeIds,2000);
        listElement=findPrimaryProductList() || listElement;
        seeMoreButton=findShopSeeMoreButton(listElement);
        if(grew || seeMoreButton) continue;
        if(expectedAllItems && collected.size < expectedAllItems){
          incompleteReason=`Shop báo ${expectedAllItems} items nhưng chỉ đọc được ${collected.size}; không còn nút See more để mở tiếp.`;
        }
        break;
      }

      const clickLimit=MAX_SEE_MORE_CLICKS;
      if (seeMoreClicks >= clickLimit) {
        incompleteReason=`Đã tới giới hạn an toàn ${clickLimit} lần See more; cần quét lại để xác nhận các item còn lại.`;
        break;
      }

      const beforeScrollIds = currentShopIds(listElement);
      // The page can append cards while scrolling. Do not count this as a
      // click or dispatch another request until the new cards are collected.
      seeMoreButton.scrollIntoView({ block: 'center', behavior: 'instant' });
      await sleep(350);
      listElement = findPrimaryProductList() || listElement;
      if (hasAnyNewIds(beforeScrollIds)) continue;

      const beforeIds = currentShopIds(listElement);
      const action = await activateShopSeeMore(listElement, 'direct');
      if (!action.activated) {
        incompleteReason = `Không thể bấm See more: ${action.reason}. Đã giữ các item đọc được.`;
        break;
      }
      seeMoreClicks += 1;
      let loaded = await waitForNewProducts(beforeIds, LOAD_TIMEOUT_MS);

      if (!loaded && !window[CANCEL_FLAG]) {
        // A real click may hit an inner element, while the page's listener
        // is on pointerdown/up. Try a single human-like pointer sequence at
        // the *visible* center, not .click() on the ancestor text wrapper.
        // It remains a synthetic DOM event; websites that demand a trusted
        // user gesture will not accept it (see manual-assist fallback).
        const fallback = await activateShopSeeMore(
          findPrimaryProductList() || listElement,
          'pointer'
        );
        if (fallback.activated) {
          seeMoreClicks += 1;
          loaded = await waitForNewProducts(beforeIds, SECOND_CHANCE_TIMEOUT_MS);
        }
      }

      if (!loaded && !hasAnyNewIds(beforeIds) && !window[CANCEL_FLAG]) {
        // Some versions of Temu ignore untrusted script clicks entirely.
        // Instead of discarding a scan or pretending it completed, let the
        // user click the already-visible button once while this scanner
        // continues watching. No restart or rescan is necessary.
        showOrUpdateOverlay(
          `Đã đọc ${collected.size}${expectedAllItems?`/${expectedAllItems}`:''} items. ` +
          'Nút See more chưa phản hồi tự động. Hãy bấm See more thủ công một lần; ' +
          'scanner sẽ tự tiếp tục trong 30 giây.',
          'warning'
        );
        loaded = await waitForNewProducts(beforeIds, MANUAL_ASSIST_TIMEOUT_MS);
      }
      if (!loaded && !hasAnyNewIds(beforeIds)) {
        incompleteReason = 'See more chưa tải được sản phẩm mới sau hai kiểu click. ' +
          (expectedAllItems ? `Đã đọc ${collected.size}/${expectedAllItems} item. ` : '') +
          'Đã lưu danh sách hiện có dưới dạng CHƯA ĐẦY ĐỦ. ' +
          'Temu có thể chặn click giả lập; vui lòng bấm See more thủ công nếu cần rồi Scan lại.';
        break;
      }
      listElement=findPrimaryProductList() || listElement;
    }

    if(window[CANCEL_FLAG])throw new Error('Đã hủy quét theo yêu cầu. Không lưu kết quả chưa hoàn chỉnh.');

    // Product tiles can arrive before their price fragments hydrate. Re-read
    // the already loaded shop cards a few times before persisting the scan.
    // Do not open another page or borrow prices from recommendation cards.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const withoutPrice = [...collected.values()].filter(p => !p.priceText).length;
      if (!withoutPrice) break;
      if (attempt) await sleep(650);
      const list = findPrimaryProductList();
      if (!list) break;
      for (const card of getShopProductCards(list)) {
        const id = getGoodsIdFromCard(card);
        const existing = collected.get(id);
        if (!existing || existing.priceText) continue;
        const priceText = readVisiblePriceText(card);
        if (!priceText) continue;
        existing.priceText = priceText;
        existing.price = parseCurrency(priceText);
      }
    }

    const products = [...collected.values()]
      .sort((a, b) => a.webOrder - b.webOrder || a.goodsId.localeCompare(b.goodsId))
      .map((item, index) => ({ ...item, rank: index + 1 }));

    if (!products.length) {
      throw new Error('No products were found in the competitor shop product area.');
    }

    const totalProductSold = products.reduce((sum, item) => sum + item.sold, 0);
    const shopStats = extractShopStats();

    return {
      scanId: crypto.randomUUID(),
      capturedAt: new Date().toISOString(),
      source: 'DOM',
      mallId,
      shopName: extractShopName(mallId),
      pageUrl: location.href,
      sortMode: 'All items',
      shopHeaderSold: shopStats.sold,
      shopHeaderSoldText: shopStats.soldText,
      productsWithSold: products.filter(item => item.sold > 0).length,
      totalProductSold,
      seeMoreClicks,
      scanComplete: !incompleteReason,
      scanWarning: incompleteReason,
      products
    };
  }

  function getProductCards(listElement) {
    if (!listElement) return [];

    const primary = [
      ...listElement.querySelectorAll(
        '[data-tooltip^="goodContainer-"]'
      )
    ];

    let cards;

    if (primary.length) {
      cards = uniqueElements(
        primary
          .map((element) => findCardRootFromElement(element, listElement, getGoodsIdFromCard(element)))
          .filter((card) => listElement.contains(card))
      );
    } else {
      const fallbackLinks = [
        ...listElement.querySelectorAll(
          'a[href*="goods_id="], a[href*="-g-"]'
        )
      ];

      cards = uniqueElements(
        fallbackLinks
          .map((link) =>
            findCardRootFromLink(link, listElement)
          )
          .filter(Boolean)
      );
    }

    return sortCardsByVisualPosition(
      cards.filter(isVisible)
    );
  }

  // The shop may render "Top picks for you" with its *own* product grid and
  // "See more" button directly after the seller's items. Its products are
  // recommendations, NOT stock belonging to the scanned Seller Mall.
  // Treat that heading as a hard visual boundary. Restrict BOTH cards and
  // See more controls, even when Temu reuses .js-goods-list / nested wrappers.
  const RECOMMENDATION_HEADING = /^(?:top picks for you|recommended for you|you may also like|customers also viewed)(?:\s*[:\-].*)?$/i;

  function getShopRecommendationBoundary() {
    const headingSelectors = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
    const headings = [...document.querySelectorAll(headingSelectors)];
    // The title is sometimes a plain div/span instead of a semantic heading.
    // Scan those only when no semantic heading is found, avoiding expensive
    // all-div geometry checks on shops with hundreds of cards.
    const matching = headings.filter(node =>
      RECOMMENDATION_HEADING.test(normalizeText(node.textContent)) && isVisible(node)
    );
    if (!matching.length) {
      matching.push(...[...document.querySelectorAll('div, span, p, strong')]
        .filter(node => (node.textContent?.length || 0) <= 90)
        .filter(node => RECOMMENDATION_HEADING.test(normalizeText(node.textContent)))
        .filter(isVisible));
    }
    if (!matching.length) return null;
    return Math.min(...matching.map(node =>
      node.getBoundingClientRect().top + window.scrollY
    ));
  }

  function isBeforeShopRecommendations(element, boundary) {
    if (!element?.isConnected) return false;
    return boundary === null ||
      element.getBoundingClientRect().top + window.scrollY < boundary - 1;
  }

  // Temu can replace the entire .js-goods-list after See more, or append the
  // next batch as another .js-goods-list. Refresh live fragments on each poll,
  // but NEVER pull the recommendation section into the shop collection.
  function getShopProductLists(primary) {
    const livePrimary = primary?.isConnected ? primary : findPrimaryProductList();
    if (!livePrimary) return [];
    const boundary = getShopRecommendationBoundary();
    const top = livePrimary.getBoundingClientRect().top + window.scrollY;
    const lists = [...document.querySelectorAll('.js-goods-list')]
      .filter(isVisible)
      .filter(list => isBeforeShopRecommendations(list, boundary))
      .filter(list => getRawProductCount(list) > 0 && !isRecommendationList(list, boundary))
      .filter(list => list.getBoundingClientRect().top + window.scrollY >= top - 80)
      .sort((a,b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    return lists.length ? lists :
      isBeforeShopRecommendations(livePrimary, boundary) ? [livePrimary] : [];
  }

  function getShopProductCards(primary) {
    const boundary = getShopRecommendationBoundary();
    return sortCardsByVisualPosition(uniqueElements(
      getShopProductLists(primary).flatMap(list => getProductCards(list))
    ).filter(card => isBeforeShopRecommendations(card, boundary)));
  }

  function findShopSeeMoreButton(primary) {
    const lists = getShopProductLists(primary);
    for (const list of lists.slice().reverse()) {
      const button = findSeeMoreButton(list);
      if (button) return button;
    }
    return null;
  }

  function hasAnyNewIds(beforeIds) {
    const primary=findPrimaryProductList();
    if(!primary)return false;
    return getShopProductCards(primary).some(card=>{
      const id=getGoodsIdFromCard(card);
      return Boolean(id) && !beforeIds.has(id);
    });
  }

  function sortCardsByVisualPosition(cards) {
    const items = cards
      .map((element, originalIndex) => {
        const rect = element.getBoundingClientRect();

        return {
          element,
          originalIndex,
          top: rect.top + window.scrollY,
          left: rect.left + window.scrollX,
          height: rect.height
        };
      })
      .sort((a, b) => {
        if (a.top !== b.top) return a.top - b.top;
        if (a.left !== b.left) return a.left - b.left;
        return a.originalIndex - b.originalIndex;
      });

    const rows = [];

    for (const item of items) {
      const tolerance = Math.max(
        12,
        Math.min(30, item.height * 0.2)
      );

      const lastRow = rows[rows.length - 1];

      if (
        lastRow &&
        Math.abs(item.top - lastRow.referenceTop) <= tolerance
      ) {
        lastRow.items.push(item);
        lastRow.referenceTop =
          lastRow.items.reduce(
            (sum, current) => sum + current.top,
            0
          ) / lastRow.items.length;
      } else {
        rows.push({
          referenceTop: item.top,
          items: [item]
        });
      }
    }

    return rows.flatMap((row) =>
      row.items
        .sort((a, b) => {
          if (a.left !== b.left) return a.left - b.left;
          return a.originalIndex - b.originalIndex;
        })
        .map((item) => item.element)
    );
  }

  /** Temu frequently places `data-tooltip="goodContainer-ID"` on the
   * image/link wrapper while the displayed price sits in a SIBLING element.
   * The previous scanner returned only that wrapper and lost every price.
   * Expand upward only as far as the smallest ancestor that contains the
   * product's image and displayed price. Never cross into another Goods ID.
   */
  function containsDifferentGoodsId(node, goodsId) {
    if (!goodsId) return true;
    const seeds = [node, ...node.querySelectorAll(
      '[data-tooltip^="goodContainer-"], a[href*="goods_id="], a[href*="-g-"]'
    )];
    for (const seed of seeds) {
      const tooltip = seed.getAttribute?.('data-tooltip') || '';
      const tooltipId = tooltip.match(/goodContainer-(\d+)/)?.[1];
      if (tooltipId && tooltipId !== goodsId) return true;
      const link = seed.getAttribute?.('href') || '';
      const linkId = link ? extractGoodsId(link) : '';
      if (linkId && linkId !== goodsId) return true;
    }
    return false;
  }

  function findCardRootFromElement(seed, listElement, goodsId) {
    const fallback = seed.closest?.('[role="group"]') || seed;
    let node = seed;
    for (let depth = 0; node && depth < 12; depth += 1, node = node.parentElement) {
      if (node === listElement || (listElement && !listElement.contains(node))) break;
      // A shared grid/list ancestor could contain many prices. Do not use it.
      if (containsDifferentGoodsId(node, goodsId)) break;
      if (node.querySelector?.('img') && readVisiblePriceText(node)) return node;
    }
    return !containsDifferentGoodsId(fallback, goodsId) ? fallback : seed;
  }

  function findCardRootFromLink(link, listElement) {
    return findCardRootFromElement(link, listElement, extractGoodsId(link.href)) || link.parentElement;
  }

  function parseProductCard(card, visualIndex) {
    const goodsId = getGoodsIdFromCard(card);
    if (!goodsId) return null;

    const productLink = [...card.querySelectorAll('a[href]')].find(
      (anchor) => extractGoodsId(anchor.href) === goodsId
    );

    const title = normalizeText(
      card.getAttribute('aria-label') ||
      card.querySelector(`[data-tooltip^="goodContainer-${goodsId}"]`)?.getAttribute(
        'data-tooltip-title'
      ) ||
      card.querySelector('[data-tooltip-title]')?.getAttribute('data-tooltip-title') ||
      productLink?.getAttribute('aria-label') ||
      productLink?.textContent ||
      ''
    );

    if (!title) return null;

    const allText = collectNodeText(card);
    const soldInfo = parseSold(allText);
    // The direct span is the displayed price, e.g. "$27.33". The sibling
    // aria-hidden div repeats the same amount in decorated fragments.
    const priceText = readVisiblePriceText(card);

    const imageUrl = pickBestImage(card);
    const productUrl = productLink
      ? new URL(productLink.getAttribute('href'), location.origin).href
      : buildFallbackProductUrl(goodsId);

    return {
      visualIndex,
      goodsId,
      title,
      sold: soldInfo.value,
      soldText: soldInfo.text,
      price: parseCurrency(priceText),
      priceText,
      stock: extractStockText(allText),
      productUrl,
      imageUrl
    };
  }

  /** Read one *displayed* USD price, not the market/original price, deal
   * savings, hidden decorative duplicates or another item's price.
   * The caller passes a single-Goods-ID card root, never the whole grid.
   */
  function readVisiblePriceText(card) {
    const dollar = (value) => {
      const text = normalizeText(value);
      return /^\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(text)
        ? text.replace(/\s+/g, '') : '';
    };
    // Keep the original stable Temu selector as the first preference.
    const direct = dollar(card.querySelector?.('[data-type="price"] > span')?.textContent);
    if (direct) return direct;
    const marked = card.querySelector?.('[data-type="price"]');
    if (marked) {
      // Some builds omit the accessible direct span and only emit the
      // aria-hidden decorated "$", integer and fractional spans.
      const visibleAmount = dollar(marked.querySelector?.('[aria-hidden="true"]')?.textContent?.replace(/\s+/g, ''));
      if (visibleAmount) return visibleAmount;
      const simpleAmount = dollar(marked.textContent);
      if (simpleAmount) return simpleAmount;
      return ''; // Explicit price container exists but is not unambiguous.
    }
    // Revised cards sometimes omit data-type="price". Only accept a unique
    // standalone, visible currency node inside this one product card. A
    // struck original price, aria-hidden decoration or savings label is NOT
    // an acceptable fallback.
    const amounts = new Set();
    for (const node of card.querySelectorAll?.('span, strong, b, div') || []) {
      const amount = dollar(node.textContent);
      if (!amount || node.closest?.('del, s, strike, [aria-hidden="true"], [data-type="market-price"], [data-type="origin-price"]')) continue;
      // Choose the leaf displaying the amount, not an outer div whose only
      // dollar text comes from a hidden or struck child element.
      if ([...node.querySelectorAll?.('span, strong, b, div') || []]
        .some(child => dollar(child.textContent) === amount)) continue;
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(node) : null;
      if (style?.display === 'none' || style?.visibility === 'hidden' ||
          /line-through/.test(style?.textDecorationLine || style?.textDecoration || '')) continue;
      if (typeof node.getClientRects === 'function' && node.getClientRects().length === 0) continue;
      amounts.add(amount);
    }
    return amounts.size === 1 ? [...amounts][0] : '';
  }

  function getGoodsIdFromCard(card) {
    const tooltip = card.querySelector?.('[data-tooltip^="goodContainer-"]')
      ?.getAttribute('data-tooltip');
    const tooltipMatch = tooltip?.match(/goodContainer-(\d+)/);
    if (tooltipMatch) return tooltipMatch[1];

    const ownTooltip = card.getAttribute?.('data-tooltip');
    const ownMatch = ownTooltip?.match(/goodContainer-(\d+)/);
    if (ownMatch) return ownMatch[1];

    for (const anchor of card.querySelectorAll?.('a[href]') || []) {
      const id = extractGoodsId(anchor.href);
      if (id) return id;
    }

    return '';
  }

  function extractGoodsId(rawUrl) {
    if (!rawUrl) return '';

    const queryMatch = String(rawUrl).match(/[?&]goods_id=(\d+)/i);
    if (queryMatch) return queryMatch[1];

    const seoMatch = String(rawUrl).match(/-g-(\d+)(?:\.html)?(?:[?#]|$)/i);
    return seoMatch?.[1] || '';
  }

  function extractMallId(rawUrl) {
    try {
      const url = new URL(rawUrl);
      const queryId = url.searchParams.get('mall_id');
      if (queryId && /^\d+$/.test(queryId)) return queryId;

      return url.pathname.match(/-m-(\d+)\.html$/i)?.[1] || '';
    } catch {
      return '';
    }
  }

  function extractShopName(mallId) {
    const heading = [...document.querySelectorAll('h1')]
      .map((element) => normalizeText(element.textContent))
      .find(Boolean);

    if (heading) return heading;

    const profileImageAlt = normalizeText(
      document.querySelector('img[alt][src*="seller-public"]')?.getAttribute('alt')
    );
    if (profileImageAlt) return profileImageAlt;

    const title = normalizeText(document.title.replace(/\s*-\s*Shop Deals At Temu.*$/i, ''));
    return title || `Mall ${mallId}`;
  }

  function extractShopStats() {
    const heading = document.querySelector('h1');
    let node = heading;

    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      const text = normalizeText(node.innerText || node.textContent);
      if (/followers?/i.test(text) && /\bsold\b/i.test(text) && /\bitems?\b/i.test(text)) {
        const match = text.match(/([\d.,]+\s*[KMB]?\+?)\s+Sold\b/i);
        return {
          sold: parseCompactNumber(match?.[1] || ''),
          soldText: match?.[0] || ''
        };
      }
    }

    return { sold: null, soldText: '' };
  }

  function readShopItemTotal() {
    // Only the shop's "Search all N items" text is used, not the cart
    // drawer's count or arbitrary recommendation-section numbers.
    const inputs = [...document.querySelectorAll('input[placeholder], [role="searchbox"][aria-label]')];
    for (const input of inputs) {
      const label = normalizeText(input.getAttribute('placeholder') || input.getAttribute('aria-label'));
      const match = label.match(/^Search all ([\d,]+) items?$/i);
      if (match) {
        const total = Number(match[1].replace(/,/g, ''));
        if (Number.isSafeInteger(total) && total >= 0 && total <= 100000) return total;
      }
    }
    return null;
  }

  function currentShopIds(primary) {
    return new Set(getShopProductCards(primary).map(getGoodsIdFromCard).filter(Boolean));
  }

  function findClickableAtCenter(element) {
    if (!element?.isConnected || !isVisible(element)) return null;
    const rect = element.getBoundingClientRect();
    // Test near the text and center of the orange button. Mouse clicks on
    // inner spans/images are not equivalent to Element.click() on a wrapper
    // if the site attaches listeners to the child.
    const points = [
      [0.5, 0.5], [0.35, 0.5], [0.65, 0.5], [0.5, 0.35]
    ];
    for (const [fx, fy] of points) {
      const x = Math.max(0, Math.min(innerWidth - 1, rect.left + rect.width * fx));
      const y = Math.max(0, Math.min(innerHeight - 1, rect.top + rect.height * fy));
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(element === hit || element.contains(hit))) continue;
      // Native click delegation on the deepest visible target, not an outer
      // text-match that may have no click handler.
      return {hit, x, y};
    }
    return null;
  }

  async function activateShopSeeMore(primary, method) {
    const visibleButton = findShopSeeMoreButton(primary);
    if (!visibleButton) return {activated: false, reason: 'không thấy nút'};
    if (visibleButton.matches(':disabled, [aria-disabled="true"]')) {
      return {activated: false, reason: 'nút đang vô hiệu hóa'};
    }
    visibleButton.scrollIntoView({block:'center', behavior:'instant'});
    await sleep(240);
    const live = findShopSeeMoreButton(findPrimaryProductList() || primary);
    if (!live) return {activated:false, reason:'nút biến mất sau khi scroll'};
    const target = findClickableAtCenter(live);
    if (!target) return {activated:false, reason:'nút bị lớp khác che hoặc ngoài khung hình'};
    const {hit, x, y} = target;
    const clickTarget = () => {
      if (typeof hit.click === 'function') hit.click();
      else hit.dispatchEvent(new MouseEvent('click', {
        bubbles:true, cancelable:true, composed:true, clientX:x, clientY:y
      }));
    };
    try {
      if (method === 'direct') {
        clickTarget();
      } else {
        const init = {bubbles:true, cancelable:true, composed:true, clientX:x, clientY:y, button:0, buttons:1};
        if (typeof PointerEvent !== 'undefined') {
          hit.dispatchEvent(new PointerEvent('pointerover', {...init, pointerId:1, pointerType:'mouse', isPrimary:true}));
          hit.dispatchEvent(new PointerEvent('pointerdown', {...init, pointerId:1, pointerType:'mouse', isPrimary:true}));
        }
        hit.dispatchEvent(new MouseEvent('mousedown', init));
        if (typeof PointerEvent !== 'undefined') {
          hit.dispatchEvent(new PointerEvent('pointerup', {...init, buttons:0, pointerId:1, pointerType:'mouse', isPrimary:true}));
        }
        hit.dispatchEvent(new MouseEvent('mouseup', {...init, buttons:0}));
        clickTarget();
      }
      return {activated:true, reason:''};
    } catch (error) {
      return {activated:false, reason:String(error?.message || error)};
    }
  }

  function isSeeMoreText(element) {
    const aria = normalizeText(element.getAttribute?.('aria-label')).toLowerCase();
    const value = normalizeText(element.textContent).toLowerCase();
    return aria === 'see more' || aria === 'see more items' ||
      value === 'see more' || value === 'see more items';
  }

  function seeMoreCandidates(includePlain = false) {
    const interactive = [...document.querySelectorAll(
      '[aria-label="See more"], [aria-label="See more items"], button, a, [role="button"], [role="link"]'
    )].filter(isSeeMoreText);
    if (!includePlain) return uniqueElements(interactive);

    // Some Temu versions render their orange button as a plain div/span
    // with a click handler, without role="button". Only in this case look for
    // exact leaf text, then find the nearest clickable-looking ancestor.
    const leaves = [...document.querySelectorAll('span, div')]
      .filter(isSeeMoreText)
      .filter(node => ![...node.children].some(isSeeMoreText));
    return uniqueElements(leaves.map(node => {
      let candidate = node;
      for (let level = 0; level < 4 && candidate.parentElement; level++) {
        const parent = candidate.parentElement;
        if (!isVisible(parent)) break;
        const text = normalizeText(parent.textContent).toLowerCase();
        if (text !== 'see more' && text !== 'see more items') break;
        candidate = parent;
        if (getComputedStyle(candidate).cursor === 'pointer' ||
            candidate.hasAttribute('tabindex')) break;
      }
      return candidate;
    }));
  }

  function findSeeMoreButton(listElement) {
    if (!listElement?.isConnected) return null;
    const boundary = getShopRecommendationBoundary();
    if (!isBeforeShopRecommendations(listElement, boundary)) return null;
    // When a single parent wraps both shop cards and recommendations, its
    // bottom is too low. Anchor to the last *shop* card instead.
    const shopCards = getProductCards(listElement)
      .filter(card => isBeforeShopRecommendations(card, boundary));
    const listBottom = shopCards.length
      ? Math.max(...shopCards.map(card => card.getBoundingClientRect().bottom + window.scrollY))
      : listElement.getBoundingClientRect().bottom + window.scrollY;
    const nearest = (candidates) => candidates
      .filter(isVisible)
      .filter(element => isBeforeShopRecommendations(element, boundary))
      .filter(element => {
        if (isInsideRecommendationSection(element)) return false;
        const top = element.getBoundingClientRect().top + window.scrollY;
        const distance = top - listBottom;
        // The shop's See more belongs just below its item grid. Do not
        // activate buttons in recommendations or a separate cart panel.
        return distance >= -80 && distance <= 1000;
      })
      .sort((a, b) => {
        const aTop = a.getBoundingClientRect().top + window.scrollY;
        const bTop = b.getBoundingClientRect().top + window.scrollY;
        return Math.abs(aTop - listBottom) - Math.abs(bTop - listBottom);
      })[0] || null;

    // Prefer semantic controls; still allow an unlabelled div/span if the
    // only semantic See more belongs to recommendations elsewhere.
    return nearest(seeMoreCandidates()) || nearest(seeMoreCandidates(true));
  }

  async function waitForNewProducts(beforeIds, timeoutMs) {
    return new Promise((resolve) => {
      let settled = false;
      let intervalId;

      const finish = (value) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        clearInterval(intervalId);
        clearTimeout(timeoutId);
        resolve(value);
      };

      const check = () => {
        if (hasAnyNewIds(beforeIds)) finish(true);
      };

      const observer = new MutationObserver(check);
      // Observe the document, not the former list's parent (which Temu can
      // detach and replace during a See more request).
      observer.observe(document.body, { childList: true, subtree: true });

      intervalId = setInterval(check, 300);
      const timeoutId = setTimeout(() => finish(false), timeoutMs);
      check();
    });
  }

  async function waitForProductList(timeoutMs) {
    const existing = findPrimaryProductList();
    if (existing) return existing;
    if (detectUnavailableOrEmptyShop()) return null;

    return new Promise((resolve) => {
      let settled = false;
      let intervalId;

      const finish = (value) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        clearInterval(intervalId);
        clearTimeout(timeoutId);
        resolve(value);
      };

      const check = () => {
        // Resolve early when Temu displays its explicit unavailable/empty
        // state. The caller reports the reason, not a generic list timeout.
        if (detectUnavailableOrEmptyShop()) { finish(null); return; }
        const list = findPrimaryProductList();
        if (list) finish(list);
      };

      const observer = new MutationObserver(check);
      observer.observe(document.documentElement, { childList: true, subtree: true });

      intervalId = setInterval(check, 300);
      const timeoutId = setTimeout(() => finish(null), timeoutMs);
      check();
    });
  }

  function findPrimaryProductList() {
    const boundary = getShopRecommendationBoundary();
    const lists = [...document.querySelectorAll('.js-goods-list')]
      .filter(isVisible)
      .filter((list) => isBeforeShopRecommendations(list, boundary))
      .filter((list) => getRawProductCount(list) > 0)
      .filter((list) => !isRecommendationList(list, boundary));

    if (!lists.length) return null;

    const sortAnchors = findSortAnchors();

    const scored = lists.map((list) => {
      const rect = list.getBoundingClientRect();
      const absoluteTop = rect.top + window.scrollY;
      let score = Math.min(getRawProductCount(list), 100) * 2;

      for (const anchor of sortAnchors) {
        const anchorRect = anchor.getBoundingClientRect();
        const anchorBottom = anchorRect.bottom + window.scrollY;
        const distance = absoluteTop - anchorBottom;

        if (distance >= -100 && distance <= 2500) {
          score += 1200 - Math.min(distance, 1200);
        }
      }

      const nearbyHeading = getNearestPrecedingHeading(list);
      if (nearbyHeading) {
        const headingText = normalizeText(nearbyHeading.textContent);
        if (/top picks for you|recommended for you|you may also like/i.test(headingText)) {
          score -= 5000;
        }
      }

      if (findNearbySeeMoreButton(list)) score += 250;

      return { list, score, absoluteTop };
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.absoluteTop - b.absoluteTop;
    });

    return scored[0]?.score > -1000 ? scored[0].list : null;
  }

  function findSortAnchors() {
    const exactTopSales = [...document.querySelectorAll('[role="button"], button')]
      .filter(isVisible)
      .filter((element) => normalizeText(element.textContent) === 'Top sales');

    const sortLabels = [...document.querySelectorAll('div, span, label')]
      .filter(isVisible)
      .filter((element) => normalizeText(element.textContent) === 'Sort by');

    return uniqueElements([...exactTopSales, ...sortLabels]);
  }

  function getRawProductCount(list) {
    const tooltipCount = list.querySelectorAll(
      '[data-tooltip^="goodContainer-"]'
    ).length;

    if (tooltipCount) return tooltipCount;

    return list.querySelectorAll(
      'a[href*="goods_id="], a[href*="-g-"]'
    ).length;
  }

  function isRecommendationList(list, boundary = getShopRecommendationBoundary()) {
    if (!list || !isBeforeShopRecommendations(list, boundary)) return true;
    if (isInsideRecommendationSection(list)) return true;

    const heading = getNearestPrecedingHeading(list);
    if (!heading) return false;

    const listTop = list.getBoundingClientRect().top + window.scrollY;
    const headingBottom = heading.getBoundingClientRect().bottom + window.scrollY;
    const distance = listTop - headingBottom;
    const text = normalizeText(heading.textContent);

    return (
      distance >= -50 &&
      distance <= 700 &&
      /top picks for you|recommended for you|you may also like|customers also viewed/i.test(text)
    );
  }

  function isInsideRecommendationSection(element) {
    let node = element;
    const elementTop = element.getBoundingClientRect().top + window.scrollY;

    for (let depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
      const headings = [...node.querySelectorAll?.(
        ':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6, :scope > [role="heading"]'
      ) || []];

      // A shared parent may contain the shop grid FIRST and a recommendation
      // heading AFTER it. Presence in a common ancestor alone is NOT enough.
      if (headings.some(heading =>
        RECOMMENDATION_HEADING.test(normalizeText(heading.textContent)) &&
        heading.getBoundingClientRect().top + window.scrollY <= elementTop
      )) {
        return true;
      }
    }

    return false;
  }

  function getNearestPrecedingHeading(element) {
    const elementTop = element.getBoundingClientRect().top + window.scrollY;

    return [...document.querySelectorAll(
      'h1, h2, h3, h4, h5, h6, [role="heading"]'
    )]
      .filter(isVisible)
      .map((heading) => ({
        heading,
        bottom: heading.getBoundingClientRect().bottom + window.scrollY
      }))
      .filter((item) => item.bottom <= elementTop + 50)
      .sort((a, b) => b.bottom - a.bottom)[0]?.heading || null;
  }

  function findNearbySeeMoreButton(listElement) {
    return Boolean(findSeeMoreButton(listElement));
  }

  function parseSold(text) {
    const normalized = normalizeText(text).replace(/,/g, '');
    const match = normalized.match(/(\d+(?:\.\d+)?)\s*([KMB])?\+?\s+sold\b/i);

    if (!match) return { value: 0, text: '' };

    let value = Number(match[1]);
    const suffix = match[2]?.toUpperCase();

    if (suffix === 'K') value *= 1_000;
    if (suffix === 'M') value *= 1_000_000;
    if (suffix === 'B') value *= 1_000_000_000;

    return {
      value: Math.floor(value),
      text: match[0]
    };
  }

  function parseCompactNumber(text) {
    const normalized = String(text || '').replace(/,/g, '').trim();
    const match = normalized.match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
    if (!match) return null;

    let value = Number(match[1]);
    const suffix = match[2]?.toUpperCase();

    if (suffix === 'K') value *= 1_000;
    if (suffix === 'M') value *= 1_000_000;
    if (suffix === 'B') value *= 1_000_000_000;

    return Math.floor(value);
  }

  function parseCurrency(text) {
    const match = String(text || '')
      .replace(/,/g, '')
      .match(/(?:USD\s*)?\$\s*(\d+(?:\.\d{1,2})?)/i);

    return match ? Number(match[1]) : null;
  }

  function extractStockText(text) {
    const normalized = normalizeText(text);
    return (
      normalized.match(/Last\s+\d+\s+at\s+promo\s+price/i)?.[0] ||
      normalized.match(/Only\s+\d+\s+left/i)?.[0] ||
      normalized.match(/\d+\s+LEFT!/i)?.[0] ||
      ''
    );
  }

  function pickBestImage(card) {
    const images = [...card.querySelectorAll('img[src]')]
      .filter((img) => !/svg|icon/i.test(img.src))
      .filter((img) => /kwcdn|temucdn/i.test(img.src));

    if (!images.length) return '';

    images.sort((a, b) => {
      const aScore = (a.naturalWidth || a.width || 0) * (a.naturalHeight || a.height || 0);
      const bScore = (b.naturalWidth || b.width || 0) * (b.naturalHeight || b.height || 0);
      return bScore - aScore;
    });

    return images[0].currentSrc || images[0].src || '';
  }

  function buildFallbackProductUrl(goodsId) {
    const url = new URL('/goods.html', location.origin);
    url.searchParams.set('goods_id', goodsId);
    return url.href;
  }

  function collectNodeText(node) {
    const labels = [...node.querySelectorAll?.('[aria-label]') || []]
      .map((element) => element.getAttribute('aria-label'))
      .filter(Boolean)
      .join(' ');

    return normalizeText(
      `${node.innerText || ''} ${node.textContent || ''} ${node.getAttribute?.('aria-label') || ''} ${labels}`
    );
  }


  // A storefront may be unavailable/empty while Temu still renders the
  // unrelated recommendation grid below "Top picks for you". Never infer
  // that an empty shop has products merely because recommendations exist.
  // Only explicit, VISIBLE notices above the recommendation boundary (or
  // the shop-specific Search all 0 items label) establish this state.
  function detectUnavailableOrEmptyShop() {
    const unavailable = /^(?:this\s+(?:store|shop)\s+is\s+(?:currently\s+)?(?:unavailable|not\s+available|closed)|(?:store|shop)\s+is\s+(?:currently\s+)?(?:unavailable|closed)|this\s+store\s+is\s+no\s+longer\s+available)\s*[.!]?$/i;
    const empty = /^(?:no\s+(?:products|items)(?:\s+(?:available|yet|found|to\s+show|in\s+this\s+(?:store|shop)))?|this\s+(?:store|shop)\s+has\s+no\s+(?:products|items)|there\s+are\s+no\s+(?:products|items)(?:\s+(?:available|yet))?)\s*[.!]?$/i;
    const boundary = getShopRecommendationBoundary();
    const nodes = document.querySelectorAll(
      'div, span, p, h1, h2, h3, h4, h5, h6, [role="status"], [role="alert"]'
    );
    for (const node of nodes) {
      const raw = node.textContent || '';
      if (raw.length > 150) continue;
      const text = normalizeText(raw);
      let kind = '';
      if (unavailable.test(text)) kind = 'unavailable';
      else if (empty.test(text)) kind = 'empty';
      if (!kind || !isVisible(node) || !isBeforeShopRecommendations(node, boundary)) continue;
      // Prefer the smallest matching element. A large wrapper could duplicate
      // a hidden notice and should not be accepted as storefront evidence.
      const matchingChild = [...node.children].some(child =>
        normalizeText(child.textContent) === text && isVisible(child)
      );
      if (matchingChild) continue;
      return {kind, evidence: text};
    }
    // An old zero-count placeholder must not override already-rendered shop
    // products during a dynamic update.
    if (readShopItemTotal() === 0 && !findPrimaryProductList()) {
      return {kind: 'empty', evidence: 'Search all 0 items'};
    }
    return null;
  }

  function assertShopHasProducts() {
    const state = detectUnavailableOrEmptyShop();
    if (!state) return;
    if (state.kind === 'unavailable') {
      throw new Error(
        'SHOP_UNAVAILABLE: Shop Temu này đang không khả dụng (' +
        state.evidence + '). Không thể quét sản phẩm shop; ' +
        'Top picks for you là gợi ý từ Temu và sẽ bị bỏ qua.'
      );
    }
    throw new Error(
      'SHOP_EMPTY: Shop Temu không có sản phẩm để quét (' +
      state.evidence + '). Không lấy sản phẩm từ Top picks for you.'
    );
  }

  function detectVerificationPage() {
    const bodyText = normalizeText(document.body?.innerText || '');
    if (
      /verify you are human|security verification|slide to verify|captcha/i.test(bodyText)
    ) {
      return true;
    }

    return Boolean(
      document.querySelector(
        'iframe[src*="captcha"], iframe[src*="verify"], [class*="captcha" i], [id*="captcha" i]'
      )
    );
  }

  function isVisible(element) {
    if (!element?.isConnected) return false;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();

    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      Number(style.opacity || 1) > 0 &&
      rect.width > 0 &&
      rect.height > 0
    );
  }

  function uniqueElements(elements) {
    return [...new Set(elements)];
  }

  function normalizeText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function showOrUpdateOverlay(message, state = 'working', autoClose = false) {
    let root = document.getElementById('__temu_top_sales_overlay');

    if (!root) {
      root = document.createElement('div');
      root.id = '__temu_top_sales_overlay';
      root.innerHTML = `
        <div data-role="title">Temu Listing Manager</div>
        <div data-role="message"></div>
      `;
      Object.assign(root.style, {
        position: 'fixed',
        top: '16px',
        right: '16px',
        zIndex: '2147483647',
        width: '330px',
        padding: '14px 16px',
        borderRadius: '12px',
        background: '#111827',
        color: '#FFFFFF',
        boxShadow: '0 12px 36px rgba(0,0,0,.28)',
        fontFamily: 'Arial, sans-serif',
        fontSize: '14px',
        lineHeight: '1.45'
      });

      const title = root.querySelector('[data-role="title"]');
      Object.assign(title.style, {
        fontWeight: '700',
        marginBottom: '6px'
      });

      document.documentElement.appendChild(root);
    }

    const colors = {
      working: '#F59E0B',
      success: '#10B981',
      error: '#EF4444',
      warning: '#F59E0B'
    };

    root.style.borderLeft = `5px solid ${colors[state] || colors.working}`;
    root.querySelector('[data-role="message"]').textContent = message;

    if (autoClose) {
      setTimeout(() => root.remove(), 8000);
    }
  }
})();
