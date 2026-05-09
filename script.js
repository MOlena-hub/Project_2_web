// Конфігурація та ініціалізація
let config = JSON.parse(localStorage.getItem('bess_config')) || {
    chargeMin: 20, chargeMax: 95,
    currentMin: -400, currentMax: 400,
    voltageMin: 650, voltageMax: 800,
    tempMin: 20, tempMax: 35
};

let historyData = JSON.parse(localStorage.getItem('bess_history')) || [];
let bessChart = null;
let autoUpdateInterval = null;
let lastCharge = null;
let totalEnergyProcessed = parseFloat(localStorage.getItem('bess_accumulated_energy')) || 0;
let cycleCounter = parseInt(localStorage.getItem('bess_cycles')) || 124;

// Функція перерахунку статусів без оновлення даних
function refreshStatusColors() {
    // Витягуємо поточні числа з екрана, ігноруючи текст одиниць виміру
    const currentCharge = parseInt(document.getElementById('val-charge').innerText);
    const currentCurrent = parseInt(document.getElementById('val-current').innerText);
    const currentVoltage = parseInt(document.getElementById('val-voltage').innerText);
    const currentTemp = parseInt(document.getElementById('val-temp').innerText);

    updateElement('charge', currentCharge, '%');
    updateElement('current', currentCurrent, ' А');
    updateElement('voltage', currentVoltage, ' В');
    updateElement('temp', currentTemp, ' °C');
}

// Валідація та збереження налаштувань
function saveSettings(event) {
    // зупиняємо перезавантаження сторінки
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }

    const enforceLimit = (id, absMin, absMax) => {
        let el = document.getElementById(id);
        if (!el) return 0;
        let val = parseInt(el.value);
        if (isNaN(val)) val = absMin; // Захист від порожніх значень
        if (val < absMin) val = absMin;
        if (val > absMax) val = absMax;
        el.value = val;
        return val;
    };

    // оновлюємо глобальний об'єкт конфігурації
    config = {
        chargeMin: enforceLimit('limit-charge-min', 0, 100),
        chargeMax: enforceLimit('limit-charge-max', 0, 100),
        currentMin: enforceLimit('limit-current-min', -500, 500),
        currentMax: enforceLimit('limit-current-max', -500, 500),
        voltageMin: enforceLimit('limit-voltage-min', 600, 850),
        voltageMax: enforceLimit('limit-voltage-max', 600, 850),
        tempMin: enforceLimit('limit-temp-min', 15, 45),
        tempMax: enforceLimit('limit-temp-max', 15, 45)
    };

    // зберігаємо в пам'ять браузера
    localStorage.setItem('bess_config', JSON.stringify(config));
    
    // оновлюємо кольори статусів на основі вже існуючих даних
    refreshStatusColors();

    // візуальна індикація на кнопці (знаходимо її через event або за ID)
    const btn = event ? event.target : document.querySelector('#settingsModal .btn-primary');
    
    if (btn) {
        const originalText = btn.innerText;
        btn.classList.replace('btn-primary', 'btn-success');
        btn.innerText = "ПАРАМЕТРИ ОНОВЛЕНО";
        
        setTimeout(() => {
            btn.classList.replace('btn-success', 'btn-primary');
            btn.innerText = originalText;
            
            // закриваємо модалку через Bootstrap API
            const modalEl = document.getElementById('settingsModal');
            const modal = bootstrap.Modal.getInstance(modalEl);
            if (modal) modal.hide();
        }, 800);
    }
}

// Очищення історії
function clearHistory() {
    if(confirm("Видалити всю історію вимірювань?")) {
        historyData = [];
        localStorage.removeItem('bess_history');
        totalEnergyProcessed = 0;
        localStorage.setItem('bess_accumulated_energy', 0);
        
        if (bessChart) {
            bessChart.data.labels = [];
            bessChart.data.datasets[0].data = [];
            bessChart.update();
        }
        updateHistoryTable();
        alert("Історію очищено");
    }
}

// Графік
function initChart() {
    const chartEl = document.getElementById('bessChart');
    if (!chartEl) return;
    if (bessChart) bessChart.destroy();

    // Отримуємо колір тексту заголовків для легенди
    const isDark = document.body.getAttribute('data-bs-theme') === 'dark';
    const textColor = isDark ? '#ffffff' : '#212529';

    const ctx = chartEl.getContext('2d');
    bessChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: historyData.map(d => d.timestamp),
            datasets: [{
                label: 'Заряд (%)',
                data: historyData.map(d => d.charge),
                borderColor: '#0d6efd',
                backgroundColor: 'rgba(13, 110, 253, 0.1)',
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    onClick: (e) => e.stopPropagation(), 
                    labels: {
                        color: textColor,
                        boxWidth: 40, 
                        padding: 20,
                        font: { size: 14, weight: 'bold' }
                    }
                }
            },
            scales: {
                y: { min: 0, max: 100, ticks: { color: textColor } },
                x: { grid: { display: false }, ticks: { color: textColor } }
            }
        }
    });
}

