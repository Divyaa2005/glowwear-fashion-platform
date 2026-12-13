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

const EditProductModal = ({ isOpen, onClose, product, onUpdated }) => {
  const toast = useToast();
  const [form, setForm] = useState({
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
    url: ''
  });
  const [collections, setCollections] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen && product) {
      const existingColIds = Array.isArray(product.collectionIds) && product.collectionIds.length > 0
        ? product.collectionIds
        : (product.collectionId ? [product.collectionId] : []);
      setForm({
        title: product.title || '',
        price: product.price !== undefined && product.price !== null ? product.price : '',
        originalPrice: product.originalPrice !== undefined && product.originalPrice !== null ? product.originalPrice : '',
        imageUrl: product.imageUrl || '',
        platform: product.platform || 'Myntra',
        category: product.category || 'dresses',
        collectionIds: existingColIds,
        status: product.status || 'saved',
        tags: Array.isArray(product.tags) ? product.tags.join(', ') : '',
        notes: product.notes || '',
        url: product.url || ''
      });

      api.getCollections().then(res => {
        if (res.success) setCollections(res.collections);
      }).catch(() => {});
    }
  }, [isOpen, product]);

  if (!isOpen || !product) return null;

  const toggleCollection = (colId) => {
    setForm(prev => {
      const exists = prev.collectionIds.includes(colId);
      return {
        ...prev,
        collectionIds: exists ? prev.collectionIds.filter(id => id !== colId) : [...prev.collectionIds, colId]
      };
    });
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900, 0.78);
      setForm(prev => ({ ...prev, imageUrl: compressed }));
      toast.success('Photo updated! ✨');
    } catch (err) {
      toast.error(err.message || 'Could not process image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const tagArray = form.tags
        ? form.tags.split(/[\s,]+/).map(t => t.trim()).filter(Boolean).map(t => t.startsWith('#') ? t : '#' + t)
        : [];

      const payload = {
        ...form,
        collectionIds: form.collectionIds,
        collectionId: form.collectionIds[0] || '',
        price: Number(form.price) || 0,
        originalPrice: Number(form.originalPrice) || Number(form.price) || 0,
        tags: tagArray
      };

      const res = await api.updateProduct(product.id, payload);
      toast.success('Product updated! ✨');
      if (onUpdated) onUpdated(res.product);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to update product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={e => e.stopPropagation()}>
        
        <div style={styles.header}>
          <div>
            <div style={styles.eyebrow}>Edit Product</div>
            <h3 style={styles.title}>Update Item Details</h3>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.grid}>

            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Product Name</label>
              <input
                type="text"
                value={form.title}
                onChange={e => setForm({ ...form, title: e.target.value })}
                style={styles.input}
                required
              />
            </div>

            <div style={styles.field}>
              <label style={styles.label}>Price (₹ Optional)</label>
              <input
                type="number"
                value={form.price}
                onChange={e => setForm({ ...form, price: e.target.value })}
                style={styles.input}
              />
            </div>

            <div style={styles.field}>
              <label style={styles.label}>Original Price / MRP (₹)</label>
              <input
                type="number"
                value={form.originalPrice}
                onChange={e => setForm({ ...form, originalPrice: e.target.value })}
                style={styles.input}
              />
            </div>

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

            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Collections (Select one or more)</label>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {collections.map(c => {
                  const active = form.collectionIds.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => toggleCollection(c.id)}
                      style={{
                        padding: '0.45rem 0.85rem',
                        borderRadius: '50px',
                        border: '1px solid',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: active ? 'rgba(201,168,76,0.2)' : 'rgba(255,255,255,0.04)',
                        borderColor: active ? '#c9a84c' : 'rgba(255,255,255,0.1)',
                        color: active ? '#e8cb80' : '#8a849a'
                      }}
                    >
                      {c.emoji} {c.title} {active ? '✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={styles.field}>
              <label style={styles.label}>Platform</label>
              <select
                value={form.platform}
                onChange={e => setForm({ ...form, platform: e.target.value })}
                style={styles.select}
              >
                {(PLATFORMS.includes(form.platform) ? PLATFORMS : [...PLATFORMS, form.platform]).map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>

            <div style={styles.field}>
              <label style={styles.label}>Category</label>
              <select
                value={form.category}
                onChange={e => setForm({ ...form, category: e.target.value })}
                style={styles.select}
              >
                {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>

            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Image URL or Upload Picture</label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="text"
                  value={form.imageUrl}
                  onChange={e => setForm({ ...form, imageUrl: e.target.value })}
                  style={{ ...styles.input, flex: 1 }}
                />
                <label style={{
                  background: 'rgba(201,168,76,0.14)',
                  border: '1px solid rgba(201,168,76,0.35)',
                  color: '#c9a84c',
                  padding: '0.7rem 0.9rem',
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}>
                  📷 Upload
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
                </label>
              </div>
            </div>

            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Tags (comma or space separated)</label>
              <input
                type="text"
                placeholder="#partywear, #summer, #black"
                value={form.tags}
                onChange={e => setForm({ ...form, tags: e.target.value })}
                style={styles.input}
              />
            </div>

            <div style={{ ...styles.field, gridColumn: '1 / -1' }}>
              <label style={styles.label}>Personal Notes</label>
              <textarea
                placeholder="Add your thoughts or size notes..."
                value={form.notes}
                onChange={e => setForm({ ...form, notes: e.target.value })}
                rows={2}
                style={{ ...styles.input, resize: 'vertical' }}
              />
            </div>

          </div>

          <div style={styles.actions}>
            <button type="button" onClick={onClose} style={styles.cancelBtn}>Cancel</button>
            <button type="submit" disabled={saving} style={styles.saveBtn}>
              {saving ? 'Updating...' : 'Save Changes'}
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
    padding: '1.5rem'
  },
  modal: {
    backgroundColor: '#18161f',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '24px',
    maxWidth: '640px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    padding: '2rem',
    boxShadow: '0 25px 50px -12px rgba(0,0,0,0.7)'
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '1.5rem'
  },
  eyebrow: {
    fontSize: '0.7rem',
    letterSpacing: '2px',
    textTransform: 'uppercase',
    color: '#c9a84c',
    marginBottom: '0.3rem'
  },
  title: {
    fontFamily: "'Cormorant Garamond', serif",
    fontSize: '1.6rem',
    color: '#ffffff'
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#8a849a',
    fontSize: '1.4rem',
    cursor: 'pointer'
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.2rem'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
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
  actions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.8rem',
    marginTop: '0.5rem',
    paddingTop: '1rem',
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

export default EditProductModal;
