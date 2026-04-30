// Global state and constants
const STORAGE_KEY_TRANSACTIONS = 'expenseTracker_transactions';
const STORAGE_KEY_USERS = 'expenseTracker_users';
const STORAGE_KEY_LOGGED_IN_USER = 'expenseTracker_loggedInUser';
const STORAGE_KEY_BUDGETS = 'expenseTracker_budgets';
let transactions = [];
let budgets = {}; // { 'Food': { limit: amount, currency: code }, ... }
let expenseChartInstance = null;
let currentUser = null;
let currentDisplayCurrency = { code: 'USD', symbol: '$' };

// --- SIMULATED EXCHANGE RATES (Base is USD) ---
// These are used to convert all transactions to a common base (USD) for storage.
const EXCHANGE_RATES = {
    'USD': 1.0,
    'EUR': 0.93,
    'GBP': 0.81,
    'JPY': 155.0,
    'INR': 83.50
};

const expenseCategoriesList = ['Food', 'Housing', 'Transport', 'Utilities', 'Entertainment', 'Other'];
const incomeCategoriesList = ['Salary', 'Investment', 'Gift', 'Side Gig', 'Refund', 'Other Income'];

const categoryEmojis = {
    'Food': '🍔', 'Housing': '🏠', 'Transport': '🚗', 'Utilities': '💡',
    'Entertainment': '🎬', 'Other': '⚙️', 'Salary': '💳', 'Investment': '📈',
    'Gift': '🎁', 'Side Gig': '💻', 'Refund': '↩️', 'Other Income': '✨'
};

// --- Currency Conversion Logic ---

/**
 * Converts an amount from a source currency to the target display currency.
 * Internal data is stored assuming USD as the base currency.
 * @param {number} amount - The amount in the source currency.
 * @param {string} sourceCurrencyCode - The original currency code (e.g., 'USD').
 * @param {string} targetCurrencyCode - The currency code to convert to (e.g., 'INR').
 * @returns {number} The converted amount.
 */
function convertCurrency(amount, sourceCurrencyCode, targetCurrencyCode) {
    const sourceRate = EXCHANGE_RATES[sourceCurrencyCode];
    const targetRate = EXCHANGE_RATES[targetCurrencyCode];

    if (!sourceRate || !targetRate) {
        console.error(`Missing exchange rate for ${sourceCurrencyCode} or ${targetCurrencyCode}`);
        return amount;
    }

    // Convert source amount to USD (Base) and then to Target currency
    const amountInUSD = amount / sourceRate;
    const convertedAmount = amountInUSD * targetRate;

    return convertedAmount;
}

// --- View/Page Management ---

function loadView(viewId) {
    const views = document.querySelectorAll('.view-container');
    views.forEach(view => {
        view.classList.remove('active');
    });

    const nextView = document.getElementById(viewId);
    if (nextView) {
        nextView.classList.add('active');
    }
}

// --- Authentication Logic (Simulated) ---

function checkAuth() {
    const user = localStorage.getItem(STORAGE_KEY_LOGGED_IN_USER);
    if (user) {
        currentUser = user;

        // Read current currency from selector on load
        const currencySelect = document.getElementById('currency-select');
        const selectedOption = currencySelect.options[currencySelect.selectedIndex];
        currentDisplayCurrency.code = selectedOption.value;
        currentDisplayCurrency.symbol = selectedOption.dataset.symbol;

        loadData();
        loadBudgets();
        loadView('main-app-view');
    } else {
        loadView('login-view');
    }
}

function handleSignup(event) {
    event.preventDefault();
    const username = document.getElementById('signup-username').value.trim();
    const password = document.getElementById('signup-password').value.trim();
    const messageEl = document.getElementById('signup-message');

    let users = JSON.parse(localStorage.getItem(STORAGE_KEY_USERS) || '{}');

    if (users[username]) {
        messageEl.textContent = '❌ Username already exists. Try logging in.';
        messageEl.className = 'message error';
        return;
    }

    users[username] = password;
    localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(users));

    messageEl.textContent = '✅ Account created successfully! Please login.';
    messageEl.className = 'message success';
    document.getElementById('signup-form').reset();
    setTimeout(() => loadView('login-view'), 1500);
}

