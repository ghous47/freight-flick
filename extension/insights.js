/**
 * Freight Flick: Insights & Negotiation Module
 * Handles the display of market rates and negotiation advice.
 */


async function fetchLoadInsights(loadData) {
    return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ action: 'FETCH_INSIGHTS', data: loadData }, (response) => {
            if (chrome.runtime.lastError) {
                console.error("Insights Message Error:", chrome.runtime.lastError);
                resolve({ error: `Message Error: ${chrome.runtime.lastError.message || 'Unknown'}` });
            } else if (!response) {
                resolve({ error: "No response from background script. Ensure extension is reloaded." });
            } else {
                resolve(response);
            }
        });
    });
}

function addInsightsToggle(element, loadData) {
    if (element.querySelector(".flick-insights-container")) return;

    const container = document.createElement("div");
    container.className = "flick-insights-container";

    const toggleBtn = document.createElement("button");
    toggleBtn.innerText = "💡 Insights";
    toggleBtn.className = "flick-insights-toggle";
    
    const panel = document.createElement("div");
    panel.className = "flick-insights-panel flick-hidden";
    panel.innerHTML = `<div class="flick-loader">Analyzing market...</div>`;

    toggleBtn.onclick = async (e) => {
        e.stopPropagation();
        const isHidden = panel.classList.contains("flick-hidden");
        
        // Hide all other panels and reset their row z-index
        document.querySelectorAll(".flick-insights-panel").forEach(p => {
            if (p !== panel) {
                p.classList.add("flick-hidden");
                const row = p.closest(".flick-matched-load") || (typeof window.ROW_SELECTORS !== 'undefined' ? p.closest(window.ROW_SELECTORS.join(",")) : null);
                if (row) row.classList.remove("flick-row-active");
            }
        });

        panel.classList.toggle("flick-hidden");
        
        // Toggle the active row elevation
        if (!panel.classList.contains("flick-hidden")) {
            element.classList.add("flick-row-active");
        } else {
            element.classList.remove("flick-row-active");
        }

        if (panel.classList.contains("flick-hidden")) return; 

        // Fetch insights if just opened
        panel.innerHTML = `<div class="flick-loader">Analyzing market...</div>`;
        const insights = await fetchLoadInsights(loadData);
        renderInsightsContent(panel, insights);
    };

    // Close button listener (using event delegation on the panel)
    panel.onclick = (e) => {
        if (e.target.classList.contains("flick-close-btn")) {
            e.stopPropagation();
            panel.classList.add("flick-hidden");
            element.classList.remove("flick-row-active");
        }
    };

    container.appendChild(toggleBtn);
    container.appendChild(panel);
    
    const actionsWrapper = window.getOrCreateActionsContainer(element);
    actionsWrapper.appendChild(container);
}

function renderInsightsContent(panel, data) {
    if (!data.tips || !Array.isArray(data.tips)) {
        panel.innerHTML = `<div class="flick-error">Invalid insights data received from server.</div>`;
        return;
    }

    const tipsHtml = data.tips.map(tip => `<li>${tip}</li>`).join("");
    
    panel.innerHTML = `
        <div class="flick-insights-header">
            <strong>Market Insight</strong>
            <div style="display: flex; align-items: center; gap: 10px;">
                <span class="flick-market-rate">Avg: $${data.market_rate_per_mile}/mi</span>
                <span class="flick-close-btn">&times;</span>
            </div>
        </div>
        <div class="flick-insights-body">
            <ul class="flick-tips-list">
                ${tipsHtml}
            </ul>
        </div>
        <div class="flick-insights-footer">
            Smart Negotiation Tool
        </div>
    `;
}
