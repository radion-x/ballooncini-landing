require('dotenv').config();
const { Pool } = require('pg');
const fs = require('node:fs');
const path = require('node:path');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.query(fs.readFileSync(path.join(__dirname, '../migrations/003_ballooncini_orders.sql'), 'utf8'))
    .then(() => console.log('Order table ready'))
    .catch((error) => {
        console.error('Order migration failed', error.code);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
