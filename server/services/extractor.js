const cheerio = require('cheerio');

// Detect platform from URL hostname
function detectPlatform(urlString) {
  try {
    const parsed = new URL(urlString);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('myntra.com')) return 'Myntra';
    if (host.includes('flipkart.com') || host.includes('fkrt.it')) return 'Flipkart';
    if (host.includes('amazon.') || host.includes('amzn.')) return 'Amazon';
    if (host.includes('ajio.com')) return 'AJIO';
    if (host.includes('meesho.com')) return 'Meesho';
    if (host.includes('nykaa.')) return 'Nykaa';
    if (host.includes('zara.com')) return 'Zara';
    if (host.includes('hm.com')) return 'H&M';
    if (host.includes('urbanic.com')) return 'Urbanic';

    // Extract base domain as clean name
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
  const combined = (urlString + ' ' + text).toLowerCase();
  if (/(saree|salwar|kurta|kurti|lehenga|ethnic|anarkali|dupatta|palazzo|sharara|suit\b|churidar|ethnic)/.test(combined)) return 'ethnic';
  if (/(dress|gown|frock|jumpsuit|romper|midi|maxi)/.test(combined)) return 'dresses';
  if (/(shoe|sneaker|heel|sandal|flat|boot|footwear|slipper|loafer|jutti|mojari|mule|wedge)/.test(combined)) return 'shoes';
  if (/(makeup|lipstick|kajal|foundation|eyeliner|mascara|blush|serum|gloss|concealer|compact|perfume)/.test(combined)) return 'makeup';
  if (/(bag|tote|clutch|purse|backpack|handbag|sling|wallet|satchel)/.test(combined)) return 'bags';
  if (/(jewel|earring|necklace|jhumka|ring|pendant|bracelet|bangle|choker|anklet|mangalsutra)/.test(combined)) return 'jewellery';
  if (/(top|tshirt|t-shirt|shirt|blouse|crop|sweater|cardigan|hoodie|jacket|blazer)/.test(combined)) return 'tops';
  return 'dresses';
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
      'p', 'dp', 'gp', 'product', 'products', 'buy', 'item', 'dl', 's', 'w', 'ref',
      'dresses', 'shoes', 'makeup', 'bags', 'jewellery', 'ethnic', 'tops', 'women', 'men'
    ]);

    // Filter meaningful slug segments (contain letters & hyphens/words, not pure IDs)
    const candidates = segments.filter(seg => {
      const lower = seg.toLowerCase();
      if (ignoreSegments.has(lower)) return false;
      if (/^(itm|pid|b0)[a-z0-9]{6,}$/i.test(seg)) return false;
      if (/^\d+(_[a-z0-9]+)?$/i.test(seg)) return false;
      if (seg.length < 4) return false;
      return /[a-z]/i.test(seg) && (seg.includes('-') || seg.includes('_'));
    });

    if (candidates.length === 0) return '';

    // Pick the longest descriptive slug
    const bestSlug = candidates.sort((a, b) => b.length - a.length)[0];
    const words = bestSlug
      .replace(/[-_]+/g, ' ')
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
    'online shopping site for',
    'online shopping india',
    'flipkart.com',
    'amazon.in',
    'myntra.com',
    'ajio.com',
    'meesho.com',
    'page not found',
    'error'
  ];
  return lower.length < 3 || blockedPatterns.some(p => lower.includes(p));
}

// Parse price from string
function parsePrice(text) {
  if (!text) return null;
  const clean = text.toString().replace(/[,\s]/g, '');
  const match = clean.match(/(?:₹|rs\.?|inr)?(\d+(?:\.\d{1,2})?)/i);
  if (match && match[1]) {
    const num = Math.round(parseFloat(match[1]));
    return isNaN(num) || num <= 0 ? null : num;
  }
  return null;
}

