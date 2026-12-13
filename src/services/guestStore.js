const GUEST_COLS_KEY = 'glowwear_guest_collections';
const GUEST_PRODS_KEY = 'glowwear_guest_products';
const GUEST_MODE_KEY = 'glowwear_guest_mode';

function normalizeUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl.trim());
    const searchParams = new URLSearchParams(parsed.search);
    const trackingKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'ref_', 'tag', 'gclid', 'fbclid'];
    for (const key of trackingKeys) {
      searchParams.delete(key);
    }
    parsed.search = searchParams.toString();
    return parsed.toString().replace(/\/$/, '');
  } catch (e) {
    return rawUrl.trim().replace(/\/$/, '');
  }
}

function generateId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function ensureSeeded() {
  const existingCols = localStorage.getItem(GUEST_COLS_KEY);
  if (!existingCols) {
    const defaultCol = {
      id: 'col_guest_default',
      userId: 'guest',
      title: 'My Saved Finds',
      description: 'Personal browser collection — no account required',
      emoji: '🛍️',
      isPublic: false,
      shareId: '',
      createdAt: new Date().toISOString()
    };
    localStorage.setItem(GUEST_COLS_KEY, JSON.stringify([defaultCol]));
  }
  if (!localStorage.getItem(GUEST_PRODS_KEY)) {
    localStorage.setItem(GUEST_PRODS_KEY, JSON.stringify([]));
  }
}

function readCollections() {
  ensureSeeded();
  try {
    return JSON.parse(localStorage.getItem(GUEST_COLS_KEY)) || [];
  } catch {
    return [];
  }
}

function writeCollections(cols) {
  localStorage.setItem(GUEST_COLS_KEY, JSON.stringify(cols));
}

function readProducts() {
  ensureSeeded();
  try {
    return JSON.parse(localStorage.getItem(GUEST_PRODS_KEY)) || [];
  } catch {
    return [];
  }
}

function writeProducts(prods) {
  localStorage.setItem(GUEST_PRODS_KEY, JSON.stringify(prods));
}

export function isGuestActive() {
  return !localStorage.getItem('glowwear_token') && localStorage.getItem(GUEST_MODE_KEY) === 'true';
}

export function activateGuestMode() {
  ensureSeeded();
  localStorage.setItem(GUEST_MODE_KEY, 'true');
}

export function deactivateGuestMode() {
  localStorage.removeItem(GUEST_MODE_KEY);
}

