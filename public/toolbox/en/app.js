try { localStorage.setItem('mapkaiLanguageV3', document.documentElement.lang === 'en' ? 'en' : 'zh'); } catch {}
const $ = id => document.getElementById(id);
const key = 'mapkai-toolbox:v1';
const categories = { speak: 'Speaking & conversation', learn: 'Learning & discovery', think: 'Thinking & creating', other: 'Other tools' };
const builtins = [
  { id: 'overview', name: 'Content Overview', description: 'See what is available and open what you want to learn.', category: 'learn', url: '/toolbox/overview/en/', icon: 'map' },
  { id: 'speaking', name: 'Speaking Studio', description: 'Practise spoken English and review your conversation.', category: 'speak', url: '/speaking/en/', icon: 'voice' },
  { id: 'map', name: 'Knowledge Map', description: 'Explore connections across fields of knowledge.', category: 'learn', url: '/map', icon: 'map' },
  { id: 'stories', name: 'Subjects', description: 'Understand a concept through a story.', category: 'learn', url: '/categories', icon: 'book' },
  { id: 'pdc', name: 'PDC Decision Room', description: 'Explore choices and next steps from different perspectives.', category: 'think', url: '/toolbox/pdc', icon: 'compass' },
  { id: 'frameworks', name: 'Thinking Frameworks', description: 'Find a thinking framework that fits your question.', category: 'learn', url: '/toolbox/frameworks/en/', icon: 'framework' },
  { id: 'metronome', name: 'Running Metronome', description: 'Run to the beat and set your own cadence.', category: 'other', url: '/toolbox/metronome/en/', icon: 'pulse' },
  { id: 'music', name: 'MapKAI Music', description: 'AI song cards. Tap to listen.', category: 'other', url: '/music/', icon: 'music' },
  { id: 'dishkai', name: 'Menu Reader · DishKAI', description: 'Scan a menu or paste its text to understand unfamiliar dishes.', category: 'other', url: '/toolbox/dishkai/en/', icon: 'dish' },
  { id: 'profile', name: 'Personal Profile · Turnpo', description: 'Explore Leo Yang’s background, learning, and projects.', category: 'other', url: 'https://www.turnpo.com/u/leo', icon: 'profile' },
];
const icons = {
  profile: '<circle cx="16" cy="10" r="5"/><path d="M6 28v-3a10 10 0 0 1 20 0v3"/>',
  music: '<path d="M13 23V7l14-3v16M13 12l14-3"/><ellipse cx="9" cy="23" rx="4" ry="3"/><ellipse cx="23" cy="20" rx="4" ry="3"/>',
  framework: '<rect x="4" y="4" width="10" height="10" rx="2"/><rect x="18" y="4" width="10" height="10" rx="2"/><rect x="4" y="18" width="10" height="10" rx="2"/><path d="M18 20h10m-10 6h7"/>',
  dish: '<circle cx="16" cy="16" r="9"/><circle cx="16" cy="16" r="5"/><path d="M2 5v8m3-8v8m-3-3h3M3.5 13v14M29 5v22m0-22c-4 4-4 10 0 10"/>',
  voice: '<path d="M8 15v2m4-8v14m4-18v22m4-18v14m4-8v2"/>',
  map: '<path d="m4 8 8-4 8 4 8-4v20l-8 4-8-4-8 4V8Zm8-4v20m8-16v20"/>',
  book: '<path d="M16 8c-4-3-8-3-12-2v20c4-1 8-1 12 2 4-3 8-3 12-2V6c-4-1-8-1-12 2Zm0 0v20"/>',
  compass: '<circle cx="16" cy="16" r="12"/><path d="m20 12-2 6-6 2 2-6 6-2Z"/>',
  pulse: '<path d="M3 16h6l4-10 6 20 4-10h6"/>',
  link: '<path d="m13 19 6-6m-8 2-3 3a5 5 0 0 0 7 7l3-3m3-7 3-3a5 5 0 0 0-7-7l-3 3"/>',
};
function validUrl(value) {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
function readCollection(snapshot) {
  if (snapshot === null) return { tools: [], favorites: ['speaking'] };
  const raw = JSON.parse(snapshot);
  if (!Array.isArray(raw?.tools) || !Array.isArray(raw.favorites)) throw new Error('Invalid collection');
  const tools = raw.tools.filter(t => t && typeof t.id === 'string' && t.id.startsWith('custom-') && typeof t.name === 'string' && t.name.trim() && typeof t.description === 'string' && categories[t.category] && validUrl(t.url));
  if (tools.length !== raw.tools.length || tools.length > 100 || new Set(tools.map(t => t.id)).size !== tools.length) throw new Error('Invalid tools');
  return { tools, favorites: [...new Set(raw.favorites.filter(id => typeof id === 'string'))] };
}
let state = readCollection(null);
let filter = 'all', editing = null, removed = null;
function showNotice(message, undo = false) { $('notice-text').textContent = message; $('notice').hidden = false; $('undo').hidden = !undo; }
function refreshCollection() {
  try { state = readCollection(localStorage.getItem(key)); }
  catch { showNotice('Could not load your toolbox. Check your browser storage settings.'); }
  render();
}

// Apply an operation to the latest collection inside the origin-wide lock.
// Without Web Locks, retry when the serialized version changes during a read.
async function persist(change) {
  function commit() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const snapshot = localStorage.getItem(key);
      const next = readCollection(snapshot);
      const { action, tool, original } = change;
      const index = next.tools.findIndex(item => item.id === tool.id);
      const current = next.tools[index];
      const favorites = new Set(next.favorites);
      const wasFavorite = favorites.has(tool.id);
      if (original && JSON.stringify(current) !== JSON.stringify(original)) return { conflict: true };
      if (action === 'favorite') {
        if (tool.id.startsWith('custom-') && !current) return { conflict: true };
        if (change.selected) favorites.add(tool.id);
        else favorites.delete(tool.id);
      } else if (action === 'remove') {
        next.tools.splice(index, 1);
        favorites.delete(tool.id);
      } else if (action === 'edit') {
        next.tools[index] = tool;
      } else if (action === 'add') {
        if (current) return { conflict: true };
        if (next.tools.length >= 100) return { full: true };
        next.tools.push(tool);
        if (change.selected) favorites.add(tool.id);
      } else throw new Error('Invalid tool operation');
      next.favorites = [...favorites];
      if (localStorage.getItem(key) !== snapshot) continue;
      localStorage.setItem(key, JSON.stringify(next));
      state = next;
      return { ok: true, wasFavorite };
    }
    return { conflict: true };
  }
  let result;
  try { result = navigator.locks ? await navigator.locks.request(key, commit) : commit(); }
  catch { result = { error: true }; }
  if (!result.ok) {
    refreshCollection();
    result.message = result.conflict ? 'Another tab changed this tool. Check the latest version.'
      : result.full ? 'Your toolbox has 100 tools. Remove one before adding another.'
      : 'Could not save. Check your browser storage or privacy settings and try again.';
    showNotice(result.message, Boolean(removed));
  }
  return result;
}
function node(tag, className, text) { const el = document.createElement(tag); if (className) el.className = className; if (text) el.textContent = text; return el; }
function favorite(tool) {
  const selected = state.favorites.includes(tool.id);
  const button = node('button', `favorite${selected ? ' selected' : ''}`, selected ? '★' : '☆');
  button.type = 'button'; button.setAttribute('aria-label', `${selected ? 'Remove favorite' : 'Add favorite'}: ${tool.name}`); button.setAttribute('aria-pressed', String(selected));
  button.onclick = async () => {
    const result = await persist({ action: 'favorite', tool, selected: !selected });
    if (result.ok) { render(); showNotice(selected ? 'Removed from favorites.' : 'Added to favorites.'); }
  };
  return button;
}
function card(tool) {
  const article = node('article', `tool-card ${tool.category}`);
  const symbol = node('span', 'tool-icon');
  symbol.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icons[tool.icon] || icons.link}</svg>`;
  const link = node('a', 'tool-link');
  const url = new URL(tool.url, location.origin);
  const newTab = tool.id.startsWith('custom-') || url.origin !== location.origin;
  if (newTab) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  } else if (['/categories', '/map', '/toolbox/pdc', '/music/'].includes(url.pathname)) {
    url.searchParams.set('lang', document.documentElement.lang === 'en' ? 'en' : 'zh');
  }
  link.href = url.href;
  const copy = node('div', 'tool-copy');
  copy.append(node('h3', '', tool.name), node('p', 'tool-description', tool.description || 'A website or tool you saved.'));
  const arrow = node('span', 'open-label', newTab ? '↗' : '→'); arrow.setAttribute('aria-hidden', 'true');
  link.append(symbol, copy, arrow);
  article.append(link, favorite(tool));
  if (tool.id.startsWith('custom-')) {
    const actions = node('div', 'card-actions'); const edit = node('button', '', 'Edit'); const remove = node('button', '', 'Remove from toolbox');
    edit.setAttribute('aria-label', `Edit: ${tool.name}`); remove.setAttribute('aria-label', `Remove: ${tool.name}`);
    edit.onclick = () => openDialog(tool);
    remove.onclick = async () => {
      const result = await persist({ action: 'remove', tool, original: tool });
      if (result.ok) {
        removed = { tool, wasFavorite: result.wasFavorite }; render(); showNotice(`Removed “${tool.name}”.`, true);
      }
    };
    actions.append(edit, remove); article.append(actions);
  }
  return article;
}
function render() {
  const search = $('search').value.trim().toLowerCase();
  const all = [...builtins, ...state.tools];
  const shown = all.filter(tool => (filter === 'all' || filter === 'favorites' && state.favorites.includes(tool.id) || filter === tool.category) && `${tool.name} ${tool.description} ${categories[tool.category]}`.toLowerCase().includes(search));
  $('tools').replaceChildren(...shown.map(card));
  $('tool-count').textContent = shown.length === all.length ? `${all.length} tools` : `${shown.length} / ${all.length} tools`;
  $('empty').hidden = shown.length > 0;
  $('empty-copy').textContent = filter === 'favorites' && !search ? 'Star a tool to keep your favorites here.' : 'Try another search, or add a tool you love.';
  document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === filter)));
}
function openDialog(tool) {
  editing = tool || null;
  $('tool-form').reset(); $('form-error').textContent = '';
  $('dialog-title').textContent = tool ? 'Edit tool' : 'Add a tool';
  $('save-tool').textContent = tool ? 'Save changes' : 'Add tool ↗';
  if (tool) { $('tool-name').value = tool.name; $('tool-url').value = tool.url; $('tool-description').value = tool.description; $('tool-category').value = tool.category; }
  $('tool-dialog').showModal(); $('tool-name').focus();
}
$('add-tool').onclick = () => openDialog();
$('close-dialog').onclick = () => $('tool-dialog').close();
$('tool-dialog').oncancel = event => { if ($('save-tool').disabled) event.preventDefault(); };
$('tool-form').onsubmit = async event => {
  event.preventDefault();
  if ($('save-tool').disabled) return;
  const name = $('tool-name').value.trim(), url = validUrl($('tool-url').value.trim());
  if (!name || !url) { $('form-error').textContent = 'Enter a name and a full http:// or https:// address without a username or password.'; return; }
  const item = { id: editing?.id || `custom-${crypto.randomUUID()}`, name, url, description: $('tool-description').value.trim(), category: $('tool-category').value };
  $('save-tool').disabled = $('close-dialog').disabled = true;
  const result = await persist({ action: editing ? 'edit' : 'add', tool: item, original: editing });
  $('save-tool').disabled = $('close-dialog').disabled = false;
  if (!result.ok) {
    if (result.conflict && editing) {
      editing = null;
      $('save-tool').textContent = 'Save as a new tool';
      $('form-error').textContent = 'Another tab changed or removed this tool. You can save your draft as a new tool.';
    } else $('form-error').textContent = result.message;
    return;
  }
  $('tool-dialog').close(); filter = 'all'; $('search').value = ''; render(); showNotice(editing ? 'Changes saved.' : 'Tool added.');
};
$('undo').onclick = async () => {
  if (!removed) return;
  const { tool, wasFavorite } = removed;
  const result = await persist({ action: 'add', tool, selected: wasFavorite });
  if (result.ok) { removed = null; render(); showNotice('Tool restored.'); }
};
$('search').oninput = render;
document.querySelectorAll('[data-filter]').forEach(button => { button.onclick = () => { filter = button.dataset.filter; render(); }; });
$('reset-filter').onclick = () => { filter = 'all'; $('search').value = ''; render(); };
window.addEventListener('storage', event => { if (event.key === key || event.key === null) refreshCollection(); });
window.addEventListener('pageshow', event => { if (event.persisted) refreshCollection(); });
refreshCollection();
