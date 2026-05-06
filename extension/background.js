chrome.runtime.onInstalled.addListener(() => {
    console.log("Freight Flick Extension Installed.");
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'EVALUATE_LOAD') {
        
        // Get the auth token first
        chrome.storage.local.get(['ff_token'], (data) => {
            const token = data.ff_token;
            if (!token) {
                // Cannot evaluate without login
                sendResponse({ isMatch: false, error: "Not logged in" });
                return;
            }

            // Send load data to backend API to evaluate
            fetch('http://127.0.0.1:8000/api/evaluate-load', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(message.data)
            })
            .then(response => {
                if(response.status === 401) {
                    throw new Error("Unauthorized");
                }
                return response.json();
            })
            .then(data => {
                sendResponse(data);
                
                // If it's a match, trigger a desktop notification
                if (data.isMatch) {
                    chrome.notifications.create({
                        type: 'basic',
                        iconUrl: 'icon.png', // Placeholder icon
                        title: 'New High-Paying Load!',
                        message: `${message.data.origin} to ${message.data.destination} for $${message.data.rate}`
                    });
                }
            })
            .catch(err => {
                console.error("Backend request failed", err);
                sendResponse({ isMatch: false, error: err.toString() });
            });
        });

        // Return true to indicate we will send a response asynchronously
        return true;
    }

    if (message.action === 'FETCH_INSIGHTS') {
        chrome.storage.local.get(['ff_token'], (data) => {
            const token = data.ff_token;
            if (!token) {
                sendResponse({ error: "Please log in to see insights." });
                return;
            }

            console.log("Fetching insights for:", message.data.origin, "to", message.data.destination);
            
            // Mocking deadhead for now
            const mockDeadhead = Math.floor(Math.random() * 80);

            fetch('http://127.0.0.1:8000/api/load-insights', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    origin: message.data.origin || "Unknown",
                    destination: message.data.destination || "Unknown",
                    rate: parseFloat(message.data.rate) || 0,
                    distance: parseFloat(message.data.distance) || 1,
                    truck_type: message.data.truck_type || "Dry Van",
                    weight: parseFloat(message.data.weight) || 0,
                    deadhead: mockDeadhead,
                    fuel_rate: 4.25 
                })
            })
            .then(async response => {
                console.log("Insights Response Status:", response.status);
                if (!response.ok) {
                    let errorText = await response.text();
                    console.error("Insights Backend Error:", errorText);
                    throw new Error(`HTTP ${response.status} - ${errorText}`);
                }
                return response.json();
            })
            .then(data => {
                console.log("Insights data received:", data);
                sendResponse(data);
            })
            .catch(err => {
                console.error("Insights Fetch Failed:", err);
                sendResponse({ error: `Could not load insights. (${err.message})` });
            });
        });
        
        return true;
    }
});
