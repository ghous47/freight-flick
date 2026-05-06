/**
 * Freight Flick — Admin Panel JS
 */

const API = 'http://127.0.0.1:8000/api';
let token = null;
let allUsers = [];
let allLoads = [];

// ── Boot ───────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    // Check if already logged in via storage
    if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.get(['ff_token'], (data) => {
            if (data.ff_token) verifyAndLogin(data.ff_token);
        });
    }

    document.getElementById('adminPassword').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doLogin();
    });
    document.getElementById('loginBtn').addEventListener('click', doLogin);
});

async function verifyAndLogin(savedToken) {
    try {
        const res = await apiFetch('/admin/stats', 'GET', null, savedToken);
        if (res.ok) {
            token = savedToken;
            enterPanel();
        }
    } catch (_) { /* token invalid — show login */ }
}

// ── Auth ───────────────────────────────────────────────────────────────────

async function doLogin() {
    const email    = document.getElementById('adminEmail').value.trim();
    const password = document.getElementById('adminPassword').value;
    const errEl    = document.getElementById('loginError');
    const btn      = document.getElementById('loginBtn');

    if (!email || !password) { showLoginError('Email and password are required.'); return; }

    btn.textContent = 'Signing in…';
    btn.disabled = true;
    errEl.classList.add('hidden');

    try {
        const params = new URLSearchParams({ username: email, password });
        const res = await fetch(`${API}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params
        });

        if (!res.ok) throw new Error('Invalid email or password.');
        const data = await res.json();

        // Verify admin access
        const check = await apiFetch('/admin/stats', 'GET', null, data.access_token);
        if (check.status === 403) throw new Error('This account does not have admin privileges.');
        if (!check.ok) throw new Error('Could not verify admin access.');

        token = data.access_token;
        if (typeof chrome !== 'undefined' && chrome.storage) {
            chrome.storage.local.set({ ff_token: token });
        }
        enterPanel();

    } catch (err) {
        showLoginError(err.message || 'Login failed. Check backend is running.');
    } finally {
        btn.textContent = 'Sign In to Admin Panel';
        btn.disabled = false;
    }
}

function enterPanel() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('adminPanel').classList.remove('hidden');

    // Show admin email
    try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        document.getElementById('adminEmailDisplay').textContent = payload.sub || 'Admin';
    } catch(_) {}

    loadStats();
    loadUsers();
    loadLoads();
}

function logout() {
    token = null;
    allUsers = [];
    allLoads = [];
    if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.remove('ff_token');
    }
    document.getElementById('adminPanel').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('adminEmail').value = '';
    document.getElementById('adminPassword').value = '';
}

// ── Navigation ─────────────────────────────────────────────────────────────

function showSection(name, btn) {
    document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    document.getElementById('section-' + name).classList.remove('hidden');
    btn.classList.add('active');
}

// ── API Helper ─────────────────────────────────────────────────────────────

async function apiFetch(path, method = 'GET', body = null, overrideToken = null) {
    const headers = {
        'Authorization': 'Bearer ' + (overrideToken || token)
    };
    if (body) headers['Content-Type'] = 'application/json';

    const opts = { method, headers };
    if (body) opts.body = JSON.stringify(body);

    return fetch(`${API}${path}`, opts);
}

async function apiJSON(path, method = 'GET', body = null) {
    const res = await apiFetch(path, method, body);
    if (res.status === 401) { logout(); return null; }
    return res.json();
}

// ── Stats ──────────────────────────────────────────────────────────────────

async function loadStats() {
    const data = await apiJSON('/admin/stats');
    if (!data) return;

    document.getElementById('statsGrid').innerHTML = `
        <div class="stat-card">
            <div class="stat-label">Total Users</div>
            <div class="stat-value accent">${data.total_users}</div>
            <div class="stat-sub">Registered accounts</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Total Loads</div>
            <div class="stat-value">${data.total_loads}</div>
            <div class="stat-sub">Saved across all users</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Matched Loads</div>
            <div class="stat-value success">${data.total_matched}</div>
            <div class="stat-sub">Rate > $0</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Avg Load Rate</div>
            <div class="stat-value warning">$${data.avg_rate.toLocaleString()}</div>
            <div class="stat-sub">Across all saved loads</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Avg Rate / Mile</div>
            <div class="stat-value">${data.avg_rpm > 0 ? '$' + data.avg_rpm.toFixed(2) : '—'}</div>
            <div class="stat-sub">Platform average RPM</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Last Activity</div>
            <div class="stat-value" style="font-size:16px;letter-spacing:0">${data.last_activity ? timeAgo(data.last_activity) : '—'}</div>
            <div class="stat-sub">Most recent load scraped</div>
        </div>
    `;

    // Fill recent mini-lists
    renderRecentUsers();
    renderRecentLoads();
}

function renderRecentUsers() {
    const el = document.getElementById('recentUsers');
    if (!allUsers.length) { el.innerHTML = '<div class="mini-item"><span class="mini-item-meta">No users yet</span></div>'; return; }
    el.innerHTML = allUsers.slice(0, 5).map(u => `
        <div class="mini-item">
            <span class="mini-item-label">${u.email}</span>
            <span class="mini-item-meta">${u.load_count} loads</span>
        </div>
    `).join('');
}

function renderRecentLoads() {
    const el = document.getElementById('recentLoads');
    if (!allLoads.length) { el.innerHTML = '<div class="mini-item"><span class="mini-item-meta">No loads yet</span></div>'; return; }
    el.innerHTML = allLoads.slice(0, 5).map(l => `
        <div class="mini-item">
            <span class="mini-item-label">${l.origin || '?'} → ${l.destination || '?'}</span>
            <span class="mini-item-meta">${l.rate ? '$' + l.rate.toFixed(0) : '—'}</span>
        </div>
    `).join('');
}

// ── Users ──────────────────────────────────────────────────────────────────

async function loadUsers() {
    const data = await apiJSON('/admin/users');
    if (!data) return;
    allUsers = data;
    document.getElementById('userCount').textContent = data.length;
    renderUsers(data);
    renderRecentUsers();
}

function renderUsers(users) {
    const tbody = document.getElementById('usersBody');
    if (!users.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="table-msg">No users found.</td></tr>';
        return;
    }
    tbody.innerHTML = users.map(u => {
        const role = u.is_admin
            ? '<span class="pill pill-admin">Admin</span>'
            : '<span class="pill pill-user">User</span>';
        const rpm = u.min_rate_per_mile ? '$' + parseFloat(u.min_rate_per_mile).toFixed(2) : '—';
        return `
        <tr>
            <td><span style="color:var(--text-dim)">#${u.id}</span></td>
            <td>${escHtml(u.email)}</td>
            <td>${role}</td>
            <td>${u.truck_type || '—'}</td>
            <td>${rpm}</td>
            <td><span class="pill pill-neutral">${u.load_count}</span></td>
            <td>${fmtDate(u.created_at)}</td>
            <td style="display:flex;gap:6px;align-items:center;">
                <button class="btn-icon promote" title="${u.is_admin ? 'Remove Admin' : 'Make Admin'}"
                    onclick="confirmToggleAdmin(${u.id}, '${escHtml(u.email)}', ${u.is_admin})">
                    ${u.is_admin ? '★' : '☆'}
                </button>
                <button class="btn-icon" title="Delete User"
                    onclick="confirmDeleteUser(${u.id}, '${escHtml(u.email)}')">
                    🗑
                </button>
            </td>
        </tr>`;
    }).join('');
}

function filterUsers() {
    const q = document.getElementById('userSearch').value.toLowerCase();
    renderUsers(allUsers.filter(u => u.email.toLowerCase().includes(q)));
}

async function deleteUser(userId) {
    const data = await apiJSON(`/admin/users/${userId}`, 'DELETE');
    if (data && data.status === 'deleted') {
        toast('User deleted successfully', 'success');
        loadUsers();
        loadStats();
    } else {
        toast('Failed to delete user', 'error');
    }
}

async function toggleAdmin(userId) {
    const data = await apiJSON(`/admin/users/${userId}/toggle-admin`, 'POST');
    if (data && data.status === 'updated') {
        toast(data.is_admin ? 'User promoted to Admin' : 'Admin rights removed', 'success');
        loadUsers();
    } else {
        toast('Failed to update role', 'error');
    }
}

// ── Loads ──────────────────────────────────────────────────────────────────

async function loadLoads() {
    const data = await apiJSON('/admin/loads');
    if (!data) return;
    allLoads = data;
    document.getElementById('loadCount').textContent = data.length;
    renderLoads(data);
    renderRecentLoads();
}

function renderLoads(loads) {
    const tbody = document.getElementById('loadsBody');
    if (!loads.length) {
        tbody.innerHTML = '<tr><td colspan="10" class="table-msg">No loads found.</td></tr>';
        return;
    }
    tbody.innerHTML = loads.map(l => {
        const rpm = (l.rate && l.distance > 0) ? '$' + (l.rate / l.distance).toFixed(2) : '—';
        const rpmClass = parseFloat(rpm) >= 2.5 ? 'pill-good' : 'pill-neutral';
        return `
        <tr>
            <td><span style="color:var(--text-dim)">#${l.id}</span></td>
            <td style="color:var(--text-dim);font-size:12px">${escHtml(l.user_email || '—')}</td>
            <td>${escHtml(l.origin || '—')}</td>
            <td>${escHtml(l.destination || '—')}</td>
            <td>${l.truck_type || '—'}</td>
            <td>${l.distance ? l.distance.toFixed(0) + ' mi' : '—'}</td>
            <td>${l.rate ? '$' + l.rate.toFixed(0) : '—'}</td>
            <td><span class="pill ${rpmClass}">${rpm}</span></td>
            <td>${fmtDate(l.scraped_at)}</td>
            <td>
                <button class="btn-icon" title="Delete Load"
                    onclick="confirmDeleteLoad(${l.id}, '${escHtml((l.origin||'') + ' → ' + (l.destination||''))}')">
                    🗑
                </button>
            </td>
        </tr>`;
    }).join('');
}

function filterLoads() {
    const q = document.getElementById('loadSearch').value.toLowerCase();
    renderLoads(allLoads.filter(l =>
        (l.origin || '').toLowerCase().includes(q) ||
        (l.destination || '').toLowerCase().includes(q) ||
        (l.user_email || '').toLowerCase().includes(q)
    ));
}

async function deleteLoad(loadId) {
    const data = await apiJSON(`/admin/loads/${loadId}`, 'DELETE');
    if (data && data.status === 'deleted') {
        toast('Load deleted', 'success');
        loadLoads();
        loadStats();
    } else {
        toast('Failed to delete load', 'error');
    }
}

// ── Confirm Modal ──────────────────────────────────────────────────────────

let pendingAction = null;

function openModal(title, body, onConfirm) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').textContent  = body;
    pendingAction = onConfirm;
    document.getElementById('modalConfirmBtn').onclick = () => { closeModal(); onConfirm(); };
    document.getElementById('modal').classList.remove('hidden');
}

function closeModal() {
    document.getElementById('modal').classList.add('hidden');
    pendingAction = null;
}

function confirmDeleteUser(id, email) {
    openModal(
        'Delete User',
        `Are you sure you want to permanently delete "${email}"? This will also delete all their saved loads.`,
        () => deleteUser(id)
    );
}

function confirmDeleteLoad(id, label) {
    openModal(
        'Delete Load',
        `Delete load "${label}" (#${id})? This action cannot be undone.`,
        () => deleteLoad(id)
    );
}

function confirmToggleAdmin(id, email, isAdmin) {
    const action = isAdmin ? 'Remove admin rights from' : 'Promote to Admin';
    openModal(
        `${action}`,
        `${action} "${email}"?`,
        () => toggleAdmin(id)
    );
}

// Close modal on backdrop click
document.addEventListener('click', (e) => {
    if (e.target.id === 'modal') closeModal();
});

// ── Toast ──────────────────────────────────────────────────────────────────

let toastTimer = null;
function toast(msg, type = 'success') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = `toast toast-${type}`;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
}

// ── Helpers ────────────────────────────────────────────────────────────────

function showLoginError(msg) {
    const el = document.getElementById('loginError');
    el.textContent = msg;
    el.classList.remove('hidden');
}

function fmtDate(ts) {
    if (!ts) return '—';
    try {
        const d = new Date(ts.includes('T') ? ts : ts + 'Z');
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch { return ts; }
}

function timeAgo(ts) {
    try {
        const d = new Date(ts.includes('T') ? ts : ts + 'Z');
        const diff = (Date.now() - d) / 1000;
        if (diff < 60)   return 'Just now';
        if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
        if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
        return Math.floor(diff / 86400) + 'd ago';
    } catch { return ts; }
}

function escHtml(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
