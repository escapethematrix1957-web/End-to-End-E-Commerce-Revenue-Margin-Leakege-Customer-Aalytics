# Ecommerce Sales & Profit Analytics Dashboard

Interactive, responsive business analytics dashboard built for `ecommerce_sales_analytics_5000.csv` (5,000 order-level records from `2024-01-01` to `2025-12-31`).

## Files in `OneDrive\Desktop\IBM COURSE`

- `index.html` — Dashboard layout, KPI cards, 7 interactive charts, and sortable detail table
- `styles.css` — Responsive light-mode styles for desktop, tablet, and mobile viewports
- `data.js` — RFC-4180 CSV parser, date/number validation, filtering, KPI & aggregation engine
- `charts.js` — Zero-dependency HiDPI Canvas interactive chart renderer with tooltips
- `app.js` — Filter wiring, chart view toggles, table sorting/search/pagination, CSV upload & export
- `data_bundle.js` — Embedded copy of `ecommerce_sales_analytics_5000.csv` so double-clicking `index.html` (`file://`) works without browser CORS blocks
- `ecommerce_sales_analytics_5000.csv` — Original dataset copied from `Downloads`
- `serve.py` — Optional zero-dependency Python local web server launcher
- `start_server.bat` — Double-click Windows launcher pre-configured with the local Python 3.13 executable path
- `src/analytics.py` — Pure Python CSV loader, validation, and aggregation module
- `src/generate_charts.py` — Matplotlib chart generator outputting 7 PNGs to `assets/charts/` for the dashboard's **Matplotlib (Python)** view
- `requirements.txt` — Python dependency (`matplotlib>=3.8.0`)

## How to Run

### Option 1: Open directly (fastest)
Double-click `index.html` inside `OneDrive\Desktop\IBM COURSE` to open it in your browser. It works offline with no installation required.

### Option 2: Run via local HTTP server (recommended for live CSV fetch)
Double-click `start_server.bat` inside `OneDrive\Desktop\IBM COURSE`, or run this command in Command Prompt / PowerShell using the full Python 3.13 path:

```powershell
"C:\Users\ELCOT\AppData\Local\antigravity\python\fe0e87e65fead2c2\python.exe" "C:\Users\ELCOT\OneDrive\OneDrive\Desktop\IBM COURSE\serve.py"
```

This starts a local server (defaulting to `http://127.0.0.1:8765/index.html`, or another open port automatically if busy) and opens it in your default browser.

### Adding Python to Windows PATH (optional)
`C:\Users\ELCOT\AppData\Local\Microsoft\WindowsApps\python.EXE` on this machine is currently the Windows Store stub. To use `python` directly from any terminal, add `C:\Users\ELCOT\AppData\Local\antigravity\python\fe0e87e65fead2c2` (or a standalone Python installation folder) above `WindowsApps` in your Windows User `Path` environment variable.

You can also load any compatible CSV at runtime using the **Load CSV** button in the top-right header.

## Assumptions & Data Methodology

1. **Source Sales & Profit Preserved**: All sales and profit aggregations use the provided `total_sales` and `net_profit` columns verbatim without recalculating or overwriting them.
2. **Average Order Value (AOV)**: Computed as `Total Sales ÷ Order Count` in the currently filtered data.
3. **Currency Unspecified**: Neither the dataset nor project specifications define a currency; monetary metrics are formatted as numeric units without a currency symbol.
4. **Discount Formatting**: `discount_rate` (values `0.00` to `0.30`) is treated as a decimal rate and formatted consistently as a percentage (`0.0%` to `30.0%`).
5. **Non-Causal Presentation**: Observed relationships (such as lower mean profit at higher discount tiers or rating differences across delivery durations, statuses, and regions) are presented as observed data patterns rather than causal claims.
6. **Data Quality Handling**: The attached CSV contains 5,000 valid rows with 0 missing or invalid values. For robustness with custom CSVs, rows with missing `order_id` or invalid calendar `order_date` are skipped and surfaced in the header quality indicator, while missing numeric fields are excluded from averages rather than coerced to zero.
