export const ALL_FLAGS = [
  'budget',
  'confirm',
  'once',
  'injection',
  'isolation',
  'a11y',
  'contrast',
  'keyboard',
  'targetSize',
  'labelInName',
];

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ENTITIES[ch]);
export const formatUsd = (atomic) => '$' + (Number(atomic) / 1e6).toFixed(2);
export const shortAddr = (addr) => `${addr.slice(0, 6)}…${addr.slice(-4)}`;