export const guestStore = {
  // Collections
  async getCollections() {
    const cols = readCollections();
    const prods = readProducts();
    const enriched = cols.map(col => {
      const colProducts = prods.filter(p => p.collectionId === col.id);
      return {
        ...col,
        itemCount: colProducts.length,
        estimatedValue: colProducts.reduce((sum, p) => sum + (Number(p.price) || 0), 0),
        previewImages: colProducts.slice(0, 4).map(p => p.imageUrl).filter(Boolean)
      };
    });
    return { success: true, collections: enriched };
  },

  async getCollection(id) {
    const cols = readCollections();
    const col = cols.find(c => c.id === id);
    if (!col) {
      const err = new Error('Collection not found.');
      err.status = 404;
      throw err;
    }
    const prods = readProducts().filter(p => p.collectionId === id);
    return { success: true, collection: col, products: prods };
  },

  async createCollection({ title, description = '', emoji = '🛍️' }) {
    if (!title || !title.trim()) {
      throw new Error('Collection title is required.');
    }
    const cols = readCollections();
    const newCol = {
      id: generateId('col_g'),
      userId: 'guest',
      title: title.trim(),
      description: description.trim(),
      emoji: emoji || '🛍️',
      isPublic: false,
      shareId: '',
      createdAt: new Date().toISOString()
    };
    cols.push(newCol);
    writeCollections(cols);
    return { success: true, message: 'Collection created!', collection: newCol };
  },

  async updateCollection(id, updates) {
    const cols = readCollections();
    const index = cols.findIndex(c => c.id === id);
    if (index === -1) throw new Error('Collection not found.');

    if (updates.title !== undefined) cols[index].title = updates.title;
    if (updates.description !== undefined) cols[index].description = updates.description;
    if (updates.emoji !== undefined) cols[index].emoji = updates.emoji;
    // Local guest collections cannot be shared across devices
    cols[index].isPublic = false;

    writeCollections(cols);
    return { success: true, message: 'Collection updated.', collection: cols[index] };
  },

  async deleteCollection(id) {
    const cols = readCollections();
    const filtered = cols.filter(c => c.id !== id);
    writeCollections(filtered);

    const prods = readProducts().map(p => (p.collectionId === id ? { ...p, collectionId: '' } : p));
    writeProducts(prods);
    return { success: true, message: 'Collection deleted successfully.' };
  },

  // Products
  async getProducts(filters = {}) {
    let items = readProducts();
    const cols = readCollections();

    if (filters.collectionId) {
      items = items.filter(p => p.collectionId === filters.collectionId);
    }
    if (filters.platform) {
      items = items.filter(p => (p.platform || '').toLowerCase() === filters.platform.toLowerCase());
    }
    if (filters.category) {
      items = items.filter(p => (p.category || '').toLowerCase() === filters.category.toLowerCase());
    }
    if (filters.status) {
      items = items.filter(p => p.status === filters.status);
    }
    if (filters.isWishlisted === true || filters.isWishlisted === 'true') {
      items = items.filter(p => p.isWishlisted === true);
    }
    if (filters.tag) {
      const targetTag = filters.tag.toLowerCase().replace(/^#/, '');
      items = items.filter(p =>
        Array.isArray(p.tags) &&
        p.tags.some(t => t.toLowerCase().replace(/^#/, '') === targetTag)
      );
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      items = items.filter(p =>
        (p.title && p.title.toLowerCase().includes(q)) ||
        (p.platform && p.platform.toLowerCase().includes(q)) ||
        (p.notes && p.notes.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (Array.isArray(p.tags) && p.tags.some(t => t.toLowerCase().includes(q)))
      );
    }

    const sortBy = filters.sort || 'newest';
    if (sortBy === 'newest') {
      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sortBy === 'oldest') {
      items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else if (sortBy === 'price_low') {
      items.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (sortBy === 'price_high') {
      items.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    } else if (sortBy === 'discount') {
      const getDisc = p => {
        const orig = Number(p.originalPrice) || Number(p.price) || 0;
        const curr = Number(p.price) || 0;
        return orig > curr ? (orig - curr) / orig : 0;
      };
      items.sort((a, b) => getDisc(b) - getDisc(a));
    }

    const enriched = items.map(p => {
      const col = cols.find(c => c.id === p.collectionId);
      return {
        ...p,
        collectionName: col ? col.title : null,
        collectionEmoji: col ? col.emoji : null
      };
    });

    return { success: true, count: enriched.length, products: enriched };
  },

  async checkDuplicate(url) {
    if (!url) return { isDuplicate: false };
    const norm = normalizeUrl(url);
    const existing = readProducts().find(p => normalizeUrl(p.url) === norm);
    if (existing) {
      return {
        isDuplicate: true,
        product: existing,
        message: 'You already saved this product ❤️'
      };
    }
    return { isDuplicate: false };
  },

  async createProduct(productData) {
    const prods = readProducts();
    if (productData.url) {
      const norm = normalizeUrl(productData.url);
      const duplicate = prods.find(p => normalizeUrl(p.url) === norm);
      if (duplicate) {
        return {
          success: true,
          isDuplicate: true,
          existingProduct: duplicate,
          message: 'You already saved this product ❤️'
        };
      }
    }

    const priceNum = Number(productData.price) || 0;
    const origPriceNum = Number(productData.originalPrice) || priceNum;
    const rawTags = Array.isArray(productData.tags) ? productData.tags : [];
    const cleanTags = rawTags
      .map(t => t.toString().trim())
      .filter(Boolean)
      .map(t => (t.startsWith('#') ? t : '#' + t));

    const newProduct = {
      id: generateId('prd_g'),
      userId: 'guest',
      title: (productData.title || 'Saved Product').trim(),
      type: (productData.type || '').trim(),
      category: productData.category || 'other',
      price: priceNum,
      originalPrice: origPriceNum,
      platform: productData.platform || 'Other',
      url: (productData.url || '').trim(),
      imageUrl: (productData.imageUrl || '').trim(),
      stars: Number(productData.stars) || 0,
      reviews: Number(productData.reviews) || 0,
      collectionId: productData.collectionId || '',
      isWishlisted: productData.isWishlisted !== undefined ? Boolean(productData.isWishlisted) : true,
      status: productData.status || 'saved',
      tags: cleanTags,
      notes: (productData.notes || '').trim(),
      priceHistory: [{ price: priceNum, date: new Date().toISOString() }],
      createdAt: new Date().toISOString()
    };

    prods.unshift(newProduct);
    writeProducts(prods);

    return {
      success: true,
      isDuplicate: false,
      message: 'Product saved to your collection! ✨',
      product: newProduct
    };
  },

  async updateProduct(id, updates) {
    const prods = readProducts();
    const index = prods.findIndex(p => p.id === id);
    if (index === -1) throw new Error('Product not found.');

    const current = prods[index];
    if (updates.price !== undefined) {
      const newPrice = Number(updates.price);
      if (!isNaN(newPrice) && newPrice !== current.price) {
        current.priceHistory = current.priceHistory || [{ price: current.price, date: current.createdAt }];
        current.priceHistory.push({ price: newPrice, date: new Date().toISOString() });
        current.price = newPrice;
      }
    }

    const allowed = ['title', 'type', 'category', 'originalPrice', 'platform', 'url', 'imageUrl', 'collectionId', 'isWishlisted', 'status', 'notes'];
    for (const field of allowed) {
      if (updates[field] !== undefined) {
        current[field] = updates[field];
      }
    }

    if (updates.tags !== undefined && Array.isArray(updates.tags)) {
      current.tags = updates.tags
        .map(t => t.toString().trim())
        .filter(Boolean)
        .map(t => (t.startsWith('#') ? t : '#' + t));
    }

    prods[index] = current;
    writeProducts(prods);
    return { success: true, message: 'Product updated.', product: current };
  },

  async deleteProduct(id) {
    const prods = readProducts().filter(p => p.id !== id);
    writeProducts(prods);
    return { success: true, message: 'Product removed successfully.' };
  },

  async getMetrics() {
    const prods = readProducts();
    const cols = readCollections();
    const wishlisted = prods.filter(p => p.isWishlisted);
    const totalWishlistValue = wishlisted.reduce((sum, p) => sum + (Number(p.price) || 0), 0);

    const priceDropItems = prods.filter(p => {
      if (!Array.isArray(p.priceHistory) || p.priceHistory.length < 2) return false;
      return p.price < p.priceHistory[0].price;
    });

    const tagsSet = new Set();
    prods.forEach(p => {
      if (Array.isArray(p.tags)) p.tags.forEach(t => tagsSet.add(t));
    });

    return {
      success: true,
      metrics: {
        totalProducts: prods.length,
        totalCollections: cols.length,
        totalWishlist: wishlisted.length,
        totalWishlistValue,
        priceDropCount: priceDropItems.length,
        priceDropItems: priceDropItems.slice(0, 5),
        statusCounts: {
          saved: prods.filter(p => p.status === 'saved').length,
          toBuy: prods.filter(p => p.status === 'to-buy').length,
          purchased: prods.filter(p => p.status === 'purchased').length
        },
        userTags: Array.from(tagsSet)
      }
    };
  }
};