// Логіка сенсорів
function checkStatus(value, type) {
    let min = config[`${type}Min`], max = config[`${type}Max`];
    if (value < min || value > max) return 'critical';
    if (value < min + 5 || value > max - 5) return 'warning';
    return 'normal';
}

function updateElement(id, value, unit) {
    const status = checkStatus(value, id);
    const card = document.getElementById(`card-${id}`);
    const valEl = document.getElementById(`val-${id}`);
    const statusEl = document.getElementById(`status-${id}`);

    if (!card || !valEl || !statusEl) return;

    valEl.innerText = value + unit;
    statusEl.innerText = `Статус: ${status.toUpperCase()}`;

    card.classList.remove('border-success', 'border-warning', 'border-danger', 'status-critical');
    if (status === 'normal') card.classList.add('border-success');
    else if (status === 'warning') card.classList.add('border-warning');
    else if (status === 'critical') card.classList.add('border-danger', 'status-critical');
}

function manualUpdate() {
    const chargeVal = Math.floor(Math.random() * 101);
    
    if (lastCharge !== null) {
        totalEnergyProcessed += Math.abs(chargeVal - lastCharge);
        localStorage.setItem('bess_accumulated_energy', totalEnergyProcessed);
        cycleCounter = 124 + Math.floor(totalEnergyProcessed / 200);
        localStorage.setItem('bess_cycles', cycleCounter);
    }
    lastCharge = chargeVal;

    const data = {
        charge: chargeVal,
        current: Math.floor(Math.random() * 1001) - 500,
        voltage: Math.floor(Math.random() * 251) + 600,
        temp: Math.floor(Math.random() * 31) + 15,
        cycles: cycleCounter,
        timestamp: new Date().toLocaleTimeString('uk-UA')
    };

    updateDisplay(data);
    saveData(data);
}

function updateDisplay(data) {
    updateElement('charge', data.charge, '%');
    updateElement('current', data.current, ' А');
    updateElement('voltage', data.voltage, ' В');
    updateElement('temp', data.temp, ' °C');

    document.getElementById('bar-charge').style.width = `${data.charge}%`;
    document.getElementById('cycle-count').innerText = data.cycles;
    document.getElementById('last-time').innerText = data.timestamp;

    const modeBadge = document.getElementById('mode-badge');
    modeBadge.innerText = data.current > 10 ? "Режим: Заряд" : (data.current < -10 ? "Режим: Розряд" : "Режим: Очікування");
    modeBadge.className = `badge ${data.current > 10 ? 'bg-success' : (data.current < -10 ? 'bg-danger' : 'bg-secondary')}`;

    document.getElementById('time-left').innerText = data.current < -10 ? (data.charge / (Math.abs(data.current)/50)).toFixed(1) + " год" : "---";
}

function saveData(data) {
    historyData.push(data);
    if (historyData.length > 20) historyData.shift();
    localStorage.setItem('bess_history', JSON.stringify(historyData));
    
    if (bessChart) {
        bessChart.data.labels = historyData.map(d => d.timestamp);
        bessChart.data.datasets[0].data = historyData.map(d => d.charge);
        bessChart.update('none');
    }
    updateHistoryTable();
}

function updateHistoryTable() {
    const tbody = document.getElementById('history-table-body');
    if (!tbody) return;
    tbody.innerHTML = historyData.slice().reverse().map(d => `
        <tr>
            <td>${d.timestamp}</td>
            <td class="fw-bold">${d.charge}%</td>
            <td>${d.current} А</td>
            <td>${d.voltage} В</td>
            <td>${d.temp} °C</td>
        </tr>
    `).join('');
}

// UI Controls
function toggleAutoUpdate() {
    const btn = document.getElementById('autoBtn');
    if (autoUpdateInterval) {
        clearInterval(autoUpdateInterval);
        autoUpdateInterval = null;
        btn.innerText = "Автооновлення: ВИМК";
        btn.classList.replace('btn-success', 'btn-outline-success');
    } else {
        autoUpdateInterval = setInterval(manualUpdate, 3000);
        btn.innerText = "Автооновлення: УВІМК";
        btn.classList.replace('btn-outline-success', 'btn-success');
    }
}

function toggleTheme() {
    const body = document.body;
    const isDark = body.getAttribute('data-bs-theme') === 'dark';
    body.setAttribute('data-bs-theme', isDark ? 'light' : 'dark');
    document.getElementById('themeBtn').innerHTML = isDark ? '<i class="bi bi-moon-stars-fill"></i>' : '<i class="bi bi-sun-fill"></i>';
    initChart();
}

window.onload = () => {
    initChart();
    manualUpdate();
    setInterval(() => {
        const cl = document.getElementById('clock');
        if(cl) cl.innerText = new Date().toLocaleTimeString('uk-UA');
    }, 1000);
};