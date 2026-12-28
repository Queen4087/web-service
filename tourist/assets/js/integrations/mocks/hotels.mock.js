/* ==========================================================================
   GROUP 2 — HOTEL MANAGEMENT MOCK ADAPTER (STAGE B)
   Fictional demonstration data ONLY. Never represents real partner API data.
   Every response strictly returns `{ source: "mock", isMock: true, data }`.
   ========================================================================== */

(function () {
    'use strict';

    const HOTELS = Object.freeze([
        {
            id: 'mock-hotel-01',
            name: 'Entoto Heritage Lodge (Demo)',
            city: 'Addis Ababa',
            region: 'Addis Ababa',
            address: 'Bole Heights District (Sample Address)',
            starRating: 4,
            startingPrice: 120.00,
            currency: 'USD',
            description: 'Fictional boutique hotel designed for travelers beginning or concluding their Ethiopian itinerary.',
            amenities: ['Free Wi-Fi', 'Airport Shuttle', 'Breakfast Included', 'Courtyard Garden'],
            imageUrl: '../assets/images/konso.jpg',
            imageAlt: 'Highland boutique lodge architecture (sample image)',
            roomTypes: [
                { id: 'mock-room-101', name: 'Deluxe Highland King', capacity: 2, pricePerNight: 120.00, currency: 'USD', availableRooms: 5 },
                { id: 'mock-room-102', name: 'Executive Twin Suite', capacity: 2, pricePerNight: 165.00, currency: 'USD', availableRooms: 3 },
                { id: 'mock-room-103', name: 'Family Panorama Room', capacity: 4, pricePerNight: 215.00, currency: 'USD', availableRooms: 2 }
            ],
            supportsReservation: false
        },
        {
            id: 'mock-hotel-02',
            name: 'Simien Summit Eco-Lodge (Demo)',
            city: 'Debark',
            region: 'Amhara Region',
            address: 'Escarpment Trailhead (Sample Address)',
            starRating: 4,
            startingPrice: 145.00,
            currency: 'USD',
            description: 'Fictional eco-lodge perched near dramatic mountain ridges with stone fireplaces and valley vistas.',
            amenities: ['Fireplace', 'Mountain Views', 'Guided Trail Access', 'Hot Water'],
            imageUrl: '../assets/images/simien-mountains.jpg',
            imageAlt: 'Simien Mountains ridge lodge view (sample image)',
            roomTypes: [
                { id: 'mock-room-201', name: 'Cliffside Tukul Cabin', capacity: 2, pricePerNight: 145.00, currency: 'USD', availableRooms: 4 },
                { id: 'mock-room-202', name: 'Highland Trekker Twin', capacity: 2, pricePerNight: 155.00, currency: 'USD', availableRooms: 6 }
            ],
            supportsReservation: false
        },
        {
            id: 'mock-hotel-03',
            name: 'Rock-Hewn Courtyard Inn (Demo)',
            city: 'Lalibela',
            region: 'Amhara Region',
            address: 'Heritage Quarter (Sample Address)',
            starRating: 3,
            startingPrice: 92.00,
            currency: 'USD',
            description: 'Fictional welcoming stone inn situated near historic walking paths and local artisan markets.',
            amenities: ['Free Wi-Fi', 'Terrace Restaurant', 'Breakfast Included', 'Tour Desk'],
            imageUrl: '../assets/images/lalibela.jpg',
            imageAlt: 'Lalibela heritage stone landscape (sample image)',
            roomTypes: [
                { id: 'mock-room-301', name: 'Standard Courtyard Double', capacity: 2, pricePerNight: 92.00, currency: 'USD', availableRooms: 7 },
                { id: 'mock-room-302', name: 'Superior Valley View', capacity: 3, pricePerNight: 128.00, currency: 'USD', availableRooms: 2 }
            ],
            supportsReservation: false
        },
        {
            id: 'mock-hotel-04',
            name: 'Bale Pines Sanctuary (Demo)',
            city: 'Goba',
            region: 'Oromia Region',
            address: 'Sanetti Access Road (Sample Address)',
            starRating: 4,
            startingPrice: 138.00,
            currency: 'USD',
            description: 'Fictional timber sanctuary surrounded by juniper forest for wildlife observers and photographers.',
            amenities: ['Heating', 'Breakfast Included', 'Birding Decks', 'Parking'],
            imageUrl: '../assets/images/bale-mountains.jpg',
            imageAlt: 'Bale Mountains Sanetti plateau landscape (sample image)',
            roomTypes: [
                { id: 'mock-room-401', name: 'Forest Bungalow', capacity: 2, pricePerNight: 138.00, currency: 'USD', availableRooms: 3 },
                { id: 'mock-room-402', name: 'Family Woodland Suite', capacity: 4, pricePerNight: 198.00, currency: 'USD', availableRooms: 1 }
            ],
            supportsReservation: false
        }
    ]);

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function listHotels(filters) {
        const opts = filters || {};
        const search = String(opts.search || '').trim().toLowerCase();
        const city = String(opts.city || '').trim().toLowerCase();
        const maxPrice = opts.maxPrice !== undefined && opts.maxPrice !== null && opts.maxPrice !== ''
            ? Number(opts.maxPrice)
            : null;

        const filtered = HOTELS.filter((item) => {
            if (city && city !== 'all' && item.city.toLowerCase() !== city) return false;
            if (maxPrice !== null && Number.isFinite(maxPrice) && item.startingPrice > maxPrice) return false;
            if (search) {
                const hay = [item.name, item.city, item.region, item.description, item.amenities.join(' ')].join(' ').toLowerCase();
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

    function getHotelById(id) {
        const target = String(id || '').trim();
        const found = HOTELS.find((item) => item.id === target) || null;
        return Promise.resolve({
            source: 'mock',
            isMock: true,
            data: found ? clone(found) : null
        });
    }

    function listCities() {
        const cities = Array.from(new Set(HOTELS.map((h) => h.city))).sort();
        return Promise.resolve({
            source: 'mock',
            isMock: true,
            data: cities
        });
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.mocks = window.G5Integrations.mocks || {};
    window.G5Integrations.mocks.hotels = Object.freeze({
        listHotels,
        getHotelById,
        listCities
    });
})();
