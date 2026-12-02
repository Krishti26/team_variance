const app = document.getElementById('app');
const state = {
  user: null,
  view: 'overview',
  leads: [],
  templates: [],
  team: [],
  query: '',
  modal: null
};
const glyph = {
  overview: '◈',
  leads: '▤',
  team: '♙',
  roles: '▦'
};
const esc = s => String(s ?? '')
  .replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
const initials = s => String(s || '')
  .split(' ')
  .map(x => x[0])
  .join('')
  .slice(0, 2)
  .toUpperCase();
const fmtDate = s => {
  try {
    return new Intl.DateTimeFormat('en', {
        month: 'short',
        day: 'numeric'
      })
      .format(new Date(s + 'Z'));
  } catch {
    return ''
  }
};
const perm = (k) => !!(state.user && (state.user.isOwner || state.user.permissions[k]));
async function api(path, options = {}) {
  const res = await fetch('/api' + path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  let data = {};
  if ((res.headers.get('content-type') || '')
    .includes('json')) data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

function toast(msg) {
  const n = document.getElementById('toast');
  n.textContent = msg;
  n.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => n.classList.remove('show'), 2800);
}

function showError(e) {
  toast(e.message || 'Something went wrong.');
}

function login() {
  app.innerHTML =
    '<section class="login-screen"><div class="login-brand"><div class="brand-lockup"><span>TV</span>team variance</div><div class="brand-copy"><div class="eyebrow">A calmer way to manage access</div><h1>Every lead.<br>Right in reach.</h1><p>A focused CRM workspace where teams can move quickly and organisation owners stay in control of who sees what.</p></div><div class="brand-points"><div class="brand-point"><b>One workspace</b>Each organisation keeps its data private.</div><div class="brand-point"><b>Fine-grained access</b>Permission templates adapt to your team.</div><div class="brand-point"><b>Clear visibility</b>Personal queues or the whole pipeline.</div></div></div><div class="login-panel"><form class="login-card" id="loginForm"><div class="eyebrow">Welcome back</div><h2>Sign in to your workspace</h2><p class="subtle">Use a demo account below to explore the access model.</p><div class="field"><label for="email">Work email</label><input id="email" type="email" autocomplete="username" required placeholder="you@company.com"></div><div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required placeholder="Enter your password"></div><button class="primary wide" type="submit">Sign in <span aria-hidden="true">→</span></button><div class="demo-box"><h3>Try a demo profile</h3><div class="demo-users"><button type="button" class="demo-login" data-email="owner@northstar.demo" data-password="demo-owner"><span>Northstar · Owner</span><span>Full access</span></button><button type="button" class="demo-login" data-email="junior@northstar.demo" data-password="demo-junior"><span>Sam Rivera · Junior</span><span>Assigned leads</span></button><button type="button" class="demo-login" data-email="senior@northstar.demo" data-password="demo-senior"><span>Jordan Lee · Senior</span><span>Create + edit</span></button><button type="button" class="demo-login" data-email="manager@northstar.demo" data-password="demo-manager"><span>Taylor Chen · Manager</span><span>All leads</span></button><button type="button" class="demo-login" data-email="owner@lumen.demo" data-password="demo-lumen"><span>Lumen Studio · Owner</span><span>Separate tenant</span></button></div></div></form></div></section>';
  document.getElementById('loginForm')
    .onsubmit = async e => {
      e.preventDefault();
      const b = e.submitter;
      b.disabled = true;
      b.textContent = 'Signing in…';
      try {
        const d = await api('/login', {
          method: 'POST',
          body: JSON.stringify({
            email: document.getElementById('email')
              .value,
            password: document.getElementById('password')
              .value
          })
        });
        state.user = d.user;
        state.view = 'overview';
        await refresh();
        render();
      } catch (err) {
        showError(err);
        b.disabled = false;
        b.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
      }
    };
  document.querySelectorAll('.demo-login')
    .forEach(b => b.onclick = () => {
      document.getElementById('email')
        .value = b.dataset.email;
      document.getElementById('password')
        .value = b.dataset.password;
    });
}
async function refresh() {
  if (!state.user) return;
  const results = await Promise.allSettled([perm('view') ? api('/leads?q=' + encodeURIComponent(
    state.query)) : Promise.resolve({
    leads: []
  }), state.user.isOwner ? api('/team') : (perm('assign') ? api('/assignees') : Promise
    .resolve({
      team: []
    })), state.user.isOwner ? api('/templates') : Promise.resolve({
    templates: []
  })]);
  if (results[0].status === 'fulfilled') state.leads = results[0].value.leads;
  if (results[1].status === 'fulfilled') state.team = results[1].value.team;
  if (results[2].status === 'fulfilled') state.templates = results[2].value.templates;
  for (const x of results)
    if (x.status === 'rejected') showError(x.reason);
}

function shell(content) {
  const u = state.user;
  app.innerHTML =
    '<div class="app-shell"><aside class="sidebar" id="sidebar"><div class="brand-lockup"><span>TV</span>team variance</div><button class="mobile-menu" id="mobileMenu">☰</button><div class="org-switch"><div class="org-mark">' +
    esc(initials(u.orgName)) + '</div><div class="org-text"><b>' + esc(u.orgName) +
    '</b><small>CRM workspace</small></div></div><div class="nav-label">Workspace</div><nav class="nav">' +
    navItem('overview', 'Overview') + (perm('view') ? navItem('leads', 'Leads') : '') + (u.isOwner ?
      navItem('team', 'Team access') + navItem('roles', 'Permission templates') : '') +
    '</nav><div class="sidebar-spacer"></div><div class="secure-note"><b>◉ Workspace protected</b>Access is checked on every server request.</div><div class="profile"><div class="avatar">' +
    esc(initials(u.name)) + '</div><div class="profile-text"><b>' + esc(u.name) + '</b><small>' + (u
      .isOwner ? 'Organisation owner' : esc(u.templateName || 'Team member')) +
    '</small></div><button class="logout" id="logout" title="Sign out">↗</button></div></aside><section class="main"><header class="topbar"><div class="breadcrumb">' +
    esc(u.orgName) + ' <span style="color:#bdc4cf"> / </span> ' + esc(label(state.view)) +
    '</div><div class="topbar-right"><span class="live-pill">● Secure workspace</span><div class="avatar">' +
    esc(initials(u.name)) + '</div></div></header>' + content + '</section></div>';
  document.getElementById('logout')
    .onclick = async () => {
      try {
        await api('/logout', {
          method: 'POST'
        });
      } catch {}
      state.user = null;
      login();
    };
  document.getElementById('mobileMenu')
    .onclick = () => document.getElementById('sidebar')
    .classList.toggle('open');
  document.querySelectorAll('[data-view]')
    .forEach(b => b.onclick = async () => {
      state.view = b.dataset.view;
      state.query = '';
      await refresh();
      render();
    });
}

function navItem(k, title) {
  return '<button data-view="' + k + '" class="' + (state.view === k ? 'active' : '') +
    '"><span class="nav-icon">' + glyph[k] + '</span>' + title + '</button>';
}

function label(k) {
  return ({
    overview: 'Overview',
    leads: 'Leads',
    team: 'Team access',
    roles: 'Permission templates'
  })[k] || 'Overview';
}

function heading(title, desc, actions = '') {
  return '<div class="page-heading"><div><div class="eyebrow">' + (state.user.isOwner ?
      'Organisation overview' : 'Your workspace') + '</div><h1>' + title + '</h1><p>' + desc +
    '</p></div><div class="heading-actions">' + actions + '</div></div>';
}

function button(title, cls, action) {
  return '<button class="' + cls + '" data-action="' + action + '">' + title + '</button>';
}

function bindActions() {
  document.querySelectorAll('[data-action]')
    .forEach(b => b.onclick = () => {
      const a = b.dataset.action;
      if (a === 'new-lead') openLead();
      else if (a === 'export') exportLeads();
      else if (a === 'new-template') openTemplate();
      else if (a.startsWith('edit-template:')) openTemplate(a.slice(13));
      else if (a === 'all-leads') {
        state.view = 'leads';
        refresh()
          .then(render);
      } else if (a.startsWith('edit-lead:')) openLead(a.slice(10));
      else if (a.startsWith('delete-lead:')) deleteLead(a.slice(12));
    });
}

function render() {
  if (!state.user) return login();
  if (state.view === 'overview') renderOverview();
  else if (state.view === 'leads') renderLeads();
  else if (state.view === 'team') renderTeam();
  else if (state.view === 'roles') renderRoles();
  bindActions();
}

function stat(title, value, caption, icon) {
  return '<article class="stat-card"><div class="stat-head">' + title + '<span class="stat-icon">' +
    icon + '</span></div><div class="stat-value">' + value + '</div><div class="stat-caption">' +
    caption + '</div></article>';
}

function leadTable(rows) {
  if (!rows.length)
  return '<div class="empty-state"><b>No leads to show yet</b>Try a different search, or add the first lead to your queue.</div>';
  return '<div class="table-wrap"><table class="table"><thead><tr><th>Lead</th><th>Company</th><th>Status</th><th>Assigned to</th><th>Updated</th><th></th></tr></thead><tbody>' +
    rows.map(l => '<tr><td><span class="lead-name">' + esc(l.name) +
      '</span><span class="cell-sub">' + esc(l.email || 'No email') + '</span></td><td>' + esc(l
        .company || '—') + '</td><td><span class="badge status-' + esc(l.status) + '">' + esc(l
        .status) + '</span></td><td>' + esc(l.assignee_name || 'Unassigned') + '</td><td>' +
      fmtDate(l.updated_at) + '</td><td><div class="table-actions">' + (perm('edit') ?
        '<button class="ghost" data-action="edit-lead:' + esc(l.id) + '">Edit</button>' : '') + (
        perm('delete') ? '<button class="danger-button" data-action="delete-lead:' + esc(l.id) +
        '">Delete</button>' : '') + '</div></td></tr>')
    .join('') + '</tbody></table></div>';
}

function renderOverview() {
  const p = state.user.permissions;
  const counts = {
    all: state.leads.length,
    active: state.leads.filter(x => !['Won', 'Lost'].includes(x.status))
      .length,
    qualified: state.leads.filter(x => ['Qualified', 'Proposal'].includes(x.status))
      .length,
    won: state.leads.filter(x => x.status === 'Won')
      .length
  };
  let actions = (perm('create') ? button('+ New lead', 'primary', 'new-lead') : '') + button(
    'View leads', 'secondary', 'all-leads');
  let content = heading('Good ' + (new Date()
        .getHours() < 12 ? 'morning' : new Date()
        .getHours() < 17 ? 'afternoon' : 'evening') + ', ' + esc(state.user.name.split(' ')[0]),
      'Here’s what’s happening with your leads today.', actions) + '<div class="stats">' + stat(
      'Visible leads', counts.all, 'In your current access scope', '▤') + stat('Active pipeline',
      counts.active, 'Leads that are still in progress', '◷') + stat('Qualified', counts.qualified,
      'Ready for the next conversation', '✦') + stat('Won', counts.won, 'Closed successfully',
    '✓') +
    '</div><div class="content-grid"><section class="card"><div class="card-header"><div><h2>Recent leads</h2><p>Latest updates in your visible pipeline</p></div><button class="ghost" data-action="all-leads">See all →</button></div>' +
    leadTable(state.leads.slice(0, 5)) +
    '</section><section class="card"><div class="card-header"><div><h2>Your access at a glance</h2><p>What your current template allows</p></div><span class="stat-icon">⌑</span></div><div class="access-list"><div class="access-item"><b>' +
    (perm('create') ? 'Can create' : 'Create is off') +
    '</b><span>Lead records</span></div><div class="access-item"><b>' + (perm('edit') ? 'Can edit' :
      'Edit is off') + '</b><span>Visible leads</span></div><div class="access-item"><b>' + (perm(
      'export') ? 'Can export' : 'Export is off') +
    '</b><span>CSV downloads</span></div><div class="access-item"><b>' + (perm('delete') ?
      'Can delete' : 'Delete is off') +
    '</b><span>Lead records</span></div><div class="access-item"><b>' + ((state.user.isOwner || p
      .visibility === 'all') ? 'All organisation' : 'Assigned to you') +
    '</b><span>Lead visibility</span></div><div class="access-item"><b>' + (perm('assign') ?
      'Can assign' : 'Assignment is off') +
    '</b><span>Team members</span></div></div><div class="permission-note">' + (state.user.isOwner ?
      'You manage access for ' + esc(state.user.orgName) +
      '. Changes to a template take effect on the next request.' :
      'Your permissions come from <b>' + esc(state.user.templateName || 'your assigned template') +
      '</b>. Your team owner can update this template at any time.') + '</div></section></div>';
  shell(content);
}

function renderLeads() {
  let actions = (perm('export') ? button('↓ Export CSV', 'secondary', 'export') : '') + (perm(
    'create') ? button('+ New lead', 'primary', 'new-lead') : '');
  let content = heading('Leads', 'Search, organise and follow up on your pipeline.', actions) +
    '<section class="card section-card"><div class="toolbar"><input class="searchbox" id="search" placeholder="Search name, company or email…" value="' +
    esc(state.query) + '"><span class="badge">' + state.leads.length + ' visible</span></div>' +
    leadTable(state.leads) + '</section>';
  shell(content);
  let s = document.getElementById('search');
  s.oninput = () => {
    state.query = s.value;
    clearTimeout(window.searchTimer);
    window.searchTimer = setTimeout(async () => {
      try {
        await refresh();
        renderLeads();
        bindActions();
        let n = document.getElementById('search');
        n.focus();
        n.setSelectionRange(n.value.length, n.value.length);
      } catch (e) {
        showError(e);
      }
    }, 180);
  };
}

function renderTeam() {
  let content = heading('Team access', 'Assign each teammate a reusable permission template.') +
    '<section class="card section-card"><div class="card-header"><div><h2>People in ' + esc(state
      .user.orgName) +
    '</h2><p>Template updates apply on the member’s next request.</p></div><span class="badge">' +
    state.team.length + ' members</span></div><div class="team-list">' + state.team.map(m =>
      '<div class="team-row"><div class="avatar">' + esc(initials(m.name)) +
      '</div><div class="profile-text"><b>' + esc(m.name) + '</b><small>' + esc(m.email) +
      '</small></div>' + (m.isOwner ? '<span class="team-tag">Owner · Full access</span>' :
        '<select data-member="' + esc(m.id) + '">' + state.templates.map(t => '<option value="' +
          esc(t.id) + '" ' + (m.templateId === t.id ? 'selected' : '') + '>' + esc(t.name) +
          '</option>')
        .join('') + '</select>') + '</div>')
    .join('') +
    '</div></section><div class="notice">Access comes from the selected template. Team members cannot change their own permissions, and templates from another organisation are rejected by the server.</div>';
  shell(content);
  document.querySelectorAll('[data-member]')
    .forEach(s => s.onchange = async () => {
      try {
        await api('/team/' + encodeURIComponent(s.dataset.member) + '/template', {
          method: 'PUT',
          body: JSON.stringify({
            templateId: s.value
          })
        });
        toast('Permission template assigned.');
        await refresh();
        render();
      } catch (e) {
        showError(e);
      }
    });
}

function permissionsText(p) {
  return ['view', 'create', 'edit', 'delete', 'export', 'assign'].filter(k => p[k])
    .map(k => ({
      view: 'View leads',
      create: 'Create',
      edit: 'Edit',
      delete: 'Delete',
      export: 'Export CSV',
      assign: 'Assign leads'
    }[k]))
    .concat([p.visibility === 'all' ? 'All organisation leads' : 'Assigned leads only']);
}

function renderRoles() {
  let content = heading('Permission templates',
      'Create access patterns that fit the way your team works.', button('+ New template',
        'primary', 'new-template')) +
    '<section class="card"><div class="card-header"><div><h2>Reusable access templates</h2><p>Templates are tenant-scoped and evaluated by the server on every request.</p></div><span class="badge">' +
    state.templates.length + ' templates</span></div>' + state.templates.map(t =>
      '<article class="template-card"><div class="template-top"><div><h3>' + esc(t.name) +
      '</h3><p>' + esc(t.description || 'No description') +
      '</p></div><div class="table-actions"><span class="badge">Updated ' + fmtDate(t.updated_at) +
      '</span><button class="secondary" data-action="edit-template:' + esc(t.id) +
      '">Edit</button></div></div><div class="permission-chips">' + permissionsText(t.permissions)
      .map(x => '<span class="permission-chip">✓ ' + esc(x) + '</span>')
      .join('') + '</div></article>')
    .join('') +
    '</section><div class="notice" style="margin-top:14px">A template is a compact permission bundle. Record visibility is kept as a separate scope setting, so a user only sees leads allowed by both their feature permissions and organisation boundary.</div>';
  shell(content);
}

function openLead(id) {
  const old = state.leads.find(x => x.id === id);
  const canAssign = state.user.isOwner || perm('assign');
  const opts = state.team.map(x => '<option value="' + esc(x.id) + '" ' + ((old ? old
        .assigned_to === x.id : x.id === state.user.id) ? 'selected' : '') + '>' + esc(x.name) +
      '</option>')
    .join('');
  document.body.insertAdjacentHTML('beforeend',
    '<div class="modal-backdrop" id="modal"><form class="modal" id="leadForm"><div class="modal-head"><div><div class="eyebrow">Lead record</div><h2>' +
    (old ? 'Edit lead' : 'Add a lead') +
    '</h2></div><button type="button" class="close" id="closeModal">×</button></div><div class="form-grid"><div class="field"><label>Name *</label><input name="name" required maxlength="120" value="' +
    esc(old?.name || '') +
    '"></div><div class="field"><label>Company</label><input name="company" maxlength="120" value="' +
    esc(old?.company || '') +
    '"></div><div class="field"><label>Email</label><input name="email" type="email" value="' +
    esc(old?.email || '') +
    '"></div><div class="field"><label>Phone</label><input name="phone" value="' + esc(old
      ?.phone || '') + '"></div><div class="field"><label>Status</label><select name="status">' +
    ['New', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'].map(s => '<option ' + ((old
      ?.status || 'New') === s ? 'selected' : '') + '>' + s + '</option>')
    .join('') +
    '</select></div><div class="field"><label>Source</label><input name="source" value="' + esc(
      old?.source || 'Website') +
    '"></div><div class="field full"><label>Notes</label><textarea name="notes" maxlength="1000">' +
    esc(old?.notes || '') + '</textarea></div>' + (canAssign ?
      '<div class="field full"><label>Assigned to</label><select name="assignedTo">' + opts +
      '</select></div>' : '') +
    '</div><div class="modal-actions"><button class="ghost" type="button" id="cancelModal">Cancel</button><button class="primary" type="submit">' +
    (old ? 'Save changes' : 'Create lead') + '</button></div></form></div>');
  document.getElementById('closeModal')
    .onclick = closeModal;
  document.getElementById('cancelModal')
    .onclick = closeModal;
  document.getElementById('modal')
    .onclick = e => {
      if (e.target.id === 'modal') closeModal();
    };
  document.getElementById('leadForm')
    .onsubmit = async e => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(e.currentTarget));
      try {
        await api('/leads' + (old ? '/' + encodeURIComponent(old.id) : ''), {
          method: old ? 'PUT' : 'POST',
          body: JSON.stringify(b)
        });
        closeModal();
        toast(old ? 'Lead updated.' : 'Lead created.');
        await refresh();
        render();
      } catch (x) {
        showError(x);
      }
    };
}

