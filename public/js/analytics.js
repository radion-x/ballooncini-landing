(function initializeAnalytics(window, document) {
    'use strict';

    const measurementId = document.currentScript.dataset.measurementId;
    const reportedChatRequests = new Set();
    window.dataLayer = window.dataLayer || [];

    function gtag() {
        window.dataLayer.push(arguments);
    }

    gtag('js', new Date());
    gtag('config', measurementId, {
        allow_google_signals: false,
        allow_ad_personalization_signals: false
    });

    const googleTag = document.createElement('script');
    googleTag.async = true;
    googleTag.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(measurementId);
    document.head.append(googleTag);

    document.addEventListener('click', (event) => {
        if (event.target.closest?.('a[href^="tel:"]')) {
            gtag('event', 'phone_link_click', { send_to: measurementId });
        }
    }, true);

    window.BalloonciniAnalytics = {
        trackEnquiry(enquiryType, { chatReference, waitForDelivery = false } = {}) {
            if (chatReference) {
                if (reportedChatRequests.has(chatReference)) return;
                reportedChatRequests.add(chatReference);
            }

            const params = { send_to: measurementId, enquiry_type: enquiryType };
            if (!waitForDelivery) {
                gtag('event', 'generate_lead', params);
                return;
            }

            return new Promise((resolve) => {
                const timeout = window.setTimeout(resolve, 800);
                gtag('event', 'generate_lead', {
                    ...params,
                    event_callback() {
                        window.clearTimeout(timeout);
                        resolve();
                    },
                    event_timeout: 800
                });
            });
        }
    };
})(window, document);
