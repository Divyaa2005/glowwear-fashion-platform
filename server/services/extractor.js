const cheerio = require('cheerio');

// Extract clean http(s) URL and optional share caption from pasted text
function parseSharedInput(rawInput) {
  const input = (rawInput || '').trim();
  if (!input) return { url: '', shareCaption: '' };

  const urlMatch = input.match(/https?:\/\/[^\s<>"{}|\\^`\[\]]+/i);
  if (urlMatch) {
    const extractedUrl = urlMatch[0].replace(/[),.;!?]+$/, '');
    const remainder = input
      .replace(urlMatch[0], ' ')
      .replace(/take a look at this|check out this|on flipkart|on amazon|on myntra|on meesho|on ajio|limited-time deal:?/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { url: extractedUrl, shareCaption: remainder };
  }

  return {
    url: /^https?:\/\//i.test(input) ? input : 'https://' + input,
    shareCaption: ''
  };
}

// Detect platform from URL hostname
function detectPlatform(urlString) {
  try {
    const parsed = new URL(urlString);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('myntra.com') || host.includes('mynt.it')) return 'Myntra';
    if (host.includes('flipkart.com') || host.includes('fkrt.it')) return 'Flipkart';
    if (host.includes('amazon.') || host.includes('amzn.')) return 'Amazon';
    if (host.includes('ajio.com')) return 'AJIO';
    if (host.includes('meesho.com')) return 'Meesho';
    if (host.includes('nykaa.') || host.includes('nykaafashion.')) return 'Nykaa';
    if (host.includes('zara.com')) return 'Zara';
    if (host.includes('hm.com')) return 'H&M';
    if (host.includes('urbanic.com')) return 'Urbanic';

    const parts = host.replace(/^www\./, '').split('.');
    if (parts.length >= 2) {
      const name = parts[0];
      return name.charAt(0).toUpperCase() + name.slice(1);
    }
    return 'Other';
  } catch (e) {
    return 'Other';
  }
}

// Detect category from URL tokens or title
function detectCategory(urlString, text = '') {
  const combined = `${urlString} ${text}`.toLowerCase();
  if (/(saree|salwar|kurta|kurti|lehenga|ethnic|anarkali|dupatta|palazzo|sharara|\bsuit\b|churidar)/.test(combined)) return 'ethnic';
  if (/(\bdress\b|dresses|gown|frock|jumpsuit|romper|midi|maxi)/.test(combined)) return 'dresses';
  if (/(shoe|sneaker|heel|sandal|\bflat\b|flats|boot|footwear|slipper|loafer|jutti|mojari|mule|wedge)/.test(combined)) return 'shoes';
  if (/(makeup|lipstick|\blip\b|kajal|foundation|eyeliner|mascara|blush|serum|gloss|concealer|compact|perfume|primer|skincare|sunscreen|moisturizer|toner)/.test(combined)) return 'makeup';
  if (/(\bbag\b|bags|tote|clutch|purse|backpack|handbag|sling|wallet|satchel)/.test(combined)) return 'bags';
  if (/(jewel|earring|necklace|jhumka|\bring\b|pendant|bracelet|bangle|choker|anklet|mangalsutra)/.test(combined)) return 'jewellery';
  if (/(\btop\b|tops|tshirt|t-shirt|\bshirt\b|blouse|crop|sweater|cardigan|hoodie|jacket|blazer|jeans|trouser|pant)/.test(combined)) return 'tops';
  return 'other';
}

// Extract readable product title from URL slug as fallback
function extractTitleFromUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    const segments = parsed.pathname
      .split('/')
      .map(s => decodeURIComponent(s).trim())
      .filter(Boolean);

    const ignoreSegments = new Set([
      'p', 'dp', 'gp', 'product', 'products', 'buy', 'item', 'dl', 's', 'w', 'ref', 'd',
      'dresses', 'shoes', 'makeup', 'bags', 'jewellery', 'ethnic', 'tops', 'women', 'men', 'catalogue'
    ]);

    const candidates = segments.filter(seg => {
      const lower = seg.toLowerCase();
      if (ignoreSegments.has(lower)) return false;
      if (/^(itm|pid|b0)[a-z0-9]{6,}$/i.test(seg)) return false;
      if (/^\d+(_[a-z0-9]+)?$/i.test(seg)) return false;
      if (seg.length < 4) return false;
      return /[a-z]/i.test(seg) && (seg.includes('-') || seg.includes('_'));
    });

    if (candidates.length === 0) return '';

    const bestSlug = candidates.sort((a, b) => b.length - a.length)[0];
    const words = bestSlug
      .replace(/[-_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(w => w.length > 0 && !/^(itm|p)[a-z0-9]{8,}$/i.test(w));

    return words
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
      .slice(0, 120);
  } catch (e) {
    return '';
  }
}

function isBotOrGenericTitle(title) {
  if (!title) return true;
  const lower = title.toLowerCase().trim();
  const blockedPatterns = [
    'access denied',
    'just a moment',
    'robot check',
    'are you a human',
    'captcha',
    '403 forbidden',
    '404 not found',
    'security check',
    'oops',
    'something went wrong',
    'please try again',
    'temporarily unavailable',
    'site maintenance',
    'bad gateway',
    'service unavailable',
    'online shopping site for',
    'online shopping india',
    'flipkart.com',
    'amazon.in',
    'myntra.com',
    'ajio.com',
    'meesho.com',
    'page not found',
    'attention required',
    'error'
  ];
  return lower.length < 3 || blockedPatterns.some(p => lower.includes(p));
}

function cleanProductTitle(rawTitle) {
  if (!rawTitle) return '';
  return rawTitle
    .split('|')[0]
    .replace(/^Buy\s+/i, '')
    .replace(/\s*-\s*Buy\s+.*$/i, '')
    .replace(/\s*:\s*Amazon\.(in|com).*$/i, '')
    .replace(/\s*Online at Best Price.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Parse price from string or number
function parsePrice(text) {
  if (text === null || text === undefined || text === '') return null;
  if (typeof text === 'number') {
    const num = Math.round(text);
    return isNaN(num) || num <= 0 ? null : num;
  }
  const clean = text.toString().replace(/[,]/g, '').trim();
  const match = clean.match(/(?:₹|rs\.?|inr|£|\$|€)?\s*(\d+(?:\.\d{1,2})?)/i);
  if (match && match[1]) {
    const num = Math.round(parseFloat(match[1]));
    return isNaN(num) || num <= 0 ? null : num;
  }
  return null;
}

function resolveImageUrl(rawSrc, baseUrl) {
  if (!rawSrc || typeof rawSrc !== 'string') return '';
  const trimmed = rawSrc.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch (e) {
    return trimmed;
  }
}

async function extractMetadata(rawInput) {
  const { url: initialUrl, shareCaption } = parseSharedInput(rawInput);
  if (!initialUrl) {
    throw new Error('Please provide a valid product URL.');
  }

  try {
    new URL(initialUrl);
  } catch (e) {
    throw new Error('Please enter a valid http/https product URL.');
  }

  let finalUrl = initialUrl;
  let platform = detectPlatform(finalUrl);
  let slugTitle = extractTitleFromUrl(finalUrl) || (shareCaption && shareCaption.length >= 4 ? shareCaption.slice(0, 120) : '');
  let category = detectCategory(finalUrl, slugTitle);

  const extracted = {
    title: slugTitle,
    price: null,
    originalPrice: null,
    imageUrl: '',
    platform,
    category,
    url: finalUrl
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(initialUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
        'Cache-Control': 'no-cache'
      }
    });

    clearTimeout(timeout);

    // Update finalUrl after redirects (crucial for short links like amzn.in, dl.flipkart.com, fkrt.it)
    if (response.url && /^https?:\/\//i.test(response.url)) {
      finalUrl = response.url;
      platform = detectPlatform(finalUrl);
      const resolvedSlug = extractTitleFromUrl(finalUrl);
      if (resolvedSlug && (!extracted.title || extracted.title === shareCaption)) {
        slugTitle = resolvedSlug;
        extracted.title = resolvedSlug;
      }
      extracted.platform = platform;
      extracted.url = finalUrl;
      extracted.category = detectCategory(finalUrl, extracted.title);
    }

    if (!response.ok) {
      return {
        success: true,
        needsManualInput: true,
        message: `${platform} blocked live price/image lookup, so we detected Platform, Category${extracted.title ? ' & Title' : ''} from your link. Please fill in the remaining details.`,
        extracted
      };
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    // 1. Title Extraction
    const titleCandidates = [
      $('meta[property="og:title"]').attr('content'),
      $('meta[name="twitter:title"]').attr('content'),
      $('[itemprop="name"]').first().attr('content') || $('[itemprop="name"]').first().text(),
      $('#productTitle').text(),
      $('h1').first().text(),
      $('title').text()
    ];

    for (const candidate of titleCandidates) {
      if (candidate && !isBotOrGenericTitle(candidate)) {
        const cleaned = cleanProductTitle(candidate);
        if (cleaned && !isBotOrGenericTitle(cleaned)) {
          extracted.title = cleaned.slice(0, 140);
          break;
        }
      }
    }

    // 2. Image Extraction
    const imageCandidates = [
      $('meta[property="og:image"]').attr('content'),
      $('meta[property="og:image:secure_url"]').attr('content'),
      $('meta[property="og:image:url"]').attr('content'),
      $('meta[name="twitter:image"]').attr('content'),
      $('meta[name="twitter:image:src"]').attr('content'),
      $('link[rel="image_src"]').attr('href'),
      $('#landingImage').attr('data-old-hires'),
      $('#landingImage').attr('src'),
      $('[itemprop="image"]').first().attr('content') || $('[itemprop="image"]').first().attr('src'),
      $('img.DByuf4').first().attr('src'),
      $('img._396cs4').first().attr('src'),
      $('.product_main img').first().attr('src'),
      $('main img').first().attr('src')
    ];

    for (const rawImg of imageCandidates) {
      const resolved = resolveImageUrl(rawImg, finalUrl);
      if (resolved && !/logo|icon|sprite|favicon|placeholder/i.test(resolved)) {
        extracted.imageUrl = resolved;
        break;
      }
    }

    // 3. Price Extraction via JSON-LD
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const json = JSON.parse($(el).html());
        const parseJsonLdProduct = (item) => {
          if (!item || typeof item !== 'object') return;
          const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
          if (types.includes('Product')) {
            if (item.name && !isBotOrGenericTitle(item.name)) {
              const cleaned = cleanProductTitle(item.name);
              if (cleaned && !isBotOrGenericTitle(cleaned)) extracted.title = cleaned.slice(0, 140);
            }
            if (!extracted.imageUrl && item.image) {
              const img = Array.isArray(item.image) ? item.image[0] : (item.image.url || item.image);
              const resolved = resolveImageUrl(img, finalUrl);
              if (resolved) extracted.imageUrl = resolved;
            }
            if (item.offers) {
              const offers = Array.isArray(item.offers) ? item.offers[0] : item.offers;
              if (offers) {
                if (!extracted.price) {
                  extracted.price = parsePrice(offers.price ?? offers.lowPrice ?? offers.priceSpecification?.price);
                }
                if (!extracted.originalPrice && offers.highPrice) {
                  extracted.originalPrice = parsePrice(offers.highPrice);
                }
              }
            }
          }
        };

        if (Array.isArray(json)) {
          json.forEach(parseJsonLdProduct);
        } else {
          parseJsonLdProduct(json);
          if (Array.isArray(json['@graph'])) {
            json['@graph'].forEach(parseJsonLdProduct);
          }
        }
      } catch (err) {
        // ignore json parse errors
      }
    });

    // 4. Embedded JSON fallbacks (Myntra __myx, Flipkart __INITIAL_STATE__)
    if (platform === 'Myntra') {
      const mrpMatch = html.match(/"mrp"\s*:\s*(\d+)/);
      const discMatch = html.match(/"discounted"\s*:\s*(\d+)/);
      if (!extracted.originalPrice && mrpMatch) extracted.originalPrice = parsePrice(mrpMatch[1]);
      if (!extracted.price && discMatch) extracted.price = parsePrice(discMatch[1]);
    } else if (platform === 'Flipkart') {
      const mrpMatch = html.match(/"mrp"\s*:\s*(\d+)/);
      const spMatch = html.match(/"finalPrice"\s*:\s*\{[^}]*"decimalValue"\s*:\s*"?([\d.]+)/) ||
                      html.match(/"sellingPrice"\s*:\s*\{[^}]*"amount"\s*:\s*(\d+)/);
      if (!extracted.originalPrice && mrpMatch) extracted.originalPrice = parsePrice(mrpMatch[1]);
      if (!extracted.price && spMatch) extracted.price = parsePrice(spMatch[1]);
    }

    // 5. OpenGraph / Microdata / DOM Price Fallbacks
    if (!extracted.price) {
      const priceSelectors = [
        $('meta[property="og:price:amount"]').attr('content'),
        $('meta[property="product:price:amount"]').attr('content'),
        $('meta[name="twitter:data1"]').attr('content'),
        $('[itemprop="price"]').first().attr('content') || $('[itemprop="price"]').first().text(),
        $('.priceToPay .a-offscreen').first().text(),
        $('.apexPriceToPay .a-offscreen').first().text(),
        $('#priceblock_dealprice').text(),
        $('#priceblock_ourprice').text(),
        $('div.Nx9bqj').first().text(),
        $('.price_color').first().text(),
        $('span.a-price-whole').first().text()
      ];
      for (const rawP of priceSelectors) {
        const parsed = parsePrice(rawP);
        if (parsed) {
          extracted.price = parsed;
          break;
        }
      }
    }

    if (!extracted.originalPrice) {
      const mrpSelectors = [
        $('.basisPrice .a-offscreen').first().text(),
        $('.a-text-price .a-offscreen').first().text(),
        $('div.yRaY8j').first().text()
      ];
      for (const rawMrp of mrpSelectors) {
        const parsed = parsePrice(rawMrp);
        if (parsed && (!extracted.price || parsed >= extracted.price)) {
          extracted.originalPrice = parsed;
          break;
        }
      }
    }

    // Ensure originalPrice >= price if both present
    if (extracted.originalPrice && extracted.price && extracted.originalPrice < extracted.price) {
      extracted.originalPrice = null;
    }

    // Refine category with final title
    if (extracted.title) {
      extracted.category = detectCategory(finalUrl, extracted.title);
    }

    const hasEssentialData = Boolean(extracted.title && extracted.imageUrl && extracted.price);
    const wasBlockedPage = !extracted.price && !extracted.imageUrl && /oops|something went wrong|access denied|captcha/i.test(html);

    return {
      success: true,
      needsManualInput: !hasEssentialData,
      message: hasEssentialData
        ? `Successfully fetched product details from ${platform}! ✨`
        : wasBlockedPage
          ? `${platform} blocked live price/image lookup from the cloud server, so we kept Platform, Category & Title from your link. Please enter Price & Image below.`
          : `${platform} limited live scraping, so we pre-filled what we detected. Please complete any missing fields.`,
      extracted
    };
  } catch (err) {
    return {
      success: true,
      needsManualInput: true,
      message: `${platform} blocked live price/image lookup, so we detected Platform, Category${extracted.title ? ' & Title' : ''} from your link. Please enter Price & Image URL below.`,
      extracted
    };
  }
}

module.exports = {
  parseSharedInput,
  detectPlatform,
  detectCategory,
  extractTitleFromUrl,
  extractMetadata
};