async function extractMetadata(rawUrl) {
  let url = rawUrl ? rawUrl.trim() : '';
  if (!url) {
    throw new Error('Please provide a valid product URL.');
  }

  // Ensure http / https
  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }

  const platform = detectPlatform(url);
  const slugTitle = extractTitleFromUrl(url);
  const category = detectCategory(url, slugTitle);

  let extracted = {
    title: slugTitle,
    price: null,
    originalPrice: null,
    imageUrl: '',
    platform,
    category,
    url
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000); // Fast 4s timeout to stay well under Vercel 10s limit

    const response = await fetch(url, {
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

    if (!response.ok) {
      return {
        success: true,
        needsManualInput: true,
        message: `${platform} blocked live price/image lookup, so we detected Platform, Category${slugTitle ? ' & Title' : ''} from your link. Please fill in the remaining details.`,
        extracted
      };
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    // 1. Title Extraction
    const rawOgTitle =
      $('meta[property="og:title"]').attr('content') ||
      $('meta[name="twitter:title"]').attr('content') ||
      $('h1').first().text() ||
      $('title').text();

    if (rawOgTitle && !isBotOrGenericTitle(rawOgTitle)) {
      const cleanedTitle = rawOgTitle
        .split('|')[0]
        .replace(/\s*-\s*Buy\s+.*$/i, '')
        .replace(/\s*:\s*Amazon\.in.*$/i, '')
        .trim();
      if (cleanedTitle && !isBotOrGenericTitle(cleanedTitle)) {
        extracted.title = cleanedTitle;
      }
    }

    // 2. Image Extraction
    const ogImage =
      $('meta[property="og:image"]').attr('content') ||
      $('meta[property="og:image:secure_url"]').attr('content') ||
      $('meta[name="twitter:image"]').attr('content') ||
      $('link[rel="image_src"]').attr('href') ||
      $('#landingImage').attr('data-old-hires') ||
      $('#landingImage').attr('src') ||
      $('img.DByuf4').first().attr('src') ||
      $('img._396cs4').first().attr('src');

    if (ogImage && !ogImage.startsWith('data:')) {
      extracted.imageUrl = ogImage.startsWith('//') ? 'https:' + ogImage : ogImage;
    }

    // 3. Price Extraction via JSON-LD
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const json = JSON.parse($(el).html());
        const parseJsonLdProduct = (item) => {
          if (!item) return;
          if (item['@type'] === 'Product' || (Array.isArray(item['@type']) && item['@type'].includes('Product'))) {
            if (item.name && !isBotOrGenericTitle(item.name)) {
              extracted.title = item.name.trim();
            }
            if (!extracted.imageUrl && item.image) {
              const img = Array.isArray(item.image) ? item.image[0] : (item.image.url || item.image);
              if (typeof img === 'string') {
                extracted.imageUrl = img.startsWith('//') ? 'https:' + img : img;
              }
            }
            if (item.offers) {
              const offers = Array.isArray(item.offers) ? item.offers[0] : item.offers;
              if (offers) {
                if (offers.price) extracted.price = parsePrice(offers.price);
                else if (offers.lowPrice) extracted.price = parsePrice(offers.lowPrice);
                if (offers.highPrice) extracted.originalPrice = parsePrice(offers.highPrice);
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

    // 4. OpenGraph / Platform Price Fallbacks
    if (!extracted.price) {
      const metaPrice =
        $('meta[property="og:price:amount"]').attr('content') ||
        $('meta[property="product:price:amount"]').attr('content') ||
        $('meta[name="twitter:data1"]').attr('content') ||
        $('div.Nx9bqj').first().text() ||
        $('span.a-price-whole').first().text();
      if (metaPrice) {
        extracted.price = parsePrice(metaPrice);
      }
    }

    if (!extracted.originalPrice) {
      const mrpText = $('div.yRaY8j').first().text() || $('span.a-text-price span.a-offscreen').first().text();
      if (mrpText) {
        extracted.originalPrice = parsePrice(mrpText);
      }
    }

    // Refine category with extracted title
    if (extracted.title) {
      extracted.category = detectCategory(url, extracted.title);
    }

    const hasEssentialData = Boolean(extracted.title && extracted.imageUrl && extracted.price);

    return {
      success: true,
      needsManualInput: !hasEssentialData,
      message: hasEssentialData
        ? `Successfully fetched product details from ${platform}! ✨`
        : `${platform} limited live scraping, so we pre-filled what we detected. Please complete any missing fields.`,
      extracted
    };
  } catch (err) {
    return {
      success: true,
      needsManualInput: true,
      message: `${platform} blocked live price/image lookup, so we detected Platform, Category${slugTitle ? ' & Title' : ''} from your link. Please enter Price & Image URL below.`,
      extracted
    };
  }
}

module.exports = {
  detectPlatform,
  detectCategory,
  extractTitleFromUrl,
  extractMetadata
};
