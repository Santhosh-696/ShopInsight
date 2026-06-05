# E-Commerce Customer Analysis Dashboard

A web-based data analytics project for analyzing customer purchasing behavior and sales performance on an online shopping platform. The dashboard turns raw sales data into business insights: monthly trends, top products, customer spending, and country-wise sales.

## Features

- **Upload report** — drag & drop or browse CSV / Excel (XLSX, XLS)
- **Settings** — currency, light/dark theme, dashboard title, top-N charts, animations
- Interactive sales dashboard with KPI cards
- Monthly revenue trend (line chart)
- Top-selling products (bar chart)
- Customer spending analysis (horizontal bar chart)
- Country-wise sales (doughnut chart)
- Category mix (pie chart)
- Top customers table
- Year filter for focused analysis
- Responsive, modern UI
- Charts powered by [Chart.js](https://www.chartjs.org/)

## Technologies

| Layer | Stack |
|-------|--------|
| Frontend | HTML, CSS, JavaScript |
| Charts | Chart.js (CDN) |
| Data | CSV (`data/sales_data.csv`) |
| Analytics (optional) | SQL (`sql/analysis_queries.sql`) |

## Project structure

```
├── index.html          # Dashboard page
├── css/styles.css      # Layout and theme
├── js/app.js           # Data load, aggregation, charts
├── data/sales_data.csv # Sample e-commerce orders
├── sql/analysis_queries.sql
└── README.md
```

## Upload your report

1. Open the dashboard and go to **Upload report** (sidebar) or click **Upload report** in the header.
2. Drop your file or choose **Choose file**.
3. Use any sales report layout—columns are **auto-detected** (Date, Customer, Product, Amount, Country, Qty, etc.). Missing fields are filled in automatically from your data.

Uploaded CSV files are cached in your browser so they reload on the next visit.

## Settings

Click **Settings** in the sidebar or header to change:

- Dashboard title
- Currency (USD, EUR, GBP, INR)
- Theme (dark / light)
- Number of top products & customers shown
- Chart animations

Settings are saved in `localStorage`.

## Getting started

Browsers block loading local CSV files via `file://`. Run a simple local server from the project folder, or **upload your own file** (works without a server):

```bash
npx serve .
```

Then open the URL shown (e.g. `http://localhost:3000`).

Alternatively with Python:

```bash
python -m http.server 8080
```

Open `http://localhost:8080`.

## Using your own data

Upload any CSV or Excel export from your store, CRM, or accounting tool. The dashboard maps common column names automatically and builds any missing fields (order IDs, categories, prices from totals, dates, and more). Revenue uses line totals when present, otherwise `quantity × unit_price`.

## SQL analysis

Import the CSV into SQLite, PostgreSQL, or MySQL and run the queries in `sql/analysis_queries.sql`. Adjust table name and date functions for your database dialect.

## Objectives & outcomes

- Analyze e-commerce customer behavior and sales patterns
- Visualize revenue, products, geography, and spend tiers
- Support decisions on profitable products, loyal customers, and peak periods
- Demonstrate data cleaning concepts, querying, dashboard design, and frontend development

## License

Educational / portfolio use. Sample data is fictional.