function handleLogin(event) {
    event.preventDefault();
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value.trim();
    const messageEl = document.getElementById('login-message');

    const users = JSON.parse(localStorage.getItem(STORAGE_KEY_USERS) || '{}');

    if (users[username] === password) {
        localStorage.setItem(STORAGE_KEY_LOGGED_IN_USER, username);
        currentUser = username;
        messageEl.textContent = '✅ Logged in successfully!';
        messageEl.className = 'message success';
        document.getElementById('login-form').reset();
        setTimeout(() => checkAuth(), 500);
    } else {
        messageEl.textContent = '❌ Invalid username or password.';
        messageEl.className = 'message error';
    }
}

function logout() {
    localStorage.removeItem(STORAGE_KEY_LOGGED_IN_USER);
    currentUser = null;
    transactions = [];
    budgets = {};
    loadView('login-view');
}

// --- Currency Update ---

function changeCurrency(code) {
    const select = document.getElementById('currency-select');
    const selectedOption = Array.from(select.options).find(opt => opt.value === code);

    currentDisplayCurrency.code = code;
    currentDisplayCurrency.symbol = selectedOption ? selectedOption.dataset.symbol : '$';

    document.getElementById('currency-symbol-modal').textContent = currentDisplayCurrency.symbol;

    updateDashboard();
    renderTransactions();
}


// --- Data Management (Local Storage) ---

function loadData() {
    const data = localStorage.getItem(`${STORAGE_KEY_TRANSACTIONS}_${currentUser}`);
    transactions = data ? JSON.parse(data) : [];
    transactions.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

function saveData() {
    localStorage.setItem(`${STORAGE_KEY_TRANSACTIONS}_${currentUser}`, JSON.stringify(transactions));
    updateDashboard();
    renderTransactions();
}

function loadBudgets() {
    const data = localStorage.getItem(`${STORAGE_KEY_BUDGETS}_${currentUser}`);
    // Budgets object format: { 'category': { limit: amount, currency: code } }
    let storedBudgets = data ? JSON.parse(data) : {};

    // Convert to simple { 'category': { limit: amount, currency: code } } structure
    budgets = {};
    expenseCategoriesList.forEach(cat => {
        // Default budget is 0 USD if not set, or use stored object
        budgets[cat] = storedBudgets[cat] || { limit: 0, currency: currentDisplayCurrency.code };
    });
}

function saveBudgets() {
    // Store the budget limits along with the currency they were set in.
    const budgetsToStore = {};
    expenseCategoriesList.forEach(cat => {
        const inputEl = document.getElementById(`budget-${cat}`);
        const newLimit = parseFloat(inputEl.value);
        if (!isNaN(newLimit)) {
            // Store the budget limit and the currency it was set in
            budgetsToStore[cat] = { limit: newLimit, currency: currentDisplayCurrency.code };
        }
    });

    localStorage.setItem(`${STORAGE_KEY_BUDGETS}_${currentUser}`, JSON.stringify(budgetsToStore));
    loadBudgets(); // Reload the updated structure
    updateDashboard();
    closeModal('budget-modal');
}


// --- Budget Planner Modal ---

function openBudgetModal() {
    loadBudgets();
    const modal = document.getElementById('budget-modal');
    const inputsContainer = document.getElementById('budget-inputs');
    inputsContainer.innerHTML = '';

    const symbol = currentDisplayCurrency.symbol;
    const code = currentDisplayCurrency.code;

    // Convert the stored budget limit (which might be in a different currency) 
    // to the current display currency for the input field.
    expenseCategoriesList.forEach(cat => {
        // Retrieve the stored budget object
        const storedBudget = budgets[cat];

        // Convert the limit to the current display currency
        const convertedLimit = convertCurrency(
            storedBudget.limit,
            storedBudget.currency,
            code
        );

        const div = document.createElement('div');
        div.className = 'budget-input-group';
        div.innerHTML = `
            <label for="budget-${cat}">${cat} Budget Limit (${symbol})</label>
            <div class="budget-input-wrapper">
                <span class="currency-symbol-budget">${symbol}</span>
                <input type="number" id="budget-${cat}" name="${cat}" value="${convertedLimit.toFixed(2)}" step="0.01" min="0" required>
            </div>
        `;
        inputsContainer.appendChild(div);
    });

    modal.classList.add('active');
}

function saveBudgetLimits(event) {
    // We update the state internally and then save using the new structure
    event.preventDefault();
    saveBudgets();
}


// --- Modal and Transaction CRUD ---

function populateCategories(type, currentCategory = null) {
    const categoryInput = document.getElementById('category');
    categoryInput.innerHTML = '';

    let options = (type === 'Expense') ? expenseCategoriesList : incomeCategoriesList;

    options.forEach(cat => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = `${cat} ${categoryEmojis[cat] || '✨'}`;
        if (currentCategory === cat) {
            option.selected = true;
        }
        categoryInput.appendChild(option);
    });
}

