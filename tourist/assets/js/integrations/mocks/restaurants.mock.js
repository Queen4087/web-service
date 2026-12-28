/* ==========================================================================
   GROUP 1 — RESTAURANT MANAGEMENT MOCK ADAPTER (STAGE B)
   Fictional demonstration data ONLY. Never represents real partner API data.
   Every response strictly returns `{ source: "mock", isMock: true, data }`.
   ========================================================================== */

(function () {
    'use strict';

    const RESTAURANTS = Object.freeze([
        {
            id: 'mock-rest-01',
            name: 'Zema Habesha Kitchen (Demo)',
            city: 'Addis Ababa',
            region: 'Addis Ababa',
            address: 'Bole Medhanialem Area (Sample Address)',
            cuisine: 'Traditional Ethiopian',
            priceRange: '$$',
            rating: 4.8,
            openingHours: '11:30 AM – 10:30 PM',
            description: 'Fictional sample restaurant highlighting classic injera platters, regional stews, and ceremonial Ethiopian coffee.',
            imageUrl: '../assets/images/harar.jpg',
            imageAlt: 'Colorful Ethiopian culinary district ambience (sample image)',
            menu: [
                { id: 'mock-menu-101', name: 'Royal Fasting Beyaynetu', category: 'Main Dishes', price: 9.50, currency: 'USD', description: 'Assorted lentils, collard greens, and spiced chickpeas served on teff injera.' },
                { id: 'mock-menu-102', name: 'Doro Wat Platter', category: 'Main Dishes', price: 14.00, currency: 'USD', description: 'Slow-simmered berbere chicken stew with boiled egg and ayib cheese.' },
                { id: 'mock-menu-103', name: 'Traditional Coffee Ceremony (For 2)', category: 'Beverages', price: 6.00, currency: 'USD', description: 'Freshly roasted Highland Arabica served with kollo.' }
            ],
            supportsReservation: false,
            supportsFoodOrder: false
        },
        {
            id: 'mock-rest-02',
            name: 'Lalibela Ridge Terrace (Demo)',
            city: 'Lalibela',
            region: 'Amhara Region',
            address: 'Escarpment View Road (Sample Address)',
            cuisine: 'Highland Ethiopian & Fusion',
            priceRange: '$$',
            rating: 4.6,
            openingHours: '07:00 AM – 09:30 PM',
            description: 'Fictional hillside dining venue inspired by the dramatic northern highlands of Lalibela.',
            imageUrl: '../assets/images/lalibela.jpg',
            imageAlt: 'Northern Ethiopian highland terrace view (sample image)',
            menu: [
                { id: 'mock-menu-201', name: 'Highland Tibs Skillet', category: 'Main Dishes', price: 13.50, currency: 'USD', description: 'Sautéed beef strips with rosemary, jalapeño, and caramelized onion.' },
                { id: 'mock-menu-202', name: 'Spiced Shiro Clay Pot', category: 'Main Dishes', price: 8.50, currency: 'USD', description: 'Velvety roasted chickpea stew simmered in traditional clay.' },
                { id: 'mock-menu-203', name: 'Tej Honey Wine Flight', category: 'Beverages', price: 7.50, currency: 'USD', description: 'Sample tasting of sweet and dry Ethiopian honey wine.' }
            ],
            supportsReservation: false,
            supportsFoodOrder: false
        },
        {
            id: 'mock-rest-03',
            name: 'Tana Breeze Cafe & Grill (Demo)',
            city: 'Bahir Dar',
            region: 'Amhara Region',
            address: 'Lakeside Promenade (Sample Address)',
            cuisine: 'Freshwater Seafood & Ethiopian',
            priceRange: '$',
            rating: 4.5,
            openingHours: '08:00 AM – 09:00 PM',
            description: 'Fictional lakeside cafe specializing in grilled Nile tilapia and relaxed morning coffee service.',
            imageUrl: '../assets/images/lake-tana.jpg',
            imageAlt: 'Lake Tana sunrise waterfront (sample image)',
            menu: [
                { id: 'mock-menu-301', name: 'Grilled Lake Tilapia', category: 'Seafood', price: 11.00, currency: 'USD', description: 'Whole herb-grilled tilapia with mitmita lime butter and salad.' },
                { id: 'mock-menu-302', name: 'Avocado & Papaya Spris', category: 'Beverages', price: 4.00, currency: 'USD', description: 'Layered fresh seasonal tropical juice with lime.' },
                { id: 'mock-menu-303', name: 'Chechebsa Breakfast', category: 'Breakfast', price: 6.50, currency: 'USD', description: 'Pan-toasted flatbread tossed in spiced butter and honey.' }
            ],
            supportsReservation: false,
            supportsFoodOrder: false
        },
        {
            id: 'mock-rest-04',
            name: 'Jugol Spice House (Demo)',
            city: 'Harar',
            region: 'Harari Region',
            address: 'Inside Old Walled City (Sample Address)',
            cuisine: 'Harari & Eastern Ethiopian',
            priceRange: '$$',
            rating: 4.7,
            openingHours: '12:00 PM – 10:00 PM',
            description: 'Fictional courtyard eatery celebrating aromatic eastern spices, roasted coffee, and Harari hospitality.',
            imageUrl: '../assets/images/harar.jpg',
            imageAlt: 'Historic walled courtyard in Harar (sample image)',
            menu: [
                { id: 'mock-menu-401', name: 'Harari Hulbat', category: 'Main Dishes', price: 9.00, currency: 'USD', description: 'Whipped fenugreek specialty served warm with flatbread.' },
                { id: 'mock-menu-402', name: 'Spiced Lamb Stew', category: 'Main Dishes', price: 14.50, currency: 'USD', description: 'Slow-cooked lamb in cardamom and clove-scented broth.' },
                { id: 'mock-menu-403', name: 'Cardamom Qahwa', category: 'Beverages', price: 3.50, currency: 'USD', description: 'Aromatic eastern Ethiopian spiced coffee.' }
            ],
            supportsReservation: false,
            supportsFoodOrder: false
        }
    ]);

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function listRestaurants(filters) {
        const opts = filters || {};
        const search = String(opts.search || '').trim().toLowerCase();
        const city = String(opts.city || '').trim().toLowerCase();
        const cuisine = String(opts.cuisine || '').trim().toLowerCase();

        const filtered = RESTAURANTS.filter((item) => {
            if (city && city !== 'all' && item.city.toLowerCase() !== city) return false;
            if (cuisine && cuisine !== 'all' && !item.cuisine.toLowerCase().includes(cuisine)) return false;
            if (search) {
                const hay = [item.name, item.city, item.region, item.cuisine, item.description].join(' ').toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        return Promise.resolve({
            source: 'mock',
            isMock: true,
            data: clone(filtered)
        });
    }

    function getRestaurantById(id) {
        const target = String(id || '').trim();
        const found = RESTAURANTS.find((item) => item.id === target) || null;
        return Promise.resolve({
            source: 'mock',
            isMock: true,
            data: found ? clone(found) : null
        });
    }

    function listLocations() {
        const cities = Array.from(new Set(RESTAURANTS.map((r) => r.city))).sort();
        return Promise.resolve({
            source: 'mock',
            isMock: true,
            data: cities
        });
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.mocks = window.G5Integrations.mocks || {};
    window.G5Integrations.mocks.restaurants = Object.freeze({
        listRestaurants,
        getRestaurantById,
        listLocations
    });
})();
