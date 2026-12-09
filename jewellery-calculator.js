import { db, ref, onValue } from './firebase-config.js';

const form = document.getElementById('jewellery-calculator-form');
const categoryInput = document.getElementById('jewellery-category');
const purityInput = document.getElementById('jewellery-purity');
const weightInput = document.getElementById('jewellery-weight');
const methodInput = document.getElementById('making-method');
const chargeInput = document.getElementById('making-charge');
const chargeLabel = document.getElementById('making-charge-label');
const message = document.getElementById('jewellery-calculator-message');
const printEstimate = document.getElementById('jewellery-estimate-print');
const summaryElements = {
    category: document.getElementById('estimate-category'),
    purity: document.getElementById('estimate-purity'),
    weight: document.getElementById('estimate-weight'),
    rate: document.getElementById('estimate-rate'),
    making: document.getElementById('estimate-making'),
    subtotal: document.getElementById('estimate-subtotal'),
    gst: document.getElementById('estimate-gst'),
    final: document.getElementById('estimate-final'),
    lastUpdated: document.getElementById('estimate-last-updated')
};

const defaultSettings = {
    available: true,
    makingMethod: 'percentage',
    defaultMakingCharge: 15
};
let calculatorSettings = { ...defaultSettings };
let rates = window.prices || {};
let latestEstimate = null;
let hasReceivedSettings = false;

const rateKeys = {
    24: 'gold24k',
    22: 'gold22k',
    20: 'gold20k',
    18: 'gold18k'
};

