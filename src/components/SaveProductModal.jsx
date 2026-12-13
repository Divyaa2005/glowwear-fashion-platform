import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { compressImageFile } from '../utils/imageUtils';

const PLATFORMS = ['Myntra', 'Flipkart', 'Amazon', 'AJIO', 'Meesho', 'Nykaa', 'Zara', 'H&M', 'Own Wardrobe', 'Other'];
const CATEGORIES = [
  { id: 'dresses', label: 'Dresses' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'makeup', label: 'Makeup' },
  { id: 'bags', label: 'Bags' },
  { id: 'jewellery', label: 'Jewellery' },
  { id: 'ethnic', label: 'Ethnic Wear' },
  { id: 'tops', label: 'Tops & Shirts' },
  { id: 'other', label: 'Other' }
];

function extractCleanUrlAndCaption(rawInput) {
  const input = (rawInput || '').trim();
  if (!input) return { cleanUrl: '', shareCaption: '' };
  const urlMatch = input.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (urlMatch) {
    const cleanUrl = urlMatch[0].replace(/[),.;!?]+$/, '');
    const shareCaption = input
      .replace(urlMatch[0], ' ')
      .replace(/take a look at this|check out this|on flipkart|on amazon|on myntra|on meesho|on ajio|limited-time deal:?/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { cleanUrl, shareCaption };
  }
  return {
    cleanUrl: /^https?:\/\//i.test(input) ? input : `https://${input}`,
    shareCaption: ''
  };
}

