const API_BASE = 'http://127.0.0.1:8000/api';

document.addEventListener('DOMContentLoaded', () => {
    const userInfo = document.getElementById('userInfo');
    const loadsBody = document.getElementById('loadsBody');

    chrome.storage.local.get(['ff_token'], async (data) => {
        const token = data.ff_token;
        if (!token) {
            userInfo.innerHTML = "Not logged in.";
            loadsBody.innerHTML = '<tr><td colspan="8" class="message">Please log in from the extension popup.</td></tr>';
            return;
        }

        userInfo.innerHTML = "Authenticated";

        try {
            const res = await fetch(`${API_BASE}/loads`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!res.ok) {
                throw new Error("Failed to fetch loads.");
            }

            const loads = await res.json();
            
            if (loads.length === 0) {
                loadsBody.innerHTML = '<tr><td colspan="8" class="message">No matched loads saved yet.</td></tr>';
                return;
            }

            loadsBody.innerHTML = '';
            loads.forEach(load => {
                const date = new Date(load.scraped_at).toLocaleString();
                const ratePerMile = load.distance > 0 ? (load.rate / load.distance).toFixed(2) : load.rate.toFixed(2);
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${date}</td>
                    <td>${load.origin}</td>
                    <td>${load.destination}</td>
                    <td>${load.truck_type}</td>
                    <td>${load.distance} mi</td>
                    <td>$${load.rate.toFixed(2)}</td>
                    <td>$${ratePerMile}/mi</td>
                    <td><a href="tel:${load.broker_phone}" class="btn-call">Call</a></td>
                `;
                loadsBody.appendChild(tr);
            });

        } catch (err) {
            loadsBody.innerHTML = `<tr><td colspan="8" class="message" style="color:red;">Error: ${err.message}</td></tr>`;
        }
    });
});