function openModal(transaction = null) {
    const modal = document.getElementById('transaction-modal');
    const form = document.getElementById('transaction-form');
    const titleEl = document.getElementById('modal-title');
    const saveBtn = document.getElementById('modal-save-btn');
    const idInput = document.getElementById('transaction-id');
    const typeInput = document.getElementById('type');
    const amountInput = document.getElementById('amount');
    const descInput = document.getElementById('description');

    document.getElementById('currency-symbol-modal').textContent = currentDisplayCurrency.symbol;

    modal.classList.add('active');

    if (transaction) {
        // Editing mode
        titleEl.textContent = 'Edit Transaction ✍️';
        saveBtn.textContent = 'Update Transaction';
        idInput.value = transaction.id;
        typeInput.value = transaction.type;
        descInput.value = transaction.description;

        // Convert stored amount (in USD) to display currency for editing
        const originalAmount = getConvertedAmount(transaction);
        amountInput.value = originalAmount.toFixed(2);

        populateCategories(transaction.type, transaction.category);
    } else {
        // Adding mode
        titleEl.textContent = 'Add New Transaction ➕';
        saveBtn.textContent = 'Save Transaction';
        form.reset();
        idInput.value = '';
        typeInput.value = 'Expense';
        populateCategories('Expense');
    }

    typeInput.onchange = (e) => populateCategories(e.target.value);
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
}

function saveTransaction(event) {
    event.preventDefault();

    const id = document.getElementById('transaction-id').value;
    const type = document.getElementById('type').value;
    const category = document.getElementById('category').value;
    const description = document.getElementById('description').value.trim();

    const enteredAmount = parseFloat(document.getElementById('amount').value);
    const entryCurrency = currentDisplayCurrency.code;

    if (description.includes('-') || enteredAmount < 0) {
        console.error("Invalid input: Description or amount contains invalid characters or is negative.");
        return;
    }

    // Convert the entered amount (in display currency) to base USD for storage
    const amountInUSD = convertCurrency(enteredAmount, entryCurrency, 'USD');

    const newTransaction = {
        id: id || Date.now().toString(),
        type,
        category,
        description,
        amount: amountInUSD, // Stored in USD
        currency: 'USD', // Flag the currency used for storage
        timestamp: id ? transactions.find(t => t.id === id).timestamp : new Date().toISOString()
    };

    if (id) {
        const index = transactions.findIndex(t => t.id === id);
        if (index !== -1) {
            transactions[index] = newTransaction;
        }
    } else {
        transactions.push(newTransaction);
    }

    saveData();
    closeModal('transaction-modal');
}

