require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const emailRoutes = require('./routes/email');
const aiRoutes = require('./routes/ai');
const callbackRoutes = require('./routes/callbacks');
const initDatabase = require('./db/init');

const app = express();
const PORT = process.env.PORT || 3000;

// Keep the shop same-origin, separate from the older cross-origin enquiry endpoints.
const shop = require('./routes/shop')(require('./db/pool'));
app.use('/api/shop', shop);
app.use(['/shop', '/admin/orders.html'], (req, res, next) => {
    if (!shop.live || req.baseUrl.startsWith('/admin')) res.set('X-Robots-Tag', 'noindex');
    res.set({ 'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; img-src 'self' https://ballooninflation.com.au; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com" });
    next();
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Security headers
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
});

app.use(require('./routes/sitePages')(shop.live));

// These image URLs include a content hash. Cached versions can survive redeployments.
app.use('/images/shop', express.static(path.join(__dirname, 'public/images/shop'), {
    maxAge: '1y', immutable: true, index: false
}));

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Health check endpoint (for Coolify/Docker health checks)
app.get('/health', (req, res) => {
    res.status(200).json({ 
        status: 'ok', 
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    });
});

// API Routes
app.use('/api', emailRoutes);
app.use('/api', aiRoutes);
app.use('/api', callbackRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: 'Something went wrong!' });
});

// Initialize database and start server
(async () => {
    try {
        await initDatabase();
        console.log('✅ Database initialized successfully');
    } catch (error) {
        console.error('❌ Database initialization failed:', error);
        process.exit(1);
    }

    app.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
        console.log(`📧 Email API: http://localhost:${PORT}/api/send-email`);
        console.log(`🤖 AI Chat API: http://localhost:${PORT}/api/chat`);
        console.log(`📞 Callbacks API: http://localhost:${PORT}/api/callbacks`);
        console.log(`🔧 Admin Dashboard: http://localhost:${PORT}/admin/callbacks.html`);
        console.log(`❤️ Health check: http://localhost:${PORT}/health`);
    });
})();

module.exports = app;
