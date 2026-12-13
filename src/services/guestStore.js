const GUEST_COLS_KEY = 'glowwear_guest_collections';
const GUEST_PRODS_KEY = 'glowwear_guest_products';
const GUEST_MODE_KEY = 'glowwear_guest_mode';
const IDB_NAME = 'glowwear_guest_db';
const IDB_VERSION = 1;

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

function getProductCollectionIds(product) {
  const set = new Set();
  if (Array.isArray(product.collectionIds)) {
    product.collectionIds.filter(Boolean).forEach(id => set.add(id));
  }
  if (product.collectionId) {
    set.add(product.collectionId);
  }
  return Array.from(set);
}

function normalizeCollectionIdsInput(collectionIds, collectionId) {
  const set = new Set();
  if (Array.isArray(collectionIds)) {
    collectionIds.filter(Boolean).forEach(id => set.add(id));
  }
  if (collectionId) {
    set.add(collectionId);
  }
  return Array.from(set);
}

// ──────────────────────────────────────────────
// IndexedDB Storage Engine (High-Capacity Photo & Multi-Collection Support)
// ──────────────────────────────────────────────
let idbPromise = null;

function openGuestDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('collections')) {
          db.createObjectStore('collections', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('products')) {
          db.createObjectStore('products', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return idbPromise;
}

async function idbGetAll(storeName) {
  const db = await openGuestDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve(null);
  });
}