function deleteTransaction(id) {
    const listEl = document.getElementById('transaction-list');
    const transactionToDelete = transactions.find(t => t.id === id);

    if (transactionToDelete) {
        // Using a temporary visual confirmation instead of an alert/confirm dialog
        transactions = transactions.filter(t => t.id !== id);
        saveData();

        listEl.innerHTML = `<p style="text-align:center; color: var(--danger-color); padding: 1rem;">✅ Transaction deleted successfully!</p>`;
        setTimeout(() => {
            // Re-render only if the message is still there
            if (listEl.innerHTML.includes('✅ Transaction deleted successfully!')) {
                renderTransactions();
            }
        }, 1500);
    }
}

// --- Reporting and Rendering ---

/**
 * Converts the transaction's stored amount (which is always USD internally)
 * to the current display currency.
 * @param {Object} t - The transaction object (amount is in USD).
 * @returns {number} The converted amount in display currency.
 */
function getConvertedAmount(t) {
    // t.currency is internally 'USD', t.amount is in USD.
    return convertCurrency(t.amount, 'USD', currentDisplayCurrency.code);
}

function filterTransactions() {
    const categoryFilter = document.getElementById('category-filter').value;
    const timeFilter = document.getElementById('time-filter').value;

    let filtered = transactions;

    // 1. Category/Type Filtering
    if (categoryFilter !== 'all') {
        const isIncomeFilter = categoryFilter === 'Income' || incomeCategoriesList.includes(categoryFilter);
        const isExpenseCategory = expenseCategoriesList.includes(categoryFilter);

        filtered = filtered.filter(t => {
            if (isIncomeFilter && t.type === 'Income') {
                return categoryFilter === 'Income' || t.category === categoryFilter;
            }
            if (isExpenseCategory && t.type === 'Expense') {
                return t.category === categoryFilter;
            }
            // For general 'Expense' filter, check if type is 'Expense' and category is not 'Income'
            if (categoryFilter === 'Expense' && t.type === 'Expense') {
                return true;
            }
            return false;
        });
    }

    // 2. Time Filtering (Reports)
    const now = new Date();
    if (timeFilter === 'daily') {
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        filtered = filtered.filter(t => new Date(t.timestamp).getTime() >= startOfDay);
    } else if (timeFilter === 'monthly') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        filtered = filtered.filter(t => new Date(t.timestamp).getTime() >= startOfMonth);
    }

    return filtered;
}

function renderTransactions() {
    const listEl = document.getElementById('transaction-list');
    const filtered = filterTransactions();
    const symbol = currentDisplayCurrency.symbol;
    listEl.innerHTML = '';

    if (filtered.length === 0) {
        listEl.innerHTML = `<p style="text-align:center; color: var(--text-muted); padding: 1.5rem;">No transactions found matching the filter criteria.</p>`;
        return;
    }

    filtered.forEach(t => {
        const convertedAmount = getConvertedAmount(t);
        const isExpense = t.type === 'Expense';
        const amountClass = isExpense ? 'amount-expense' : 'amount-income';
        const sign = isExpense ? '-' : '+';
        const emoji = categoryEmojis[t.category] || (isExpense ? '⬇️' : '⬆️');
        const date = new Date(t.timestamp).toLocaleDateString();

        const item = document.createElement('div');
        item.className = 'transaction-item';
        item.innerHTML = `
            <div class="transaction-details" onclick="openModal(${JSON.stringify(t).replace(/"/g, '&quot;')})">
                <span class="transaction-icon">${emoji}</span>
                <div class="transaction-text">
                    <p>${t.description}</p>
                    <small>${t.category} - ${date}</small>
                </div>
            </div>
            <div class="transaction-amount">
                <span class="${amountClass}">${sign}${symbol}${convertedAmount.toFixed(2)}</span>
                <button class="delete-btn" onclick="deleteTransaction('${t.id}')" aria-label="Delete transaction">
                    🗑️
                </button>
            </div>
        `;
        listEl.appendChild(item);
    });
}


/**
 * Calculates total expenses per category for the current month in USD.
 * @returns {Object} An object mapping category to total spent in USD.
 */
