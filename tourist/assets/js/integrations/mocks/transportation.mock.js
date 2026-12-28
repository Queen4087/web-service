/* ==========================================================================
   GROUP 3 — TAXI / TRANSPORTATION MOCK ADAPTER (STAGE B)
   Fictional demonstration data ONLY. Never represents real partner API data.
   Every response strictly returns `{ source: "mock", isMock: true, data }`.
   ========================================================================== */

(function () {
    'use strict';

    const SERVICES = Object.freeze([
        {
            id: 'mock-trans-01',
            providerName: 'Addis City Meter Taxi (Demo)',
            vehicleType: 'Sedan',
            vehicleModel: 'Toyota Corolla (Sample)',
            passengerCapacity: 4,
            luggageCapacity: 2,
            pickupArea: 'Bole International Airport',
            destinationArea: 'Addis Ababa City Center',
            estimatedFare: 14.00,
            currency: 'USD',
            estimatedDurationMinutes: 25,
            features: ['Air Conditioned', 'Fixed Demo Estimate', 'Licensed Driver'],
            imageUrl: '../assets/images/awash.jpg',
            imageAlt: 'Scenic Ethiopian road journey (sample image)',
            supportsRideRequest: false
        },
        {
            id: 'mock-trans-02',
            providerName: 'Highland 4x4 Expedition Fleet (Demo)',
            vehicleType: 'SUV 4x4',
            vehicleModel: 'Land Cruiser 4x4 (Sample)',
            passengerCapacity: 5,
            luggageCapacity: 5,
            pickupArea: 'Gondar',
            destinationArea: 'Simien Mountains Park Gate',
            estimatedFare: 85.00,
            currency: 'USD',
            estimatedDurationMinutes: 150,
            features: ['Mountain Terrain Ready', 'Roof Rack', 'English-Speaking Driver'],
            imageUrl: '../assets/images/simien-mountains.jpg',
            imageAlt: 'Mountain road toward Simien escarpments (sample image)',
            supportsRideRequest: false
        },
        {
            id: 'mock-trans-03',
            providerName: 'Heritage Group Shuttle (Demo)',
            vehicleType: 'Minivan',
            vehicleModel: 'HiAce Touring Van (Sample)',
            passengerCapacity: 10,
            luggageCapacity: 10,
            pickupArea: 'Lalibela Airport',
            destinationArea: 'Lalibela Heritage Center',
            estimatedFare: 32.00,
            currency: 'USD',
            estimatedDurationMinutes: 40,
            features: ['Group Friendly', 'Airport Meet & Greet', 'Luggage Space'],
            imageUrl: '../assets/images/lalibela.jpg',
            imageAlt: 'Lalibela heritage transfer route (sample image)',
            supportsRideRequest: false
        },
        {
            id: 'mock-trans-04',
            providerName: 'Lakeside Transfer Van (Demo)',
            vehicleType: 'Minivan',
            vehicleModel: 'Touring Van (Sample)',
            passengerCapacity: 7,
            luggageCapacity: 6,
            pickupArea: 'Bahir Dar Airport',
            destinationArea: 'Lake Tana Waterfront',
            estimatedFare: 22.00,
            currency: 'USD',
            estimatedDurationMinutes: 20,
            features: ['Air Conditioned', 'Child Seat Optional', 'Flexible Timing'],
            imageUrl: '../assets/images/lake-tana.jpg',
            imageAlt: 'Lake Tana waterfront route (sample image)',
            supportsRideRequest: false
        }
    ]);

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function listServices(filters) {
        const opts = filters || {};
        const search = String(opts.search || '').trim().toLowerCase();
        const vehicleType = String(opts.vehicleType || '').trim().toLowerCase();
        const pickup = String(opts.pickup || '').trim().toLowerCase();
        const destination = String(opts.destination || '').trim().toLowerCase();

        const filtered = SERVICES.filter((item) => {
            if (vehicleType && vehicleType !== 'all' && item.vehicleType.toLowerCase() !== vehicleType) return false;
            if (pickup && !item.pickupArea.toLowerCase().includes(pickup)) return false;
            if (destination && !item.destinationArea.toLowerCase().includes(destination)) return false;
            if (search) {
                const hay = [
                    item.providerName,
                    item.vehicleType,
                    item.vehicleModel,
                    item.pickupArea,
                    item.destinationArea
                ].join(' ').toLowerCase();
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

    function getServiceById(id) {
        const target = String(id || '').trim();
        const found = SERVICES.find((item) => item.id === target) || null;
        return Promise.resolve({
            source: 'mock',
            isMock: true,
            data: found ? clone(found) : null
        });
    }

    function estimateFare(query) {
        const opts = query || {};
        const pickup = String(opts.pickup || '').trim().toLowerCase();
        const destination = String(opts.destination || '').trim().toLowerCase();
        const passengers = Math.max(1, Number(opts.passengers || 1));

        const match = SERVICES.find((item) => {
            const pOk = !pickup || item.pickupArea.toLowerCase().includes(pickup);
            const dOk = !destination || item.destinationArea.toLowerCase().includes(destination);
            const capOk = item.passengerCapacity >= passengers;
            return pOk && dOk && capOk;
        }) || null;

        return Promise.resolve({
            source: 'mock',
            isMock: true,
            data: match
                ? {
                    serviceId: match.id,
                    pickupArea: match.pickupArea,
                    destinationArea: match.destinationArea,
                    vehicleType: match.vehicleType,
                    estimatedFare: match.estimatedFare,
                    currency: match.currency,
                    estimatedDurationMinutes: match.estimatedDurationMinutes,
                    note: 'Mock fare estimate for demonstration only. Confirm actual pricing once Group 3 provides its live API.'
                }
                : null
        });
    }

    window.G5Integrations = window.G5Integrations || {};
    window.G5Integrations.mocks = window.G5Integrations.mocks || {};
    window.G5Integrations.mocks.transportation = Object.freeze({
        listServices,
        getServiceById,
        estimateFare
    });
})();