function money(value) {
    return `₹${Number(value).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function safeText(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function setSummaryToEmpty() {
    [
        summaryElements.weight,
        summaryElements.making,
        summaryElements.subtotal,
        summaryElements.gst,
        summaryElements.final
    ].forEach((element) => {
        element.textContent = '—';
    });
    latestEstimate = null;
    printEstimate.replaceChildren();
}

function getRatePerGram(purity) {
    const ratePerTenGrams = Number(rates[rateKeys[purity]]);
    if (!Number.isFinite(ratePerTenGrams) || ratePerTenGrams <= 0) return null;
    return ratePerTenGrams / 10;
}

function updateChargeLabel() {
    const labels = {
        percentage: 'Making Charge (%)',
        perGram: 'Making Charge per Gram (₹)',
        fixed: 'Fixed Making Charge (₹)'
    };
    chargeLabel.textContent = labels[methodInput.value] || labels.percentage;
}

function getEstimate() {
    const category = categoryInput.value;
    const purity = Number(purityInput.value);
    const weightText = weightInput.value.trim();
    const chargeText = chargeInput.value.trim();
    const weight = Number(weightText);
    const charge = Number(chargeText);

    if (!category || !rateKeys[purity]) return { error: 'Select a jewellery category and valid gold purity.' };
    if (!weightText || !Number.isFinite(weight) || weight <= 0) {
        return { error: weightText ? 'Gold weight must be greater than zero.' : '' };
    }
    if (!chargeText || !Number.isFinite(charge) || charge < 0) {
        return { error: chargeText ? 'Making charges cannot be negative.' : '' };
    }
    if (!['percentage', 'perGram', 'fixed'].includes(methodInput.value)) {
        return { error: 'Select a valid making charge method.' };
    }
    if (!Number.isSafeInteger(Math.round(weight * 1000)) || !Number.isSafeInteger(Math.round(charge * 100))) {
        return { error: 'Enter a smaller weight or making charge amount.' };
    }

    const ratePerGram = getRatePerGram(purity);
    if (ratePerGram === null) return { error: 'The selected gold rate is currently unavailable. Please try again later.' };

    const jewelleryPriceCents = Math.round(weight * ratePerGram * 100 + Number.EPSILON);
    if (!Number.isSafeInteger(jewelleryPriceCents)) {
        return { error: 'The entered weight is too large to calculate safely.' };
    }

    let makingChargesCents;
    if (methodInput.value === 'percentage') {
        makingChargesCents = Math.round(jewelleryPriceCents * charge / 100 + Number.EPSILON);
    } else if (methodInput.value === 'perGram') {
        makingChargesCents = Math.round(weight * charge * 100 + Number.EPSILON);
    } else {
        makingChargesCents = Math.round(charge * 100 + Number.EPSILON);
    }
    const subtotalCents = jewelleryPriceCents + makingChargesCents;
    const gstCents = Math.round(subtotalCents * 3 / 100);
    const finalCents = subtotalCents + gstCents;
    if (![makingChargesCents, subtotalCents, gstCents, finalCents].every(Number.isSafeInteger)) {
        return { error: 'The entered making charge is too large to calculate safely.' };
    }

    return {
        category,
        purity,
        weight,
        ratePerGram,
        makingCharges: makingChargesCents / 100,
        subtotal: subtotalCents / 100,
        gst: gstCents / 100,
        finalPrice: finalCents / 100,
        method: methodInput.value,
        charge
    };
}

function makeBreakdownText(estimate) {
    return [
        'Baban Digwade Jewellers — Jewellery Price Estimate',
        'https://bdjewels.co.in/',
        `Jewellery Category: ${estimate.category}`,
        `Gold Purity: ${estimate.purity}K`,
        `Gold Weight: ${estimate.weight.toFixed(3)} g`,
        `Gold Rate per Gram: ${money(estimate.ratePerGram)}`,
        `Making Charges: ${money(estimate.makingCharges)}`,
        `Subtotal: ${money(estimate.subtotal)}`,
        `GST (3%): ${money(estimate.gst)}`,
        `Final Estimated Price: ${money(estimate.finalPrice)}`,
        'Estimate only; the final price may vary with live rates and in-store verification.'
    ].join('\n');
}

function updatePrintEstimate(estimate) {
    const createdAt = new Date().toLocaleString('en-IN');
    const rows = [
        ['Jewellery Category', estimate.category],
        ['Gold Purity', `${estimate.purity}K`],
        ['Gold Weight', `${estimate.weight.toFixed(3)} g`],
        ['Gold Rate per Gram', money(estimate.ratePerGram)],
        ['Making Charges', money(estimate.makingCharges)],
        ['Subtotal', money(estimate.subtotal)],
        ['GST (3%)', money(estimate.gst)],
        ['Final Estimated Price', money(estimate.finalPrice)]
    ];

    printEstimate.innerHTML = `
        <img src="images/BDJ.png" alt="Baban Digwade Jewellers">
        <h1>BABAN DIGWADE JEWELLERS</h1>
        <p>Be Ornated | Since 1983 · Pattan Kodoli, Maharashtra</p>
        <p><strong>Website:</strong> https://bdjewels.co.in/</p>
        <h2>Jewellery Price Estimate</h2>
        <p><strong>Generated:</strong> ${safeText(createdAt)}</p>
        <table>
            <tbody>${rows.map(([label, value]) => `<tr><th>${safeText(label)}</th><td>${safeText(value)}</td></tr>`).join('')}</tbody>
        </table>
        <p><strong>Disclaimer:</strong> This is an indicative estimate based on the displayed BDJ gold rate and the details entered. Final price may vary with live rates and in-store verification.</p>
    `;
}

function renderEstimate() {
    updateChargeLabel();
    summaryElements.category.textContent = categoryInput.value || '—';
    summaryElements.purity.textContent = purityInput.value ? `${purityInput.value}K` : '—';
    summaryElements.lastUpdated.textContent = `Gold rate update time: ${rates.lastUpdate || 'Unavailable'}`;
    const displayedRate = getRatePerGram(Number(purityInput.value));
    summaryElements.rate.textContent = displayedRate === null ? 'Unavailable' : `${money(displayedRate)} / g`;

    if (!calculatorSettings.available) {
        form.hidden = true;
        message.textContent = 'The jewellery price calculator is temporarily unavailable.';
        setSummaryToEmpty();
        return;
    }
    form.hidden = false;

    const result = getEstimate();
    if (result.error) {
        setSummaryToEmpty();
        message.textContent = result.error;
        return;
    }
    if (!result.category) {
        setSummaryToEmpty();
        message.textContent = '';
        return;
    }

    latestEstimate = result;
    message.textContent = '';
    summaryElements.category.textContent = result.category;
    summaryElements.purity.textContent = `${result.purity}K`;
    summaryElements.weight.textContent = `${result.weight.toFixed(3)} g`;
    summaryElements.rate.textContent = `${money(result.ratePerGram)} / g`;
    summaryElements.making.textContent = money(result.makingCharges);
    summaryElements.subtotal.textContent = money(result.subtotal);
    summaryElements.gst.textContent = money(result.gst);
    summaryElements.final.textContent = money(result.finalPrice);
    updatePrintEstimate(result);
}

function showPrintDialog() {
    if (!latestEstimate) {
        message.textContent = 'Enter a valid weight and making charge to create an estimate.';
        return;
    }
    document.body.classList.add('jewellery-estimate-printing');
    window.print();
    document.body.classList.remove('jewellery-estimate-printing');
}

form.addEventListener('input', renderEstimate);
form.addEventListener('change', renderEstimate);
form.addEventListener('submit', (event) => {
    event.preventDefault();
});

document.getElementById('reset-jewellery-calculator').addEventListener('click', () => {
    categoryInput.value = 'Ring';
    purityInput.value = '22';
    weightInput.value = '';
    methodInput.value = calculatorSettings.makingMethod;
    chargeInput.value = calculatorSettings.defaultMakingCharge;
    renderEstimate();
});

document.getElementById('download-jewellery-estimate').addEventListener('click', () => {
    if (latestEstimate) message.textContent = 'Choose “Save as PDF” in the print dialog to download your estimate.';
    showPrintDialog();
});
document.getElementById('print-jewellery-estimate').addEventListener('click', showPrintDialog);

document.getElementById('share-jewellery-estimate').addEventListener('click', () => {
    if (!latestEstimate) {
        message.textContent = 'Enter a valid weight and making charge to create an estimate.';
        return;
    }
    const url = `https://wa.me/?text=${encodeURIComponent(makeBreakdownText(latestEstimate))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
});

