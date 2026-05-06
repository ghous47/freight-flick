console.log("Freight Flick: Content Script Loaded");
const ROW_SELECTORS = window.ROW_SELECTORS;

const LOAD_BOARD_DOMAINS = [
    "trucksmarter.com",
    "dat.com",
    "truckstop.com",
    "123loadboard.com",
    "truckerpath.com",
    "convoy.com",
    "uberfreight.com",
    "shipwell.com",
    "relay.amazon.com",
    "nexttrucking.com",
    "chrobinson.com",
    "tql.com",
    "jbhunt.com",
    "rxo.com"
];

const FIELD_SELECTORS = {
    origin: [
        ".origin-class", 
        "[data-testid*='origin']", 
        "[class*='origin']", 
        "[class*='pickup']",
        "td:nth-child(2)", 
        "[data-field='origin']"
    ],
    destination: [
        ".dest-class", 
        "[data-testid*='destination']", 
        "[class*='dest']", 
        "[class*='delivery']",
        "td:nth-child(3)", 
        "[data-field='destination']"
    ],
    rate: [
        ".rate-class", 
        "[data-testid*='rate']", 
        "[class*='rate']", 
        "[class*='price']", 
        "td.price", 
        "td:nth-child(6)"
    ],
    phone: [
        ".phone-class", 
        "a[href^='tel:']", 
        "[data-testid*='phone']", 
        "[class*='phone']", 
        "td.phone"
    ],
    truckType: [
        ".truck-type-class", 
        "[data-testid*='equipment']", 
        "[class*='equipment']", 
        "[class*='truck']", 
        "td:nth-child(4)"
    ],
    distance: [
        ".distance-class", 
        "[data-testid*='distance']", 
        "[class*='distance']", 
        "[class*='mile']", 
        "td:nth-child(5)"
    ],
    weight: [
        ".weight-class", 
        "[data-testid*='weight']", 
        "[class*='lbs']", 
        "[class*='weight']"
    ]
};

function normalizeText(value) {
    return (value || "").replace(/\s+/g, " ").trim();
}

function getFirstText(root, selectors) {
    for (const selector of selectors) {
        const node = root.querySelector(selector);
        const text = normalizeText(node ? node.innerText || node.textContent : "");
        if (text) return text;
    }
    return "";
}

function extractNumber(text) {
    const normalized = normalizeText(text).replace(/,/g, "");
    const match = normalized.match(/-?\d+(?:\.\d+)?/);
    return match ? parseFloat(match[0]) : 0;
}

function extractRate(text) {
    const normalized = normalizeText(text).replace(/,/g, "");
    // Priority 1: Match currency symbols explicitly
    const currencyMatch = normalized.match(/\$\s*([0-9]+(?:\.[0-9]+)?)/);
    if (currencyMatch) return parseFloat(currencyMatch[1]);
    
    // Priority 2: Look for typical rate numbers (high numbers, often last in row)
    return extractNumber(normalized);
}

function extractDistance(text) {
    const normalized = normalizeText(text).replace(/,/g, "");
    
    // Priority 1: Look for explicit "mi" or "miles" suffix
    const milesMatch = normalized.match(/\b([0-9]+(?:\.[0-9]+)?)\s*(mi|miles)\b/i);
    if (milesMatch) return parseFloat(milesMatch[1]);
    
    // Priority 2: Ignore anything with a $ sign (that's a rate, not distance)
    if (normalized.includes("$")) return 0;
    
    // Priority 3: Look for trip length markers like "Trip: 450"
    const tripMatch = normalized.match(/(?:trip|dist|len)\s*[:\-]?\s*(\d+)/i);
    if (tripMatch) return parseFloat(tripMatch[1]);

    return extractNumber(normalized);
}