function openTemplate(id) {
  const old = state.templates.find(t => t.id === id);
  const p = old ? old.permissions : {
    view: true,
    create: false,
    edit: false,
    delete: false,
    export: false,
    assign: false,
    visibility: 'assigned'
  };
  const rows = [
    ['view', 'View leads'],
    ['create', 'Create leads'],
    ['edit', 'Edit leads'],
    ['delete', 'Delete leads'],
    ['export', 'Export leads as CSV'],
    ['assign', 'Assign leads to teammates']
  ];
  document.body.insertAdjacentHTML('beforeend',
    '<div class="modal-backdrop" id="modal"><form class="modal" id="templateForm"><div class="modal-head"><div><div class="eyebrow">Access design</div><h2>' +
    (old ? 'Edit permission template' : 'New permission template') +
    '</h2></div><button type="button" class="close" id="closeModal">×</button></div><div class="field"><label>Template name *</label><input name="name" required maxlength="60" placeholder="e.g. Regional Sales Rep" value="' +
    esc(old?.name || '') +
    '"></div><div class="field"><label>Description</label><input name="description" maxlength="200" placeholder="What this access pattern is for" value="' +
    esc(old?.description || '') +
    '"></div><table class="permission-grid"><thead><tr><th>Permission</th><th>Allow</th></tr></thead><tbody>' +
    rows.map(r => '<tr><td>' + r[1] + '</td><td><input type="checkbox" name="' + r[0] + '" ' + (p[
      r[0]] ? 'checked' : '') + '></td></tr>')
    .join('') +
    '<tr><td>Lead visibility</td><td><select name="visibility"><option value="assigned" ' + (p
      .visibility === 'assigned' ? 'selected' : '') +
    '>Assigned to the user</option><option value="all" ' + (p.visibility === 'all' ? 'selected' :
      '') +
    '>All organisation leads</option></select></td></tr></tbody></table><div class="modal-actions"><button class="ghost" type="button" id="cancelModal">Cancel</button><button class="primary" type="submit">' +
    (old ? 'Save changes' : 'Create template') + '</button></div></form></div>');
  document.getElementById('closeModal')
    .onclick = closeModal;
  document.getElementById('cancelModal')
    .onclick = closeModal;
  document.getElementById('modal')
    .onclick = e => {
      if (e.target.id === 'modal') closeModal();
    };
  document.getElementById('templateForm')
    .onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget),
        perms = {};
      for (const r of rows) perms[r[0]] = f.has(r[0]);
      perms.visibility = f.get('visibility');
      try {
        await api('/templates' + (old ? '/' + encodeURIComponent(old.id) : ''), {
          method: old ? 'PUT' : 'POST',
          body: JSON.stringify({
            name: f.get('name'),
            description: f.get('description'),
            permissions: perms
          })
        });
        closeModal();
        toast(old ? 'Permission template updated.' : 'Permission template created.');
        await refresh();
        render();
      } catch (x) {
        showError(x);
      }
    };
}

function closeModal() {
  document.getElementById('modal')
    ?.remove();
}
async function deleteLead(id) {
  if (!confirm('Delete this lead? This cannot be undone.')) return;
  try {
    await api('/leads/' + encodeURIComponent(id), {
      method: 'DELETE'
    });
    toast('Lead deleted.');
    await refresh();
    render();
  } catch (e) {
    showError(e);
  }
}

function exportLeads() {
  window.location.href = '/api/leads/export.csv';
}
async function start() {
  try {
    const d = await api('/me');
    state.user = d.user;
    await refresh();
    render();
  } catch {
    login();
  }
}
start();