document.getElementById('copy-jewellery-estimate').addEventListener('click', async () => {
    if (!latestEstimate) {
        message.textContent = 'Enter a valid weight and making charge to create an estimate.';
        return;
    }
    const estimate = latestEstimate;
    const text = makeBreakdownText(estimate);
    try {
        await navigator.clipboard.writeText(text);
        if (latestEstimate === estimate) message.textContent = 'Price breakdown copied.';
    } catch (error) {
        console.error('Unable to copy the estimate using the clipboard API:', error);
        const temporaryInput = document.createElement('textarea');
        temporaryInput.value = text;
        temporaryInput.setAttribute('readonly', '');
        temporaryInput.style.position = 'fixed';
        temporaryInput.style.opacity = '0';
        document.body.appendChild(temporaryInput);
        temporaryInput.select();
        const copied = document.execCommand('copy');
        temporaryInput.remove();
        if (latestEstimate === estimate) {
            message.textContent = copied ? 'Price breakdown copied.' : 'Copy is unavailable in this browser.';
        }
    }
});

window.addEventListener('afterprint', () => {
    document.body.classList.remove('jewellery-estimate-printing');
});
window.addEventListener('ratesUpdated', (event) => {
    rates = event.detail || {};
    renderEstimate();
});

onValue(ref(db, 'settings/jewelleryCalculator'), (snapshot) => {
    const savedSettings = snapshot.exists() ? snapshot.val() : {};
    const method = savedSettings.makingMethod;
    const amount = Number(savedSettings.defaultMakingCharge);
    calculatorSettings = {
        available: typeof savedSettings.available === 'boolean' ? savedSettings.available : defaultSettings.available,
        makingMethod: ['percentage', 'perGram', 'fixed'].includes(method) ? method : defaultSettings.makingMethod,
        defaultMakingCharge: Number.isFinite(amount) && amount >= 0 ? amount : defaultSettings.defaultMakingCharge
    };

    if (!hasReceivedSettings) {
        methodInput.value = calculatorSettings.makingMethod;
        chargeInput.value = calculatorSettings.defaultMakingCharge;
        hasReceivedSettings = true;
    }
    renderEstimate();
}, (error) => {
    console.error('Unable to load jewellery calculator settings:', error);
    message.textContent = 'Calculator settings could not be loaded. Please try again later.';
});

renderEstimate();