function extractPhone(text) {
    const normalized = normalizeText(text);
    const match = normalized.match(/(\+?1[\s.-]?)?(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/);
    return match ? normalizeText(match[0]) : "555-000-0000";
}

function normalizeTruckType(text) {
    const value = normalizeText(text).toLowerCase();
    if (value.includes("reefer") || value.includes("refer")) return "Reefer";
    if (value.includes("flatbed") || value.includes("flat bed")) return "Flatbed";
    if (value.includes("van") || value.includes("dry")) return "Dry Van";
    return "Dry Van";
}

function inferLane(text) {
    const norm = normalizeText(text);
    // Handle modern separators like arrows and bars
    const laneMatch = norm.match(/(.+?)\s(?:to|->|\u2192|↓|⬇|\|)\s(.+?)(?:\s{2,}|$)/i);
    if (laneMatch) {
        return {
            origin: normalizeText(laneMatch[1]),
            destination: normalizeText(laneMatch[2])
        };
    }
    
    // Fallback: look for two City, ST patterns (e.g. Houston, TX)
    const cityStateMatches = [...norm.matchAll(/([A-Z][a-z\s]+,\s*[A-Z]{2})\b/g)];
    if (cityStateMatches.length >= 2) {
        return {
            origin: cityStateMatches[0][1],
            destination: cityStateMatches[1][1]
        };
    }
    
    return { origin: "", destination: "" };
}

function looksLikeLoadRow(element) {
    const text = normalizeText(element.innerText || "");
    if (!text || text.length < 25) return false;
    
    const hasMoney = /\$\s*\d/.test(text);
    const hasLaneHint = /(?:\bto\b|->|\u2192|↓|⬇|\|)/i.test(text);
    const hasTwoCities = (text.match(/,\s*[A-Z]{2}\b/g) || []).length >= 2;
    
    return hasMoney && (hasLaneHint || hasTwoCities);
}

function getLoadElements() {
    const matched = [];
    const seen = new Set();
    const selectors = window.ROW_SELECTORS || ["[data-load-id]", "tr", "li"];

    for (const selector of selectors) {
        document.querySelectorAll(selector).forEach((el) => {
            if (seen.has(el)) return;
            if (!looksLikeLoadRow(el)) return;
            seen.add(el);
            matched.push(el);
        });
    }
    return matched;
}

function buildLoadData(element) {
    const rowText = normalizeText(element.innerText || "");
    const lane = inferLane(rowText);

    const id = element.getAttribute("data-load-id") || element.getAttribute("data-id") || element.id || `${Date.now()}-${Math.random().toString(36).substring(7)}`;

    // 1. Get Origin/Dest (Prioritize specific fields, then inferred lane)
    const origin = getFirstText(element, FIELD_SELECTORS.origin) || lane.origin || "Unknown";
    const destination = getFirstText(element, FIELD_SELECTORS.destination) || lane.destination || "Unknown";

    // 2. Get Distance (Strict: try distance field first, then row text)
    const distFieldText = getFirstText(element, FIELD_SELECTORS.distance);
    let distance = extractDistance(distFieldText);
    if (distance === 0) {
        // Only parse row text if the specific field didn't yield a result
        distance = extractDistance(rowText);
    }
    // Prevent the "1.0" fallback if possible, but keep a safety net
    if (distance === 0) distance = 1.0; 

    // 3. Get Rate
    const rate = extractRate(getFirstText(element, FIELD_SELECTORS.rate) || rowText);

    const phone = extractPhone(getFirstText(element, FIELD_SELECTORS.phone) || rowText);
    const truckType = normalizeTruckType(getFirstText(element, FIELD_SELECTORS.truckType) || rowText);
    const weight = extractNumber(getFirstText(element, FIELD_SELECTORS.weight) || rowText.match(/(\d+)\s*lbs/i)?.[1] || "0");

    return { id, origin, destination, rate, truck_type: truckType, phone, distance, weight };
}

function parseLoads() {
    const rows = getLoadElements();
    rows.forEach((element) => {
        try {
            const loadData = buildLoadData(element);
            
            const signature = [loadData.id, loadData.origin, loadData.destination, loadData.rate, loadData.distance].join("|");
            if (element.dataset.flickSignature === signature) return;
            element.dataset.flickSignature = signature;

            chrome.runtime.sendMessage({ action: "EVALUATE_LOAD", data: loadData }, (response) => {
                if (chrome.runtime.lastError) return;
                if (response && response.isMatch) window.highlightLoad(element);
            });

            if (isSupportedLoadBoard()) {
                addBrokerCallButton(element, loadData.phone);
                if (typeof addInsightsToggle === 'function') addInsightsToggle(element, loadData);
            }
        } catch (error) {
            console.error("Freight Flick: Error parsing row", error);
        }
    });
}

function isSupportedLoadBoard() {
    const host = window.location.hostname.toLowerCase();
    return LOAD_BOARD_DOMAINS.some(d => host.endsWith(d));
}

function addBrokerCallButton(element, phone) {
    if (element.querySelector(".flick-call-btn")) return;
    const btn = document.createElement("a");
    btn.href = `tel:${phone}`;
    btn.innerText = "Call Broker";
    btn.className = "flick-call-btn";
    btn.onclick = () => {
        navigator.clipboard.writeText(phone).then(() => {
            const original = btn.innerText;
            btn.innerText = "Copied!";
            setTimeout(() => btn.innerText = original, 2000);
        });
    };
    const actionsWrapper = window.getOrCreateActionsContainer(element);
    actionsWrapper.appendChild(btn);
}

let parseTimer = null;
function scheduleParse() {
    if (parseTimer) clearTimeout(parseTimer);
    parseTimer = setTimeout(parseLoads, 500);
}

const observer = new MutationObserver(scheduleParse);
observer.observe(document.body, { childList: true, subtree: true });
scheduleParse();
window.addEventListener("load", scheduleParse);