function parseUrlHints(rawUrl) {
  const { cleanUrl, shareCaption } = extractCleanUrlAndCaption(rawUrl);
  if (!cleanUrl) return null;

  try {
    const parsed = new URL(cleanUrl);
    const host = parsed.hostname.toLowerCase();

    let platform = 'Other';
    if (host.includes('myntra.com') || host.includes('mynt.it')) platform = 'Myntra';
    else if (host.includes('flipkart.com') || host.includes('fkrt.it')) platform = 'Flipkart';
    else if (host.includes('amazon.') || host.includes('amzn.')) platform = 'Amazon';
    else if (host.includes('ajio.com')) platform = 'AJIO';
    else if (host.includes('meesho.com')) platform = 'Meesho';
    else if (host.includes('nykaa.') || host.includes('nykaafashion.')) platform = 'Nykaa';
    else if (host.includes('zara.com')) platform = 'Zara';
    else if (host.includes('hm.com')) platform = 'H&M';

    const ignoreSegments = new Set([
      'p', 'dp', 'gp', 'product', 'products', 'buy', 'item', 'dl', 's', 'w', 'ref', 'd',
      'dresses', 'shoes', 'makeup', 'bags', 'jewellery', 'ethnic', 'tops', 'women', 'men', 'catalogue'
    ]);
    const segments = parsed.pathname
      .split('/')
      .map(s => decodeURIComponent(s).trim())
      .filter(s => s && !ignoreSegments.has(s.toLowerCase()) && !/^(itm|pid|b0)[a-z0-9]{6,}$/i.test(s) && !/^\d+(_[a-z0-9]+)?$/i.test(s) && /[a-z]/i.test(s) && (s.includes('-') || s.includes('_')));

    let title = '';
    if (segments.length > 0) {
      const bestSlug = segments.sort((a, b) => b.length - a.length)[0];
      title = bestSlug
        .replace(/[-_+]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .filter(w => w.length > 0 && !/^(itm|p)[a-z0-9]{8,}$/i.test(w))
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
        .slice(0, 120);
    } else if (shareCaption && shareCaption.length >= 4) {
      title = shareCaption.slice(0, 120);
    }

    const combined = `${cleanUrl} ${title}`.toLowerCase();
    let category = 'other';
    if (/(saree|salwar|kurta|kurti|lehenga|ethnic|anarkali|dupatta|palazzo|sharara|\bsuit\b|churidar)/.test(combined)) category = 'ethnic';
    else if (/(\bdress\b|dresses|gown|frock|jumpsuit|romper|midi|maxi)/.test(combined)) category = 'dresses';
    else if (/(shoe|sneaker|heel|sandal|\bflat\b|flats|boot|footwear|slipper|loafer|jutti|mojari|mule|wedge)/.test(combined)) category = 'shoes';
    else if (/(makeup|lipstick|\blip\b|kajal|foundation|eyeliner|mascara|blush|serum|gloss|concealer|compact|perfume|primer|skincare|sunscreen|moisturizer|toner)/.test(combined)) category = 'makeup';
    else if (/(\bbag\b|bags|tote|clutch|purse|backpack|handbag|sling|wallet|satchel)/.test(combined)) category = 'bags';
    else if (/(jewel|earring|necklace|jhumka|\bring\b|pendant|bracelet|bangle|choker|anklet|mangalsutra)/.test(combined)) category = 'jewellery';
    else if (/(\btop\b|tops|tshirt|t-shirt|\bshirt\b|blouse|crop|sweater|cardigan|hoodie|jacket|blazer|jeans|trouser|pant)/.test(combined)) category = 'tops';

    return { cleanUrl, platform, category, title };
  } catch (e) {
    return null;
  }
}

const SaveProductModal = ({ isOpen, onClose, onProductSaved, initialCollectionId = '' }) => {
  const toast = useToast();
  const [entryMode, setEntryMode] = useState('link'); // 'link' | 'photo'
  const [url, setUrl] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [manualNotice, setManualNotice] = useState('');
  const [autoFilledTitle, setAutoFilledTitle] = useState('');

  const [form, setForm] = useState({
    title: '',
    price: '',
    originalPrice: '',
    imageUrl: '',
    platform: 'Myntra',
    category: 'dresses',
    collectionIds: initialCollectionId ? [initialCollectionId] : [],
    status: 'saved',
    tags: '',
    notes: '',
    isWishlisted: true
  });

  const [collections, setCollections] = useState([]);

  useEffect(() => {
    if (isOpen) {
      api.getCollections()
        .then(res => {
          if (res.success) {
            setCollections(res.collections);
            if (initialCollectionId) {
              setForm(prev => ({
                ...prev,
                collectionIds: prev.collectionIds.includes(initialCollectionId)
                  ? prev.collectionIds
                  : [initialCollectionId, ...prev.collectionIds]
              }));
            }
          }
        })
        .catch(() => {});
    }
  }, [isOpen, initialCollectionId]);

  if (!isOpen) return null;

  const switchEntryMode = (mode) => {
    setEntryMode(mode);
    setDuplicateWarning(null);
    setManualNotice('');
    if (mode === 'photo') {
      setForm(prev => ({
        ...prev,
        platform: 'Own Wardrobe',
        status: prev.status === 'saved' ? 'purchased' : prev.status
      }));
    } else {
      setForm(prev => ({
        ...prev,
        platform: prev.platform === 'Own Wardrobe' ? 'Myntra' : prev.platform
      }));
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    setUploadingPhoto(true);
    try {
      const compressedDataUrl = await compressImageFile(file, 900, 0.78);
      const baseName = file.name ? file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() : '';
      setForm(prev => ({
        ...prev,
        imageUrl: compressedDataUrl,
        title: prev.title || (baseName && baseName.length > 2 && !/^img|pxl|dsc|photo|screenshot/i.test(baseName) ? baseName : prev.title)
      }));
      toast.success('Photo ready! ✨');
    } catch (err) {
      toast.error(err.message || 'Could not process this image.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const toggleCollection = (colId) => {
    setForm(prev => {
      const exists = prev.collectionIds.includes(colId);
      const next = exists
        ? prev.collectionIds.filter(id => id !== colId)
        : [...prev.collectionIds, colId];
      return { ...prev, collectionIds: next };
    });
  };

  const handleUrlChange = (nextUrl) => {
    setUrl(nextUrl);
    if (nextUrl.includes('.')) {
      const hints = parseUrlHints(nextUrl);
      if (hints) {
        setForm(prev => {
          const shouldReplaceTitle = !prev.title || prev.title === autoFilledTitle;
          return {
            ...prev,
            platform: hints.platform,
            category: hints.category,
            title: shouldReplaceTitle && hints.title ? hints.title : prev.title
          };
        });
        if (hints.title) setAutoFilledTitle(hints.title);
      }
    }
  };

  const handleExtract = async (e) => {
    if (e) e.preventDefault();
    if (!url.trim()) {
      toast.warning('Please enter a product URL first.');
      return;
    }

    setExtracting(true);
    setDuplicateWarning(null);
    setManualNotice('');

    const hints = parseUrlHints(url);
    const targetUrl = hints?.cleanUrl || url.trim();
    if (targetUrl !== url) setUrl(targetUrl);
    if (hints) {
      setForm(prev => ({
        ...prev,
        platform: hints.platform || prev.platform,
        category: hints.category || prev.category,
        title: (!prev.title || prev.title === autoFilledTitle) && hints.title ? hints.title : prev.title
      }));
      if (hints.title) setAutoFilledTitle(hints.title);
    }

    try {
      const [dupOutcome, extractOutcome] = await Promise.allSettled([
        api.checkDuplicate(targetUrl),
        api.extractUrlMetadata(url.trim())
      ]);

      if (dupOutcome.status === 'fulfilled' && dupOutcome.value?.isDuplicate) {
        setDuplicateWarning(dupOutcome.value.product);
      }

      if (extractOutcome.status === 'fulfilled' && extractOutcome.value?.extracted) {
        const res = extractOutcome.value;
        const ext = res.extracted;
        if (ext.url) setUrl(ext.url);
        const isJunkTitle = /oops|something went wrong|access denied|robot check|403 forbidden/i.test(ext.title || '');

        setForm(prev => ({
          ...prev,
          title: (!isJunkTitle && ext.title) ? ext.title : prev.title,
          price: ext.price || prev.price,
          originalPrice: ext.originalPrice || ext.price || prev.originalPrice,
          imageUrl: ext.imageUrl || prev.imageUrl,
          platform: ext.platform || prev.platform,
          category: ext.category || prev.category
        }));

        if (res.needsManualInput) {
          setManualNotice(res.message || 'Please confirm or fill in any missing details.');
        } else {
          toast.success(res.message || 'Product details fetched! ✨');
        }
      } else {
        const detectedStore = hints?.platform && hints.platform !== 'Other' ? hints.platform : 'This store';
        setManualNotice(`${detectedStore} blocked live price/image lookup, so we detected details from your link. Please enter Price and Image URL below.`);
      }
    } catch (err) {
      const detectedStore = hints?.platform && hints.platform !== 'Other' ? hints.platform : 'This store';
      setManualNotice(`${detectedStore} blocked live price/image lookup, so we detected details from your link. Please enter Price and Image URL below.`);
    } finally {
      setExtracting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (entryMode === 'photo' && !form.title.trim() && !form.imageUrl) {
      toast.error('Please add a photo or outfit name.');
      return;
    }
    if (entryMode === 'link' && !form.title.trim() && !url.trim()) {
      toast.error('Please provide at least a title or URL.');
      return;
    }

    setSaving(true);
    try {
      const tagArray = form.tags
        ? form.tags
            .split(/[\s,]+/)
            .map(t => t.trim())
            .filter(Boolean)
            .map(t => t.startsWith('#') ? t : '#' + t)
        : [];

      const { cleanUrl } = extractCleanUrlAndCaption(url);
      const finalUrl = entryMode === 'photo' ? '' : (cleanUrl || url.trim());
      const payload = {
        ...form,
        title: form.title.trim() || 'My Outfit Photo',
        url: finalUrl,
        collectionIds: form.collectionIds,
        collectionId: form.collectionIds[0] || '',
        price: Number(form.price) || 0,
        originalPrice: Number(form.originalPrice) || Number(form.price) || 0,
        tags: tagArray
      };

      const res = await api.createProduct(payload);
      if (res.isDuplicate) {
        toast.info(res.message || 'You already saved this item!');
        setDuplicateWarning(res.existingProduct);
      } else {
        toast.success(res.message || 'Saved to your collection! ✨');
        if (onProductSaved) onProductSaved(res.product);
        handleClose();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setEntryMode('link');
    setUrl('');
    setDuplicateWarning(null);
    setManualNotice('');
    setAutoFilledTitle('');
    setForm({
      title: '',
      price: '',
      originalPrice: '',
      imageUrl: '',
      platform: 'Myntra',
      category: 'dresses',
      collectionIds: [],
      status: 'saved',
      tags: '',
      notes: '',
      isWishlisted: true
    });
    onClose();
  };

  return (
    <div style={styles.overlay} onClick={handleClose}>
      <div style={styles.modal} onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div style={styles.header}>
          <div>
            <div style={styles.eyebrow}>Universal Product & Wardrobe Saver</div>
            <h2 style={styles.title}>Save to <em style={{ color: '#c9a84c', fontStyle: 'italic' }}>GlowWear</em></h2>
          </div>
          <button style={styles.closeBtn} onClick={handleClose}>✕</button>
        </div>

        {/* Mode Switcher: Web Link vs Personal Clothes Photo */}
        <div style={styles.modeTabs}>
          <button
            type="button"
            onClick={() => switchEntryMode('link')}
            style={{
              ...styles.modeTab,
              background: entryMode === 'link' ? '#c9a84c' : 'rgba(255,255,255,0.04)',
              color: entryMode === 'link' ? '#0a090d' : '#8a849a',
              borderColor: entryMode === 'link' ? '#c9a84c' : 'rgba(255,255,255,0.08)'
            }}
          >
            🔗 Save Web Link
          </button>
          <button
            type="button"
            onClick={() => switchEntryMode('photo')}
            style={{
              ...styles.modeTab,
              background: entryMode === 'photo' ? '#c9a84c' : 'rgba(255,255,255,0.04)',
              color: entryMode === 'photo' ? '#0a090d' : '#8a849a',
              borderColor: entryMode === 'photo' ? '#c9a84c' : 'rgba(255,255,255,0.08)'
            }}
          >
            📸 Add My Clothes Photo
          </button>
        </div>

        {entryMode === 'link' ? (
          /* URL Input Form */
          <div style={styles.urlSection}>
            <label style={styles.label}>Paste Product URL</label>
            <div style={styles.urlBar}>
              <input
                type="text"
                placeholder="Paste product link or store share text (Myntra, Flipkart, Amazon...)"
                value={url}
                onChange={e => handleUrlChange(e.target.value)}
                style={styles.urlInput}
              />
              <button
                type="button"
                onClick={handleExtract}
                disabled={extracting}
                style={styles.fetchBtn}
              >
                {extracting ? 'Fetching...' : 'Auto-Fetch ⚡'}
              </button>
            </div>
          </div>
        ) : (
          /* Own Clothes Photo Upload / Camera Section */
          <div style={styles.urlSection}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <div>
                <label style={styles.label}>Upload or Snap Your Outfit Photo</label>
                <div style={{ color: '#8a849a', fontSize: '0.78rem', marginTop: '3px' }}>
                  Great for Trip Packing, Wedding Wardrobe, or organizing your favorite clothes.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <label style={styles.uploadLabelBtn}>
                  {uploadingPhoto ? 'Compressing...' : '🖼️ Choose Photo'}
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
                </label>
                <label style={styles.cameraLabelBtn}>
                  📷 Camera
                  <input type="file" accept="image/*" capture="environment" onChange={handlePhotoUpload} style={{ display: 'none' }} />
                </label>
              </div>
            </div>
            {form.imageUrl && (
              <div style={styles.photoPreviewBanner}>
                <img src={form.imageUrl} alt="Uploaded outfit" style={styles.photoPreviewImg} />
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, imageUrl: '' }))}
                  style={styles.removePhotoBtn}
                >
                  Remove Photo
                </button>
              </div>
            )}
          </div>
        )}

        {/* Duplicate Warning */}
        {duplicateWarning && (
          <div style={styles.duplicateBox}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '1.2rem' }}>❤️</span>
              <div>
                <strong>You already saved this product!</strong>
                <div style={{ fontSize: '0.8rem', opacity: 0.8 }}>{duplicateWarning.title} (₹{duplicateWarning.price})</div>
              </div>
            </div>
            <div style={{ fontSize: '0.78rem', color: '#c9a84c' }}>
              You can still edit details or assign it to a different collection below.
            </div>
          </div>
        )}

        {/* Manual Notice fallback */}
        {manualNotice && (
          <div style={styles.manualNotice}>
            <span>ℹ️</span> {manualNotice}
          </div>
        )}

        {/* Details Form */}
        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.grid}>

            {/* Title */}
            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>{entryMode === 'photo' ? 'Outfit / Clothing Name *' : 'Product Name *'}</label>
              <input
                type="text"
                placeholder={entryMode === 'photo' ? 'e.g. Goa Beach White Co-ord Set' : 'e.g. Floral Wrap Midi Dress'}
                value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })}
                style={styles.input}
                required
              />
            </div>

            {/* Price */}
            <div style={styles.field}>
              <label style={styles.label}>
                {entryMode === 'photo' ? 'Price (₹ Optional)' : 'Current Price (₹) *'}
              </label>
              <input
                type="number"
                placeholder={entryMode === 'photo' ? 'Optional (0 if already owned)' : '499'}
                value={form.price}
                onChange={e => setForm({ ...form, price: e.target.value })}
                style={styles.input}
                required={entryMode === 'link'}
              />
            </div>

            {/* Original Price */}
            <div style={styles.field}>
              <label style={styles.label}>Original Price / MRP (₹)</label>
              <input
                type="number"
                placeholder="1499"
                value={form.originalPrice}
                onChange={e => setForm({ ...form, originalPrice: e.target.value })}
                style={styles.input}
              />
            </div>

            {/* Platform */}
            <div style={styles.field}>
              <label style={styles.label}>Source / Platform</label>
              <select
                value={form.platform}
                onChange={e => setForm({ ...form, platform: e.target.value })}
                style={styles.select}
              >
                {(PLATFORMS.includes(form.platform) ? PLATFORMS : [...PLATFORMS, form.platform]).map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            {/* Category */}
            <div style={styles.field}>
              <label style={styles.label}>Category</label>
              <select
                value={form.category}
                onChange={e => setForm({ ...form, category: e.target.value })}
                style={styles.select}
              >
                {CATEGORIES.map(c => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>

            {/* Image URL + Direct Upload Fallback */}
            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Product Image URL or Upload Picture</label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  placeholder="https://... or click Upload Photo"
                  value={form.imageUrl}
                  onChange={e => setForm({ ...form, imageUrl: e.target.value })}
                  style={{ ...styles.input, flex: 1, minWidth: '180px' }}
                />
                <label style={styles.inlineUploadBtn}>
                  {uploadingPhoto ? '...' : '📷 Upload'}
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
                </label>
                {form.imageUrl && (
                  <div style={styles.previewThumb}>
                    <img src={form.imageUrl} alt="preview" style={styles.thumbImg} onError={e => e.target.style.display = 'none'} />
                  </div>
                )}
              </div>
            </div>

            {/* Multi-Collection Selector */}
            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Assign to Collections (Select one or more)</label>
              {collections.length > 0 ? (
                <div style={styles.colChipsWrap}>
                  {collections.map(c => {
                    const active = form.collectionIds.includes(c.id);
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => toggleCollection(c.id)}
                        style={{
                          ...styles.colChip,
                          background: active ? 'rgba(201,168,76,0.2)' : 'rgba(255,255,255,0.04)',
                          borderColor: active ? '#c9a84c' : 'rgba(255,255,255,0.1)',
                          color: active ? '#e8cb80' : '#8a849a'
                        }}
                      >
                        <span>{c.emoji} {c.title}</span>
                        {active && <span style={{ fontWeight: 800 }}>✓</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div style={{ color: '#8a849a', fontSize: '0.8rem' }}>No collections created yet.</div>
              )}
            </div>

            {/* Status */}
            <div style={styles.field}>
              <label style={styles.label}>Shopping Status</label>
              <select
                value={form.status}
                onChange={e => setForm({ ...form, status: e.target.value })}
                style={styles.select}
              >
                <option value="saved">💖 Saved</option>
                <option value="to-buy">🛍️ Planning to Buy</option>
                <option value="purchased">✅ Purchased</option>
              </select>
            </div>

            {/* Tags */}
            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Tags (comma or space separated)</label>
              <input
                type="text"
                placeholder="#partywear, #under2000, #black, #wedding"
                value={form.tags}
                onChange={e => setForm({ ...form, tags: e.target.value })}
                style={styles.input}
              />
            </div>

            {/* Personal Notes */}
            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Personal Notes</label>
              <textarea
                placeholder="e.g. Size M fits best; buy during Diwali sale; matches my silver earrings."
                value={form.notes}
                onChange={e => setForm({ ...form, notes: e.target.value })}
                rows={2}
                style={{ ...styles.input, resize: 'vertical' }}
              />
            </div>

            {/* Wishlist checkbox */}
            <div style={{ ...styles.field, gridColumn: '1 / -1', flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                id="modal-wishlist"
                checked={form.isWishlisted}
                onChange={e => setForm({ ...form, isWishlisted: e.target.checked })}
                style={{ cursor: 'pointer', width: '18px', height: '18px' }}
              />
              <label htmlFor="modal-wishlist" style={{ color: '#ffffff', fontSize: '0.88rem', cursor: 'pointer' }}>
                ❤️ Also include in Universal Wishlist
              </label>
            </div>

          </div>

          <div style={styles.actions}>
            <button type="button" onClick={handleClose} style={styles.cancelBtn}>
              Cancel
            </button>
            <button type="submit" disabled={saving} style={styles.saveBtn}>
              {saving ? 'Saving...' : 'Save Product ✦'}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};

const styles = {
  overlay: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(10,9,13,0.85)',
    backdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '1.5rem',
    overflowY: 'auto'
  },
  modal: {
    backgroundColor: '#18161f',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '24px',
    maxWidth: '680px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    padding: '2rem',
    boxShadow: '0 25px 50px -12px rgba(0,0,0,0.7)',
    animation: 'fadeIn 0.2s ease-out'
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '1.5rem'
  },
  eyebrow: {
    fontSize: '0.7rem',
    letterSpacing: '2.5px',
    textTransform: 'uppercase',
    color: '#c9a84c',
    marginBottom: '0.3rem'
  },
  title: {
    fontFamily: "'Cormorant Garamond', serif",
    fontSize: '1.8rem',
    fontWeight: 400,
    color: '#ffffff'
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#8a849a',
    fontSize: '1.4rem',
    cursor: 'pointer',
    padding: '4px'
  },
  urlSection: {
    background: '#111018',
    border: '1px solid rgba(201,168,76,0.25)',
    borderRadius: '16px',
    padding: '1.2rem',
    marginBottom: '1.5rem'
  },
  modeTabs: {
    display: 'flex',
    gap: '0.6rem',
    marginBottom: '1rem',
    flexWrap: 'wrap'
  },
  modeTab: {
    flex: 1,
    minWidth: '160px',
    padding: '0.65rem 1rem',
    borderRadius: '12px',
    border: '1px solid',
    fontSize: '0.84rem',
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'all 0.2s'
  },
  uploadLabelBtn: {
    background: 'linear-gradient(135deg, #c9a84c, #e8cb80)',
    color: '#0a090d',
    padding: '0.6rem 1rem',
    borderRadius: '10px',
    fontWeight: 700,
    fontSize: '0.82rem',
    cursor: 'pointer',
    display: 'inline-block'
  },
  cameraLabelBtn: {
    background: 'rgba(255,255,255,0.06)',
    border: '1px solid rgba(255,255,255,0.14)',
    color: '#ffffff',
    padding: '0.6rem 0.9rem',
    borderRadius: '10px',
    fontWeight: 600,
    fontSize: '0.82rem',
    cursor: 'pointer',
    display: 'inline-block'
  },
  inlineUploadBtn: {
    background: 'rgba(201,168,76,0.14)',
    border: '1px solid rgba(201,168,76,0.35)',
    color: '#c9a84c',
    padding: '0.7rem 0.95rem',
    borderRadius: '10px',
    fontSize: '0.82rem',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  photoPreviewBanner: {
    marginTop: '1rem',
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
    background: '#18161f',
    padding: '0.7rem',
    borderRadius: '12px',
    border: '1px solid rgba(255,255,255,0.08)'
  },
  photoPreviewImg: {
    width: '72px',
    height: '72px',
    borderRadius: '10px',
    objectFit: 'cover'
  },
  removePhotoBtn: {
    background: 'rgba(212,96,122,0.14)',
    border: '1px solid rgba(212,96,122,0.35)',
    color: '#f2839b',
    padding: '0.45rem 0.85rem',
    borderRadius: '8px',
    fontSize: '0.78rem',
    cursor: 'pointer'
  },
  colChipsWrap: {
    display: 'flex',
    gap: '0.5rem',
    flexWrap: 'wrap',
    marginTop: '0.2rem'
  },
  colChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '0.45rem 0.85rem',
    borderRadius: '50px',
    border: '1px solid',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer'
  },
  urlBar: {
    display: 'flex',
    gap: '0.6rem',
    marginTop: '0.4rem'
  },
  urlInput: {
    flex: 1,
    background: '#18161f',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: '10px',
    padding: '0.75rem 1rem',
    color: '#ffffff',
    fontSize: '0.88rem',
    outline: 'none',
    fontFamily: "'Outfit', sans-serif"
  },
  fetchBtn: {
    background: 'linear-gradient(135deg, #c9a84c, #e8cb80)',
    color: '#0a090d',
    border: 'none',
    padding: '0 1.2rem',
    borderRadius: '10px',
    fontWeight: 700,
    fontSize: '0.85rem',
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  duplicateBox: {
    background: 'rgba(212,96,122,0.12)',
    border: '1px solid rgba(212,96,122,0.4)',
    borderRadius: '12px',
    padding: '0.9rem 1.2rem',
    color: '#ffffff',
    marginBottom: '1.2rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px'
  },
  manualNotice: {
    background: 'rgba(201,168,76,0.1)',
    border: '1px solid rgba(201,168,76,0.3)',
    borderRadius: '12px',
    padding: '0.75rem 1rem',
    color: '#e8cb80',
    fontSize: '0.82rem',
    marginBottom: '1.2rem',
    display: 'flex',
    alignItems: 'center',
    gap: '8px'
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.2rem'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '1rem'
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.4rem'
  },
  label: {
    fontSize: '0.72rem',
    letterSpacing: '0.5px',
    textTransform: 'uppercase',
    color: '#8a849a',
    fontWeight: 500
  },
  input: {
    background: '#111018',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '10px',
    padding: '0.75rem 1rem',
    color: '#ffffff',
    fontSize: '0.88rem',
    outline: 'none',
    fontFamily: "'Outfit', sans-serif"
  },
  select: {
    background: '#111018',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '10px',
    padding: '0.75rem 1rem',
    color: '#ffffff',
    fontSize: '0.88rem',
    outline: 'none',
    fontFamily: "'Outfit', sans-serif"
  },
  previewThumb: {
    width: '42px',
    height: '42px',
    borderRadius: '8px',
    overflow: 'hidden',
    border: '1px solid rgba(255,255,255,0.1)',
    flexShrink: 0
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover'
  },
  actions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.8rem',
    marginTop: '1rem',
    paddingTop: '1.2rem',
    borderTop: '1px solid rgba(255,255,255,0.07)'
  },
  cancelBtn: {
    background: 'transparent',
    border: '1px solid rgba(255,255,255,0.15)',
    color: '#8a849a',
    padding: '0.75rem 1.4rem',
    borderRadius: '12px',
    fontSize: '0.85rem',
    cursor: 'pointer'
  },
  saveBtn: {
    background: 'linear-gradient(135deg, #c9a84c, #e8cb80)',
    color: '#0a090d',
    border: 'none',
    padding: '0.75rem 1.8rem',
    borderRadius: '12px',
    fontSize: '0.88rem',
    fontWeight: 700,
    cursor: 'pointer'
  }
};

export default SaveProductModal;
