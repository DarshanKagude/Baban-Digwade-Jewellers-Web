// ═══════════════════════════════════════════════════════════════════
//  GOLD RATE CALCULATION — single source of truth
//  The admin only enters the 24K rate. 22K, 20K and 18K are always
//  derived from it with the fixed purity factors below, so every page
//  (live data, localStorage cache and Firebase snapshots) shows the
//  same numbers. database.rules.json enforces the same relationship
//  on the server, so an inconsistent record can never be stored.
// ═══════════════════════════════════════════════════════════════════

const GOLD_PURITY_FACTORS = Object.freeze({
    gold22k: 0.92,
    gold20k: 0.84,
    gold18k: 0.76
});

// Sanity bounds for the 24K rate (₹ per 10g)
const GOLD_RATE_LIMITS = Object.freeze({ min: 100, max: 1000000 });

// Gold rates are stored to paise precision so decimal market quotes remain
// consistent between the admin preview, Firebase and public rate displays.
function isValidGold24k(value) {
    const rate = Number(value);
    const rateInPaise = rate * 100;
    return Number.isFinite(rate) &&
        Math.abs(rateInPaise - Math.round(rateInPaise)) < 0.000001 &&
        rate >= GOLD_RATE_LIMITS.min &&
        rate <= GOLD_RATE_LIMITS.max;
}

// Returns { gold24k, gold22k, gold20k, gold18k } or null for an invalid 24K rate
function calculateGoldRates(gold24k) {
    const base = Number(gold24k);
    if (!isValidGold24k(base)) return null;

    const baseInPaise = Math.round(base * 100);
    const deriveRate = (factor) => Math.round(baseInPaise * factor) / 100;

    return {
        gold24k: base,
        gold22k: deriveRate(GOLD_PURITY_FACTORS.gold22k),
        gold20k: deriveRate(GOLD_PURITY_FACTORS.gold20k),
        gold18k: deriveRate(GOLD_PURITY_FACTORS.gold18k)
    };
}

// Re-derives the three lower purities from prices.gold24k.
// If the 24K rate is missing/invalid the last known values are kept,
// so an offline cache never loses the rates completely.
function applyGoldRates(prices) {
    if (!prices || typeof prices !== 'object') return prices;

    const derived = calculateGoldRates(prices.gold24k);
    if (!derived) return prices;

    return { ...prices, ...derived };
}

function formatPrice(value) {
    if (value === null || value === undefined || value === '') return '—';
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '—';
    return '₹' + Math.ceil(amount).toLocaleString('en-IN');
}

// Useful for non-module scripts and debugging
window.BDJRateCalc = {
    GOLD_PURITY_FACTORS,
    GOLD_RATE_LIMITS,
    isValidGold24k,
    calculateGoldRates,
    applyGoldRates,
    formatPrice
};

export { GOLD_PURITY_FACTORS, GOLD_RATE_LIMITS, isValidGold24k, calculateGoldRates, applyGoldRates, formatPrice };
