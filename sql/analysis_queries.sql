-- E-Commerce Customer Analysis — Sample SQL Queries
-- Import data/sales_data.csv into your database, then adjust table/column names as needed.
-- Example table: sales (order_id, customer_id, customer_name, country, product, category, quantity, unit_price, order_date)

-- 1. Monthly revenue analysis
SELECT
    DATE_TRUNC('month', order_date::DATE) AS month,
    SUM(quantity * unit_price) AS total_revenue,
    COUNT(DISTINCT order_id) AS order_count
FROM sales
GROUP BY DATE_TRUNC('month', order_date::DATE)
ORDER BY month;

-- 2. Top-selling products by revenue
SELECT
    product,
    category,
    SUM(quantity) AS units_sold,
    SUM(quantity * unit_price) AS total_revenue
FROM sales
GROUP BY product, category
ORDER BY total_revenue DESC
LIMIT 10;

-- 3. Customer spending analysis (lifetime value)
SELECT
    customer_id,
    customer_name,
    country,
    COUNT(DISTINCT order_id) AS total_orders,
    SUM(quantity * unit_price) AS lifetime_spend,
    ROUND(SUM(quantity * unit_price) / COUNT(DISTINCT order_id), 2) AS avg_order_value
FROM sales
GROUP BY customer_id, customer_name, country
ORDER BY lifetime_spend DESC;

-- 4. Country-wise sales
SELECT
    country,
    COUNT(DISTINCT order_id) AS orders,
    COUNT(DISTINCT customer_id) AS customers,
    SUM(quantity * unit_price) AS total_revenue
FROM sales
GROUP BY country
ORDER BY total_revenue DESC;

-- 5. Peak sales periods (by month)
SELECT
    EXTRACT(MONTH FROM order_date::DATE) AS month_num,
    TO_CHAR(order_date::DATE, 'Month') AS month_name,
    SUM(quantity * unit_price) AS revenue
FROM sales
GROUP BY EXTRACT(MONTH FROM order_date::DATE), TO_CHAR(order_date::DATE, 'Month')
ORDER BY revenue DESC;

-- 6. Loyal customers (repeat purchasers)
SELECT
    customer_id,
    customer_name,
    COUNT(DISTINCT order_id) AS order_count
FROM sales
GROUP BY customer_id, customer_name
HAVING COUNT(DISTINCT order_id) > 1
ORDER BY order_count DESC;

-- 7. Category performance
SELECT
    category,
    SUM(quantity * unit_price) AS revenue,
    ROUND(100.0 * SUM(quantity * unit_price) / SUM(SUM(quantity * unit_price)) OVER (), 2) AS revenue_pct
FROM sales
GROUP BY category
ORDER BY revenue DESC;