function calculateExpenseBreakdown() {
    const expenseBreakdownUSD = {};
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    transactions.forEach(t => {
        if (t.type === 'Expense' && new Date(t.timestamp).getTime() >= startOfMonth) {
            // Amount is in USD, so we use it directly for internal calculations
            expenseBreakdownUSD[t.category] = (expenseBreakdownUSD[t.category] || 0) + t.amount;
        }
    });
    return expenseBreakdownUSD; // Returns breakdown in USD
}

function renderBudgetProgress(expenseBreakdownUSD) {
    const listEl = document.getElementById('budget-progress-list');
    listEl.innerHTML = '';
    const symbol = currentDisplayCurrency.symbol;
    const code = currentDisplayCurrency.code;

    if (Object.keys(budgets).length === 0 || expenseCategoriesList.every(cat => budgets[cat].limit === 0)) {
        listEl.innerHTML = `<p style="text-align:center; color: var(--text-muted); padding: 1.5rem;">Use the "Set/Edit Budgets" button to set spending limits.</p>`;
        return;
    }

    expenseCategoriesList.forEach(cat => {
        const storedBudget = budgets[cat];

        // 1. Convert Budget Limit to Display Currency
        const budgetLimit = convertCurrency(
            storedBudget.limit,
            storedBudget.currency,
            code
        );

        // 2. Convert Spent Amount (USD) to Display Currency
        const spentUSD = expenseBreakdownUSD[cat] || 0;
        const spent = convertCurrency(spentUSD, 'USD', code);

        let percentage = (budgetLimit > 0) ? Math.min(100, (spent / budgetLimit) * 100) : 0;
        let progressColor = 'var(--low-progress-color)';
        let itemClass = '';

        if (budgetLimit === 0) {
            percentage = 0; // Don't show progress if limit is 0
        } else if (percentage >= 100) {
            progressColor = 'var(--high-progress-color)';
            itemClass = 'over-budget';
        } else if (percentage >= 75) {
            progressColor = 'var(--medium-progress-color)';
        }

        const remaining = budgetLimit - spent;
        const limitDisplay = budgetLimit > 0 ? `${symbol}${budgetLimit.toFixed(2)}` : 'No Limit';

        listEl.innerHTML += `
            <div class="budget-item ${itemClass}">
                <div class="budget-header">
                    <span>${categoryEmojis[cat]} ${cat}</span>
                    <span>${symbol}${spent.toFixed(2)} / ${limitDisplay}</span>
                </div>
                <div class="budget-progress-bar">
                    <div class="budget-progress" style="width: ${percentage}%; background-color: ${progressColor};"></div>
                </div>
                <small style="color: ${remaining >= 0 ? 'var(--success-color)' : 'var(--danger-color)'};">
                    ${remaining >= 0 ? 'Remaining' : 'Over'}: ${symbol}${Math.abs(remaining).toFixed(2)}
                </small>
            </div>
        `;
    });
}

