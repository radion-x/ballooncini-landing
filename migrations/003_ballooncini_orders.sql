BEGIN;
-- Customer addresses, gift messages, gateway data and receipts stay in WooCommerce.
CREATE TABLE IF NOT EXISTS ballooncini_orders (
    reference text PRIMARY KEY CHECK (reference ~ '^BC-[0-9A-F]{16}$'),
    request_hash text NOT NULL,
    woo_id bigint UNIQUE,
    items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array'),
    delivery_day date NOT NULL,
    delivery_slot text NOT NULL,
    shipping integer NOT NULL CHECK (shipping >= 0),
    fees integer NOT NULL,
    tax integer NOT NULL,
    total integer NOT NULL CHECK (total > 0),
    currency text NOT NULL DEFAULT 'AUD' CHECK (currency = 'AUD'),
    woo_status text,
    payment text NOT NULL DEFAULT 'linking'
        CHECK (payment IN ('linking','pending','paid','partially_refunded','refunded','cancelled','failed','review')),
    transaction_id text UNIQUE,
    refunded integer NOT NULL DEFAULT 0 CHECK (refunded BETWEEN 0 AND total),
    created_at timestamptz NOT NULL DEFAULT now(),
    synced_at timestamptz,
    next_check timestamptz DEFAULT now() + interval '2 minutes'
);
CREATE INDEX IF NOT EXISTS ballooncini_orders_next_check ON ballooncini_orders (next_check);
COMMIT;