async function idbReplaceAll(storeName, items) {
  const db = await openGuestDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    items.forEach(item => store.put(item));
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

let seededChecked = false;

async function ensureSeeded() {
  if (seededChecked) return;
  seededChecked = true;

  const dbCols = await idbGetAll('collections');
  const dbProds = await idbGetAll('products');

  if (dbCols !== null && dbProds !== null) {
    // Migrate legacy localStorage data into IndexedDB if IndexedDB is empty
    if (dbCols.length === 0 && dbProds.length === 0) {
      let legacyCols = [];
      let legacyProds = [];
      try {
        legacyCols = JSON.parse(localStorage.getItem(GUEST_COLS_KEY) || '[]');
        legacyProds = JSON.parse(localStorage.getItem(GUEST_PRODS_KEY) || '[]');
      } catch {
        legacyCols = [];
        legacyProds = [];
      }

      if (legacyCols.length === 0) {
        legacyCols = [{
          id: 'col_guest_default',
          userId: 'guest',
          title: 'My Saved Finds',
          description: 'Personal browser collection — no account required',
          emoji: '🛍️',
          isPublic: false,
          shareId: '',
          createdAt: new Date().toISOString()
        }];
      }

      await idbReplaceAll('collections', legacyCols);
      if (legacyProds.length > 0) {
        await idbReplaceAll('products', legacyProds);
      }
      localStorage.removeItem(GUEST_COLS_KEY);
      localStorage.removeItem(GUEST_PRODS_KEY);
    }
    return;
  }

  // Fallback for environments without IndexedDB
  if (!localStorage.getItem(GUEST_COLS_KEY)) {
    localStorage.setItem(GUEST_COLS_KEY, JSON.stringify([{
      id: 'col_guest_default',
      userId: 'guest',
      title: 'My Saved Finds',
      description: 'Personal browser collection — no account required',
      emoji: '🛍️',
      isPublic: false,
      shareId: '',
      createdAt: new Date().toISOString()
    }]));
  }
  if (!localStorage.getItem(GUEST_PRODS_KEY)) {
    localStorage.setItem(GUEST_PRODS_KEY, JSON.stringify([]));
  }
}

async function readCollections() {
  await ensureSeeded();
  const idbItems = await idbGetAll('collections');
  if (idbItems !== null) {
    return idbItems.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }
  try {
    return JSON.parse(localStorage.getItem(GUEST_COLS_KEY)) || [];
  } catch {
    return [];
  }
}

async function writeCollections(cols) {
  const ok = await idbReplaceAll('collections', cols);
  if (!ok) {
    localStorage.setItem(GUEST_COLS_KEY, JSON.stringify(cols));
  }
}

async function readProducts() {
  await ensureSeeded();
  const idbItems = await idbGetAll('products');
  if (idbItems !== null) {
    return idbItems;
  }
  try {
    return JSON.parse(localStorage.getItem(GUEST_PRODS_KEY)) || [];
  } catch {
    return [];
  }
}

async function writeProducts(prods) {
  const ok = await idbReplaceAll('products', prods);
  if (!ok) {
    localStorage.setItem(GUEST_PRODS_KEY, JSON.stringify(prods));
  }
}

export function isGuestActive() {
  return !localStorage.getItem('glowwear_token') && localStorage.getItem(GUEST_MODE_KEY) === 'true';
}

export function activateGuestMode() {
  localStorage.setItem(GUEST_MODE_KEY, 'true');
  ensureSeeded().catch(() => {});
}

export function deactivateGuestMode() {
  localStorage.removeItem(GUEST_MODE_KEY);
}

export const guestStore = {
  // Collections
  async getCollections() {
    const [cols, prods] = await Promise.all([readCollections(), readProducts()]);
    const enriched = cols.map(col => {
      const colProducts = prods.filter(p => getProductCollectionIds(p).includes(col.id));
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
    const [cols, prods] = await Promise.all([readCollections(), readProducts()]);
    const col = cols.find(c => c.id === id);
    if (!col) {
      const err = new Error('Collection not found.');
      err.status = 404;
      throw err;
    }
    const colProducts = prods.filter(p => getProductCollectionIds(p).includes(id));
    return { success: true, collection: col, products: colProducts };
  },

  async createCollection({ title, description = '', emoji = '🛍️' }) {
    if (!title || !title.trim()) {
      throw new Error('Collection title is required.');
    }
    const cols = await readCollections();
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
    await writeCollections(cols);
    return { success: true, message: 'Collection created!', collection: newCol };
  },

  async updateCollection(id, updates) {
    const cols = await readCollections();
    const index = cols.findIndex(c => c.id === id);
    if (index === -1) throw new Error('Collection not found.');

    if (updates.title !== undefined) cols[index].title = updates.title;
    if (updates.description !== undefined) cols[index].description = updates.description;
    if (updates.emoji !== undefined) cols[index].emoji = updates.emoji;
    cols[index].isPublic = false;

    await writeCollections(cols);
    return { success: true, message: 'Collection updated.', collection: cols[index] };
  },

  async deleteCollection(id) {
    const [cols, prods] = await Promise.all([readCollections(), readProducts()]);
    const filteredCols = cols.filter(c => c.id !== id);
    const updatedProds = prods.map(p => {
      const ids = getProductCollectionIds(p).filter(cid => cid !== id);
      return { ...p, collectionIds: ids, collectionId: ids[0] || '' };
    });
    await Promise.all([writeCollections(filteredCols), writeProducts(updatedProds)]);
    return { success: true, message: 'Collection deleted successfully.' };
  },

  // Products
  async getProducts(filters = {}) {
    const [allProds, cols] = await Promise.all([readProducts(), readCollections()]);
    let items = [...allProds];

    if (filters.collectionId) {
      items = items.filter(p => getProductCollectionIds(p).includes(filters.collectionId));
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
      const ids = getProductCollectionIds(p);
      const col = cols.find(c => ids.includes(c.id));
      return {
        ...p,
        collectionIds: ids,
        collectionId: ids[0] || '',
        collectionName: col ? col.title : null,
        collectionEmoji: col ? col.emoji : null
      };
    });

    return { success: true, count: enriched.length, products: enriched };
  },

  async checkDuplicate(url) {
    if (!url) return { isDuplicate: false };
    const norm = normalizeUrl(url);
    const prods = await readProducts();
    const existing = prods.find(p => normalizeUrl(p.url) === norm);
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
    const prods = await readProducts();
    const targetCollectionIds = normalizeCollectionIdsInput(productData.collectionIds, productData.collectionId);

    if (productData.url) {
      const norm = normalizeUrl(productData.url);
      const existingIdx = prods.findIndex(p => normalizeUrl(p.url) === norm);
      if (existingIdx !== -1) {
        const existing = prods[existingIdx];
        const existingIds = getProductCollectionIds(existing);
        const newIds = targetCollectionIds.filter(id => !existingIds.includes(id));
        if (newIds.length > 0) {
          const merged = [...existingIds, ...newIds];
          prods[existingIdx] = { ...existing, collectionIds: merged, collectionId: merged[0] || '' };
          await writeProducts(prods);
          return {
            success: true,
            isDuplicate: false,
            addedToCollection: true,
            message: 'Already saved — added to your selected collection too! ✨',
            product: prods[existingIdx]
          };
        }
        return {
          success: true,
          isDuplicate: true,
          existingProduct: existing,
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
      title: (productData.title || 'Saved Outfit').trim(),
      type: (productData.type || '').trim(),
      category: productData.category || 'other',
      price: priceNum,
      originalPrice: origPriceNum,
      platform: productData.platform || 'Other',
      url: (productData.url || '').trim(),
      imageUrl: (productData.imageUrl || '').trim(),
      stars: Number(productData.stars) || 0,
      reviews: Number(productData.reviews) || 0,
      collectionId: targetCollectionIds[0] || '',
      collectionIds: targetCollectionIds,
      isWishlisted: productData.isWishlisted !== undefined ? Boolean(productData.isWishlisted) : true,
      status: productData.status || 'saved',
      tags: cleanTags,
      notes: (productData.notes || '').trim(),
      priceHistory: [{ price: priceNum, date: new Date().toISOString() }],
      createdAt: new Date().toISOString()
    };

    prods.unshift(newProduct);
    await writeProducts(prods);

    return {
      success: true,
      isDuplicate: false,
      message: 'Saved to your collection! ✨',
      product: newProduct
    };
  },

  async updateProduct(id, updates) {
    const prods = await readProducts();
    const index = prods.findIndex(p => p.id === id);
    if (index === -1) throw new Error('Product not found.');

    const current = { ...prods[index] };
    if (updates.price !== undefined) {
      const newPrice = Number(updates.price);
      if (!isNaN(newPrice) && newPrice !== current.price) {
        current.priceHistory = current.priceHistory || [{ price: current.price, date: current.createdAt }];
        current.priceHistory.push({ price: newPrice, date: new Date().toISOString() });
        current.price = newPrice;
      }
    }

    const allowed = ['title', 'type', 'category', 'originalPrice', 'platform', 'url', 'imageUrl', 'isWishlisted', 'status', 'notes'];
    for (const field of allowed) {
      if (updates[field] !== undefined) {
        current[field] = updates[field];
      }
    }

    if (updates.collectionIds !== undefined || updates.collectionId !== undefined) {
      const nextIds = normalizeCollectionIdsInput(updates.collectionIds, updates.collectionId);
      current.collectionIds = nextIds;
      current.collectionId = nextIds[0] || '';
    }

    if (updates.tags !== undefined && Array.isArray(updates.tags)) {
      current.tags = updates.tags
        .map(t => t.toString().trim())
        .filter(Boolean)
        .map(t => (t.startsWith('#') ? t : '#' + t));
    }

    prods[index] = current;
    await writeProducts(prods);
    return { success: true, message: 'Product updated.', product: current };
  },

  async deleteProduct(id) {
    const prods = (await readProducts()).filter(p => p.id !== id);
    await writeProducts(prods);
    return { success: true, message: 'Product removed successfully.' };
  },

  async getMetrics() {
    const [prods, cols] = await Promise.all([readProducts(), readCollections()]);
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
