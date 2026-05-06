const API_BASE = 'http://127.0.0.1:8000/api';

document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const authSection = document.getElementById('authSection');
    const mainSection = document.getElementById('mainSection');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    const btnShowRegister = document.getElementById('showRegister');
    const btnShowLogin = document.getElementById('showLogin');
    
    const btnDoLogin = document.getElementById('btnDoLogin');
    const btnDoRegister = document.getElementById('btnDoRegister');
    const logoutBtn = document.getElementById('logoutBtn');
    
    const minRateInput = document.getElementById('minRate');
    const truckTypeSelect = document.getElementById('truckType');
    const saveBtn = document.getElementById('saveBtn');
    const openDashboardBtn = document.getElementById('openDashboardBtn');
    const statusMessage = document.getElementById('statusMessage');

    // State check
    chrome.storage.local.get(['ff_token'], (result) => {
        if (result.ff_token) {
            showMainSection(result.ff_token);
        } else {
            authSection.classList.remove('hidden');
        }
    });

    // Toggle Forms
    btnShowRegister.addEventListener('click', () => {
        loginForm.classList.add('hidden');
        registerForm.classList.remove('hidden');
        clearStatus();
    });

    btnShowLogin.addEventListener('click', () => {
        registerForm.classList.add('hidden');
        loginForm.classList.remove('hidden');
        clearStatus();
    });

    // Login
    btnDoLogin.addEventListener('click', async () => {
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;
        if(!email || !password) return showStatus("Email and Password required", "red");

        try {
            const formData = new URLSearchParams();
            formData.append('username', email); // OAuth2 expects 'username'
            formData.append('password', password);

            const res = await fetch(`${API_BASE}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: formData
            });

            if(!res.ok) throw new Error("Invalid credentials");
            const data = await res.json();
            
            chrome.storage.local.set({ ff_token: data.access_token });
            showStatus("Logged in successfully", "green");
            showMainSection(data.access_token);
        } catch (err) {
            showStatus(err.message, "red");
        }
    });

    // Register
    btnDoRegister.addEventListener('click', async () => {
        const email = document.getElementById('regEmail').value;
        const password = document.getElementById('regPassword').value;
        if(!email || !password) return showStatus("Email and Password required", "red");

        try {
            const res = await fetch(`${API_BASE}/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });

            if(!res.ok) {
                const errData = await res.json();
                throw new Error(errData.detail || "Registration failed");
            }
            const data = await res.json();
            
            chrome.storage.local.set({ ff_token: data.access_token });
            showStatus("Registered successfully", "green");
            showMainSection(data.access_token);
        } catch (err) {
            showStatus(err.message, "red");
        }
    });

    // Logout
    logoutBtn.addEventListener('click', () => {
        chrome.storage.local.remove('ff_token');
        mainSection.classList.add('hidden');
        logoutBtn.classList.add('hidden');
        authSection.classList.remove('hidden');
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
        document.getElementById('loginEmail').value = '';
        document.getElementById('loginPassword').value = '';
        showStatus("Logged out", "green");
    });

    // Load Preferences
    async function loadPreferences(token) {
        try {
            const res = await fetch(`${API_BASE}/preferences`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if(res.ok) {
                const prefs = await res.json();
                if(prefs.min_rate_per_mile) minRateInput.value = prefs.min_rate_per_mile;
                if(prefs.truck_type) truckTypeSelect.value = prefs.truck_type;
            } else if (res.status === 401) {
                logoutBtn.click(); // Token expired
            }
        } catch (err) {
            console.error("Failed to load preferences", err);
        }
    }

    // Save Preferences
    saveBtn.addEventListener('click', async () => {
        const minRate = parseFloat(minRateInput.value) || 0;
        const truckType = truckTypeSelect.value;
        
        chrome.storage.local.get(['ff_token'], async (result) => {
            if(!result.ff_token) return;
            try {
                const res = await fetch(`${API_BASE}/preferences`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${result.ff_token}`
                    },
                    body: JSON.stringify({
                        min_rate_per_mile: minRate,
                        truck_type: truckType
                    })
                });

                if(res.ok) {
                    showStatus("Preferences saved!", "green");
                } else {
                    throw new Error("Failed to save");
                }
            } catch (err) {
                showStatus(err.message, "red");
            }
        });
    });

    // Open Dashboard
    openDashboardBtn.addEventListener('click', () => {
        chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
    });

    // Helpers
    function showMainSection(token) {
        authSection.classList.add('hidden');
        mainSection.classList.remove('hidden');
        logoutBtn.classList.remove('hidden');
        loadPreferences(token);
    }

    function showStatus(msg, color) {
        statusMessage.textContent = msg;
        statusMessage.style.color = color;
        setTimeout(clearStatus, 3000);
    }

    function clearStatus() {
        statusMessage.textContent = "";
    }
});
