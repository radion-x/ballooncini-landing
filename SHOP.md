# Ballooncini orders

The main site serves the shop at `/shop/`. The Sydney WooCommerce site hosts the final card step. Its existing Eway Secure Fields gateway handles card details. Keep the gateway credentials on Balloon Inflation.

## Operating modes

The application reads `BALLOONCINI_STORE_MODE` and `BALLOONCINI_STORE_KEY` at runtime. The Sydney site uses the Ballooncini orders plugin with per-site options `ballooncini_store_mode` and `ballooncini_store_key`. The shared value is a dedicated random 64-character hex signing key. Keep it out of browser code, logs, Git and build arguments.

- Off is the app default.
- Preview enables catalogue, option, delivery and price requests. It keeps the shop out of navigation and sends a noindex header. Anyone with the URL can view it. Personal details and payment are disabled.
- Live requires both the application and the Sydney plugin to be set to `live`. Only Balloon Inflation connects to the existing gateway. The live route uses its standard WooCommerce payment page. No separate Eway configuration is installed on Ballooncini. Eway has not confirmed this particular referral arrangement or statement wording. No Eway sandbox or real charge has been made during setup. Leave the existing production gateway settings alone.

Install the plugin on site 1 only. Run `npm run db:shop` with the main app database configuration before rollout. The migration adds the order table and index without altering lead data. Verify the plugin is active, the API can price a mixed cart and the other regional stores remain unaffected.

## How an order works

1. The shop uses the store's current gift bouquets, table and floor products, arches and garlands. A requested logo upload or price-on-application design goes to the studio for a quote. Optional extras are excluded as standalone items.
2. WooCommerce validates product options and calculates item amounts, Sydney courier rates and time fees. Checkout rechecks the selected delivery window and quoted total.
3. Ballooncini creates a reference starting with BC and records the item summary and total in AUD cents. WooCommerce holds the name, addresses, phone, gift message and delivery instructions. A retry of the same attempt uses the original reference. An unconfirmed attempt may be visible as linking or review.
4. WooCommerce creates one pending guest order. The browser visits its order payment page. The plugin identifies the source on the payment page, Eway description, WooCommerce notifications and invoice emails. WooCommerce may ask the customer to verify their email. It controls delivery, the payment record and refunds.
5. After a successful payment the browser returns to Ballooncini. The server checks the reference, WooCommerce order ID, amount, currency, transaction and refund data. A return URL alone cannot establish payment. No separate Ballooncini receipt is sent.

## Catalogue images

The catalogue uses local product illustrations indexed by the WooCommerce product ID. Each design needs a matching 384, 704 and 1040 pixel square WebP in `public/images/shop`. Use `<id>-<first ten hex characters of the master file SHA256>-<width>.webp`. The 600 pixel supplier photo for 594 uses 384, 480 and 600 instead, with a separate studio backdrop. Replace all three sizes together and remove the previous set for that ID. A new or incomplete set falls back to the supplier image. The colour selector retains the actual supplier swatches. Review the illustration when the supplier changes any inclusions or print.

## Staff and recovery

Open `/admin/orders.html` with the main site dashboard password. Use the Ballooncini reference to find an order or open the linked WooCommerce record. Check the WooCommerce timeline and Eway transaction before retrying anything marked review. Process refunds in WooCommerce. The link between the two admin views requires each site's existing sign-in.

The app polls active orders every five minutes, then daily for up to 120 days. Open a specific order and refresh it for an immediate check. Full refunds and cancellations stop scheduled checks. A lost create response can be recovered by reference. A missing WooCommerce order after an hour needs review.

To pause new orders, put the app back into preview and redeploy. Keep the signing key and reconciliation available. Setting the plugin to preview also blocks payment on outstanding Ballooncini links. Review outstanding orders before doing that. Retain the plugin and order records for existing purchases.

Run `npm test`. Set `BC_TEST_POSTGRES` to a disposable local PostgreSQL connection to include the database tests. These use temporary schemas and a simulated order service. They never send mail or contact the gateway.