function getExecutiveSummary(currentBalance, totalIncome, totalExpense, expenseBreakdownUSD) {
    let summary = "";
    const symbol = currentDisplayCurrency.symbol;
    const code = currentDisplayCurrency.code;

    // 1. Summary based on balance
    if (transactions.length === 0) {
        summary = "No transactions recorded yet. Start logging your income and expenses to generate a financial summary.";
    } else {
        if (currentBalance > 1000) {
            summary += `Excellent! Your current balance is ${symbol}${currentBalance.toFixed(2)}, indicating strong financial health this period.`;
        } else if (currentBalance >= 0) {
            summary += `Stable. You maintained a positive balance of ${symbol}${currentBalance.toFixed(2)}, covering all expenses.`;
        } else {
            summary += `Caution Advised. Your current balance is in deficit (${symbol}${Math.abs(currentBalance).toFixed(2)}), suggesting expenses exceeded income.`;
        }

        // 2. Add budget check summary
        let overBudgetCategories = [];

        for (const category of expenseCategoriesList) {
            const storedBudget = budgets[category];

            // Convert Budget Limit to Display Currency
            const budgetLimit = convertCurrency(storedBudget.limit, storedBudget.currency, code);

            // Convert USD spent to the display currency for comparison
            const spentUSD = expenseBreakdownUSD[category] || 0;
            const spent = convertCurrency(spentUSD, 'USD', code);

            if (budgetLimit > 0 && spent > budgetLimit) {
                overBudgetCategories.push(`${category} (${symbol}${(spent - budgetLimit).toFixed(2)} over)`);
            }
        }

        if (overBudgetCategories.length > 0) {
            summary += ` **Budget Alert:** You are over budget in ${overBudgetCategories.length} categories: ${overBudgetCategories.join(', ')}. Please review your spending to limit expenses.`;
        } else {
            summary += " All tracked expenses are currently within the set budget limits, demonstrating good control.";
        }
    }

    // Display summary on dashboard
    const summaryEl = document.getElementById('executive-summary');
    if (summaryEl) summaryEl.innerHTML = summary;

    return summary;
}

function updateDashboard() {
    let totalIncomeUSD = 0;
    let totalExpenseUSD = 0;

    // We only check current month's expenses for budget breakdown/summary
    const expenseBreakdownUSD = calculateExpenseBreakdown();

    // Total income/expense uses ALL transactions (no time filter here)
    transactions.forEach(t => {
        // Amounts are already stored in USD
        if (t.type === 'Income') {
            totalIncomeUSD += t.amount;
        } else {
            totalExpenseUSD += t.amount;
        }
    });

    const currentBalanceUSD = totalIncomeUSD - totalExpenseUSD;

    // Convert USD totals to display currency for display
    const totalIncome = convertCurrency(totalIncomeUSD, 'USD', currentDisplayCurrency.code);
    const totalExpense = convertCurrency(totalExpenseUSD, 'USD', currentDisplayCurrency.code);
    const currentBalance = convertCurrency(currentBalanceUSD, 'USD', currentDisplayCurrency.code);

    const symbol = currentDisplayCurrency.symbol;

    document.getElementById('balance-total').textContent = `${symbol}${currentBalance.toFixed(2)}`;
    document.getElementById('income-total').textContent = `${symbol}${totalIncome.toFixed(2)}`;
    document.getElementById('expense-total').textContent = `${symbol}${totalExpense.toFixed(2)}`;

    // Update Executive Summary and Budget Progress
    const summary = getExecutiveSummary(currentBalance, totalIncome, totalExpense, expenseBreakdownUSD);
    renderBudgetProgress(expenseBreakdownUSD);

    // Prepare data for the chart (using all transactions)
    const allTimeExpenseBreakdown = calculateExpenseBreakdownAllTime();
    const allTimeIncomeBreakdown = calculateIncomeBreakdownAllTime();

    const combinedBreakdownUSD = {
        ...allTimeIncomeBreakdown,
        ...Object.keys(allTimeExpenseBreakdown).reduce((acc, cat) => {
            acc[`EXP - ${cat}`] = allTimeExpenseBreakdown[cat];
            return acc;
        }, {})
    };

    renderPieChart(combinedBreakdownUSD);
}

function calculateExpenseBreakdownAllTime() {
    const breakdown = {};
    transactions.forEach(t => {
        if (t.type === 'Expense') {
            breakdown[t.category] = (breakdown[t.category] || 0) + t.amount;
        }
    });
    return breakdown;
}

function calculateIncomeBreakdownAllTime() {
    const breakdown = {};
    transactions.forEach(t => {
        if (t.type === 'Income') {
            breakdown[`INC - ${t.category}`] = (breakdown[`INC - ${t.category}`] || 0) + t.amount;
        }
    });
    return breakdown;
}


