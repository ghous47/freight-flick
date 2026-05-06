/* Handles visual feedback and shared UI components.
*/

window.ROW_SELECTORS = [
    "[data-load-id]",
    ".load-row-class",
    "tr[class*='load']",
    "div[class*='load-row']",
    "div[class*='loadCard']",
    "article[class*='load']",
    "div[role='row']",
    "tr.MuiTableRow-root",
    "tr.MuiTableRow-hover",
    "tr",
    ".ReactVirtualized__Table__row",
    "div[class*='routeRow']",
    "div[data-testid*='row']",
    "li",
    "div[class*='card' i]",
    "div[class*='item' i]",
    "a[href*='/loads/']",
    "[data-testid*='load']"
];

window.getOrCreateActionsContainer = function (element) {
    let container = element.querySelector(".flick-actions-container");
    if (!container) {
        container = document.createElement("div");
        container.className = "flick-actions-container";
        element.appendChild(container);
    }
    return container;
};

window.highlightLoad = function (element) {
    if (!element) return;

    console.log("Freight Flick: Applying highlight to row", element);

    // Force the class addition
    element.classList.add("flick-matched-load");

    // Add indicator badge at the start of the row
    if (!element.querySelector(".flick-match-badge")) {
        const badge = document.createElement("div");
        badge.className = "flick-match-badge";
        badge.innerText = "MATCH";
        element.prepend(badge);
        console.log("Freight Flick: Badge injected");
    }
};