function renderPieChart(combinedBreakdownUSD) {
    const chartCanvas = document.getElementById('expenseChart');
    const chartMessageEl = document.getElementById('chart-message');
    const symbol = currentDisplayCurrency.symbol;

    const categories = Object.keys(combinedBreakdownUSD);

    // Convert USD values to display currency for the chart presentation
    const dataValues = Object.values(combinedBreakdownUSD).map(usdAmount =>
        convertCurrency(usdAmount, 'USD', currentDisplayCurrency.code)
    );

    const incomeColors = ['#10b981', '#34d399', '#6ee7b7', '#a7f3d0', '#064e3b', '#047857']; // Emerald shades
    const expenseColors = ['#ef4444', '#f97316', '#facc15', '#a855f7', '#3b82f6', '#9ca3af']; // Various shades

    let backgroundColors = [];
    let chartLabels = [];

    categories.forEach((key, index) => {
        const categoryName = key.startsWith('INC - ') ? key.substring(6) : key.substring(6);
        const isIncome = key.startsWith('INC');

        chartLabels.push(`${isIncome ? '⬆️' : '⬇️'} ${categoryName} `);

        if (isIncome) {
            backgroundColors.push(incomeColors[index % incomeColors.length]);
        } else {
            backgroundColors.push(expenseColors[index % expenseColors.length]);
        }
    });


    if (dataValues.length === 0 || dataValues.every(v => v === 0)) {
        if (expenseChartInstance) {
            expenseChartInstance.destroy();
            expenseChartInstance = null;
        }
        chartMessageEl.textContent = `Add some transactions to see the chart! 📈`;
        chartCanvas.style.display = 'none';
        return;
    }

    chartCanvas.style.display = 'block';
    chartMessageEl.textContent = '';


    const chartData = {
        labels: chartLabels,
        datasets: [{
            data: dataValues,
            backgroundColor: backgroundColors,
            hoverOffset: 10
        }]
    };

    const config = {
        type: 'doughnut',
        data: chartData,
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: 'var(--text-light)',
                        font: { size: 12 }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function (context) {
                            const label = context.label || '';
                            const value = context.parsed;
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                            return `${label}: ${symbol}${value.toFixed(2)} (${percentage}%)`;
                        }
                    }
                }
            }
        }
    };

    if (expenseChartInstance) {
        expenseChartInstance.data = chartData;
        expenseChartInstance.options = config.options;
        expenseChartInstance.update();
    } else {
        expenseChartInstance = new Chart(chartCanvas, config);
    }
}


// --- PDF Generation ---

function generatePDFReport() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const today = new Date().toLocaleDateString();
    const symbol = currentDisplayCurrency.symbol;
    const code = currentDisplayCurrency.code;
    let y = 15; // Starting Y position

    // 1. Header and Metadata
    doc.setFontSize(22);
    doc.setTextColor(30, 30, 30);
    doc.text(`Financial Report - ${currentUser}`, 15, y);
    y += 8;
    doc.setFontSize(10);
    doc.setTextColor(150, 150, 150);
    doc.text(`Date: ${today} | Reporting Currency: ${currentDisplayCurrency.code}`, 15, y);
    y += 15;

    // --- Retrieve Current Dashboard Data ---
    const totalIncome = document.getElementById('income-total').textContent;
    const totalExpense = document.getElementById('expense-total').textContent;
    const currentBalance = document.getElementById('balance-total').textContent;
    const expenseBreakdownUSD = calculateExpenseBreakdown(); // Current Month's USD Breakdown
    const executiveSummaryText = document.getElementById('executive-summary').textContent;

    // 2. Executive Summary (Added for reports)
    doc.setFontSize(16);
    doc.setTextColor(50, 50, 50);
    doc.text("Executive Summary", 15, y);
    y += 7;
    doc.setDrawColor(99, 102, 241); // Indigo line
    doc.line(15, y - 2, 200, y - 2);
    doc.setFontSize(10);
    doc.setTextColor(70, 70, 70);
    const summaryLines = doc.splitTextToSize(executiveSummaryText, 180);
    doc.text(summaryLines, 15, y);
    y += (summaryLines.length * 5) + 10;

    // 3. Overall Totals Table
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text("Financial Totals Overview (All Time)", 15, y);
    y += 5;

    const totalsData = [
        ["Total Income ⬆️", totalIncome],
        ["Total Expenses ⬇️", totalExpense],
        ["Current Balance 💰", currentBalance]
    ];

    doc.autoTable({
        startY: y,
        head: [['Metric', 'Value']],
        body: totalsData,
        theme: 'grid',
        styles: { fontSize: 10 },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: [240, 240, 240] },
    });
    y = doc.autoTable.previous.finalY + 10;

    // 4. Budget Planning & Current Month Expense Breakdown
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text("Current Month Budget Tracking", 15, y);
    y += 5;

    const breakdownHead = [['Category', 'Budget Limit', 'Amount Spent', 'Status']];
    const breakdownBody = expenseCategoriesList.map(cat => {
        const storedBudget = budgets[cat];

        // Convert Budget Limit to Display Currency
        const budgetLimit = convertCurrency(storedBudget.limit, storedBudget.currency, code);

        // Convert USD spent to the display currency
        const spentUSD = expenseBreakdownUSD[cat] || 0;
        const spent = convertCurrency(spentUSD, 'USD', code);

        let status;
        let cellColor = [255, 255, 255]; // Default white

        if (budgetLimit === 0) {
            status = 'No Limit Set';
            cellColor = [240, 240, 240];
        } else if (spent > budgetLimit) {
            status = `OVER (${symbol}${(spent - budgetLimit).toFixed(2)})`;
            cellColor = [255, 220, 220]; // Light red background
        } else {
            status = `OK (${symbol}${Math.abs(budgetLimit - spent).toFixed(2)} left)`;
            cellColor = [220, 255, 220]; // Light green background
        }

        return [
            cat,
            `${symbol}${budgetLimit.toFixed(2)}`,
            `${symbol}${spent.toFixed(2)}`,
            { content: status, styles: { fillColor: cellColor, textColor: [30, 30, 30] } } // Apply specific style to status cell
        ];
    });

    doc.autoTable({
        startY: y,
        head: breakdownHead,
        body: breakdownBody,
        theme: 'striped',
        styles: { fontSize: 10, cellPadding: 2 },
        headStyles: { fillColor: [99, 102, 241], textColor: [255, 255, 255], fontStyle: 'bold' },
        didParseCell: function (data) {
            // Check if the cell content is an object (our custom status cell)
            if (typeof data.cell.raw === 'object' && data.cell.raw.content) {
                data.cell.text = [data.cell.raw.content]; // Replace text with content
                data.cell.styles = { ...data.cell.styles, ...data.cell.raw.styles }; // Merge styles
            }
        },
    });

    // Final save
    doc.save(`FinTrack_Report_${today}.pdf`);
}

// --- Initialization ---

function initializeApp() {
    // Set up default user if none exists
    const users = localStorage.getItem(STORAGE_KEY_USERS);
    if (!users) {
        localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify({
            'demo': 'password123'
        }));
    }

    // Attach form submission handlers
    document.getElementById('login-form').addEventListener('submit', handleLogin);
    document.getElementById('signup-form').addEventListener('submit', handleSignup);
    document.getElementById('transaction-form').addEventListener('submit', saveTransaction);
    document.getElementById('budget-form').addEventListener('submit', saveBudgetLimits);

    // Modal close outside click listener
    const transactionModalEl = document.getElementById('transaction-modal');
    transactionModalEl.addEventListener('click', (e) => {
        if (e.target === transactionModalEl) {
            closeModal('transaction-modal');
        }
    });

    const budgetModalEl = document.getElementById('budget-modal');
    budgetModalEl.addEventListener('click', (e) => {
        if (e.target === budgetModalEl) {
            closeModal('budget-modal');
        }
    });

    // Initial check for authentication
    checkAuth();
}

// Start the application setup when the page loads
window.onload = initializeApp;