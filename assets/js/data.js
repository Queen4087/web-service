/* ==========================================================================
   GROUP 5 TOUR MANAGEMENT — SAMPLE FRONTEND DATA
   All values below are fictional local sample data for prototype display only.
   No database, backend, or live REST API connection is active yet.
   ========================================================================== */

window.TOUR_DATA = {
    user: {
        name: 'Selamawit Bekele',
        firstName: 'Selamawit',
        initials: 'SB',
        role: 'Administrator',
        email: 'selamawit@group5tours.example'
    },

    /* Inline SVG path snippets used across navigation, KPIs, and quick actions */
    icons: {
        dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect>',
        destinations: '<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 1 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle>',
        packages: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>',
        guides: '<circle cx="12" cy="8" r="4"></circle><path d="M5.5 21a6.5 6.5 0 0 1 13 0"></path><path d="M18.5 7.5l2 2-2 2"></path>',
        schedules: '<rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M8 15h.01M12 15h.01M16 15h.01"></path>',
        bookings: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"></path><line x1="13" y1="5" x2="13" y2="19" stroke-dasharray="2 3"></line>',
        participants: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>',
        users: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="M9.5 12l2 2 3.5-4"></path>',
        settings: '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>',
        plus: '<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>',
        eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>',
        edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>',
        trash: '<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>',
        grid: '<rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect>',
        list: '<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>',
        globe: '<circle cx="12" cy="12" r="9"></circle><line x1="3" y1="12" x2="21" y2="12"></line><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"></path>',
        checkCircle: '<circle cx="12" cy="12" r="9"></circle><polyline points="9 12 11 14 15 10"></polyline>',
        pauseCircle: '<circle cx="12" cy="12" r="9"></circle><line x1="10" y1="9" x2="10" y2="15"></line><line x1="14" y1="9" x2="14" y2="15"></line>',
        rotateCcw: '<polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>',
        search: '<circle cx="11" cy="11" r="7"></circle><line x1="20" y1="20" x2="16.2" y2="16.2"></line>',
        x: '<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>',
        calendar: '<rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line>',
        clock: '<circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline>',
        fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line>',
        tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line>',
        mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline>',
        phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"></path>',
        award: '<circle cx="12" cy="8" r="6"></circle><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"></path>',
        userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><polyline points="17 11 19 13 23 9"></polyline>',
        compass: '<circle cx="12" cy="12" r="9"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>',
        alertCircle: '<circle cx="12" cy="12" r="9"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>',
        creditCard: '<rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line>',
        ban: '<circle cx="12" cy="12" r="9"></circle><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"></line>',
        wallet: '<path d="M20 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"></path><path d="M16 14h2"></path><path d="M2 7l2-3h14l2 3"></path>',
        lock: '<rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>',
        shieldOff: '<path d="M19.69 14a6.9 6.9 0 0 0 .31-2V5l-8-3-3.16 1.18"></path><path d="M4.73 4.73L4 5v7c0 6 8 10 8 10a20.29 20.29 0 0 0 5.62-4.38"></path><line x1="1" y1="1" x2="23" y2="23"></line>',
        logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line>',
        barChart: '<line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line>',
        download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line>',
        printer: '<polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect>'
    },

    navigation: [
        {
            group: 'Overview',
            items: [
                { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
                { id: 'guide-dashboard', label: 'My Assigned Tours', icon: 'compass' },
                { id: 'guide-packages', label: 'My Packages', icon: 'packages' },
                { id: 'guide-tasks', label: 'My Tasks', icon: 'schedules' }
            ]
        },
        {
            group: 'Tour Operations',
            items: [
                { id: 'destinations', label: 'Destinations', icon: 'destinations', badge: '0' },
                { id: 'packages', label: 'Tour Packages', icon: 'packages', badge: '0' },
                { id: 'guides', label: 'Tour Guides', icon: 'guides', badge: '0' },
                { id: 'schedules', label: 'Tour Schedules', icon: 'schedules', badge: '0' }
            ]
        },
        {
            group: 'Reservations',
            items: [
                { id: 'bookings', label: 'Bookings', icon: 'bookings', badge: '0' },
                { id: 'payments', label: 'Payments', icon: 'creditCard', badge: '0' },
                { id: 'participants', label: 'Participants', icon: 'participants' },
                { id: 'reports', label: 'Reports & Analytics', icon: 'barChart' }
            ]
        },
        {
            group: 'Administration',
            items: [
                { id: 'users', label: 'User Management', icon: 'users', badge: '0' },
                { id: 'settings', label: 'Settings', icon: 'settings' }
            ]
        }
    ],

    /* Metadata displayed when navigating to not-yet-implemented modules */
    placeholders: {
        participants: {
            title: 'Participants',
            icon: 'participants',
            stage: 'Planned Module',
            description: 'Manage traveler manifests, emergency contact details, nationality summaries, and group check-in rosters per tour departure.',
            features: [
                'Traveler roster per departure',
                'Special requirements tracking',
                'Manifest export preparation',
                'Linked booking references'
            ]
        },
        settings: {
            title: 'Settings',
            icon: 'settings',
            stage: 'Planned Module',
            description: 'Configure organization profile details, booking policies, notification preferences, and external REST API service metadata.',
            features: [
                'Organization & contact details',
                'Default booking & currency rules',
                'Theme & display preferences',
                'API documentation links'
            ]
        }
    },

    stats: [
        {
            id: 'packages',
            label: 'Total Tour Packages',
            /* Populated dynamically from TourPackagesModule (localStorage source of truth) */
            value: 0,
            formatted: '0',
            trend: '0 active',
            comparison: '0 draft',
            icon: 'packages',
            accent: 'primary',
            neutralTrend: true,
            hideTrendArrow: true
        },
        {
            id: 'bookings',
            label: 'Total Bookings',
            /* Populated dynamically from BookingsModule (localStorage source of truth) */
            value: 0,
            formatted: '0',
            trend: '0 confirmed',
            comparison: '0 pending',
            icon: 'bookings',
            accent: 'gold',
            neutralTrend: true,
            hideTrendArrow: true
        },
        {
            id: 'guides',
            label: 'Active Tour Guides',
            /* Populated dynamically from TourGuidesModule (localStorage source of truth) */
            value: 0,
            formatted: '0',
            trend: '0 available',
            comparison: 'of 0 total',
            icon: 'guides',
            accent: 'primary',
            neutralTrend: true,
            hideTrendArrow: true
        },
        {
            id: 'destinations',
            label: 'Registered Destinations',
            /* Populated dynamically from DestinationsModule (localStorage source of truth) */
            value: 0,
            formatted: '0',
            trend: '0 active',
            comparison: 'in 0 regions',
            icon: 'destinations',
            accent: 'gold',
            neutralTrend: true,
            hideTrendArrow: true
        }
    ],

    /* Monthly fictional booking activity for 2026 */
    monthlyAnalytics: [
        { month: 'Jan', fullMonth: 'January 2026', total: 112, confirmed: 94 },
        { month: 'Feb', fullMonth: 'February 2026', total: 96, confirmed: 80 },
        { month: 'Mar', fullMonth: 'March 2026', total: 88, confirmed: 71 },
        { month: 'Apr', fullMonth: 'April 2026', total: 104, confirmed: 87 },
        { month: 'May', fullMonth: 'May 2026', total: 79, confirmed: 65 },
        { month: 'Jun', fullMonth: 'June 2026', total: 72, confirmed: 59 },
        { month: 'Jul', fullMonth: 'July 2026', total: 84, confirmed: 68 },
        { month: 'Aug', fullMonth: 'August 2026', total: 98, confirmed: 82 },
        { month: 'Sep', fullMonth: 'September 2026', total: 126, confirmed: 108 },
        { month: 'Oct', fullMonth: 'October 2026', total: 138, confirmed: 119 },
        { month: 'Nov', fullMonth: 'November 2026', total: 141, confirmed: 123 },
        { month: 'Dec', fullMonth: 'December 2026', total: 146, confirmed: 128 }
    ],

    destinations: [
        {
            id: 'lalibela',
            name: 'Lalibela',
            location: 'Amhara Region, Ethiopia',
            category: 'UNESCO Heritage',
            rating: '4.9',
            tourCount: 12,
            popularity: 'Top booked',
            image: 'assets/images/lalibela.jpg',
            alt: 'The rock-hewn Church of Saint George in Lalibela, Ethiopia, illuminated by warm golden-hour sunlight.',
            description: 'Iconic 12th-century monolithic rock-hewn churches carved directly into volcanic stone, led by Bet Giyorgis.'
        },
        {
            id: 'simien-mountains',
            name: 'Simien Mountains',
            location: 'North Gondar, Ethiopia',
            category: 'National Park',
            rating: '4.8',
            tourCount: 9,
            popularity: 'High demand',
            image: 'assets/images/simien-mountains.jpg',
            alt: 'Sweeping highland escarpments and misty teal valleys of the Simien Mountains National Park in Ethiopia at golden hour.',
            description: 'Dramatic Afro-alpine escarpments, panoramic highland ridges, and guided trekking routes home to gelada troops.'
        },
        {
            id: 'harar',
            name: 'Harar Jugol',
            location: 'Harari Region, Ethiopia',
            category: 'Cultural City',
            rating: '4.7',
            tourCount: 7,
            popularity: 'Rising star',
            image: 'assets/images/harar.jpg',
            alt: 'Historic cobblestone alleyway inside the walled city of Harar Jugol with warm ochre and teal traditional plaster houses.',
            description: 'Centuries-old fortified city famed for vivid alleyways, historic mosques, artisan markets, and evening traditions.'
        },
        {
            id: 'lake-tana',
            name: 'Lake Tana',
            location: 'Bahir Dar, Ethiopia',
            category: 'Lake & Monasteries',
            rating: '4.8',
            tourCount: 10,
            popularity: 'Guest favorite',
            image: 'assets/images/lake-tana.jpg',
            alt: 'Tranquil sunrise over Lake Tana in Bahir Dar with traditional papyrus tankwa reed boats near forested shores.',
            description: 'Ethiopia’s largest lake, dotted with tranquil island monasteries, traditional papyrus boats, and Blue Nile origins.'
        }
    ],

    /* Ethiopian regions available for Destinations Management filters and forms */
    ethiopianRegions: [
        'Amhara Region',
        'Harari Region',
        'Oromia Region',
        'South Ethiopia Region',
        'Tigray Region',
        'Afar Region',
        'Addis Ababa',
        'Sidama Region',
        'Somali Region',
        'Central Ethiopia Region',
        'South West Ethiopia Region',
        'Benishangul-Gumuz Region',
        'Gambela Region',
        'Dire Dawa'
    ],

    /* Local preset destination photography for Add/Edit Destination selection */
    destinationImagePresets: [
        { label: 'Lalibela Churches', src: 'assets/images/lalibela.jpg' },
        { label: 'Simien Escarpment', src: 'assets/images/simien-mountains.jpg' },
        { label: 'Harar Jugol', src: 'assets/images/harar.jpg' },
        { label: 'Lake Tana Sunrise', src: 'assets/images/lake-tana.jpg' },
        { label: 'Bale Mountains', src: 'assets/images/bale-mountains.jpg' },
        { label: 'Konso Terraces', src: 'assets/images/konso.jpg' },
        { label: 'Axum Stelae', src: 'assets/images/axum.jpg' },
        { label: 'Awash Falls', src: 'assets/images/awash.jpg' }
    ],

    /* Seed records for Milestone 2 Destinations Management (demo data persisted in localStorage) */
    destinationRecords: [
        {
            id: 'dest-lalibela',
            name: 'Lalibela',
            city: 'Lalibela Town',
            region: 'Amhara Region',
            shortDescription: 'Iconic 12th-century monolithic rock-hewn churches carved directly into volcanic stone.',
            fullDescription: 'Located in the Lasta Mountains of northern Ethiopia, Lalibela is celebrated for its eleven medieval monolithic churches carved straight out of living red volcanic tuff. Highlights include the cruciform Church of Saint George (Bet Giyorgis), intricate stone courtyards, and vibrant Timket and Genna pilgrimage gatherings that welcome travelers year-round.',
            image: 'assets/images/lalibela.jpg',
            alt: 'The rock-hewn Church of Saint George in Lalibela, Ethiopia, illuminated by warm golden-hour sunlight.',
            packageCount: 12,
            status: 'Active',
            createdDate: '2026-01-14'
        },
        {
            id: 'dest-simien-mountains',
            name: 'Simien Mountains',
            city: 'Debark / North Gondar',
            region: 'Amhara Region',
            shortDescription: 'Dramatic Afro-alpine escarpments, panoramic highland ridges, and guided trekking routes.',
            fullDescription: 'A UNESCO World Heritage Site featuring soaring volcanic plateaus, sheer cliffs plunging over a thousand meters, and rare endemic wildlife including gelada baboons, Walia ibex, and the Ethiopian wolf. Multi-day guided treks connect scenic highland camps between Sankaber, Geech, and Chennek.',
            image: 'assets/images/simien-mountains.jpg',
            alt: 'Sweeping highland escarpments and misty teal valleys of the Simien Mountains National Park in Ethiopia at golden hour.',
            packageCount: 9,
            status: 'Active',
            createdDate: '2026-01-22'
        },
        {
            id: 'dest-harar-jugol',
            name: 'Harar Jugol',
            city: 'Harar Old Town',
            region: 'Harari Region',
            shortDescription: 'Fortified historic city famed for colorful alleyways, mosques, and artisan heritage.',
            fullDescription: 'Encircled by centuries-old stone walls in eastern Ethiopia, Harar Jugol blends Islamic, African, and courtyard architectural traditions. Visitors stroll narrow cobbled lanes lined with ochre, terracotta, and teal plastered homes, explore spice markets and historic shrines, and experience traditional coffee culture.',
            image: 'assets/images/harar.jpg',
            alt: 'Historic cobblestone alleyway inside the walled city of Harar Jugol with warm ochre and teal traditional plaster houses.',
            packageCount: 7,
            status: 'Active',
            createdDate: '2026-02-05'
        },
        {
            id: 'dest-lake-tana',
            name: 'Lake Tana',
            city: 'Bahir Dar',
            region: 'Amhara Region',
            shortDescription: 'Ethiopia’s largest lake with tranquil island monasteries, papyrus boats, and Blue Nile origins.',
            fullDescription: 'Stretching across the highland basin at Bahir Dar, Lake Tana serves as the source of the Blue Nile and shelters over thirty islands with historic painted monasteries such as Ura Kidane Mihret. Boat excursions at sunrise pass traditional tankwa reed canoes, lush papyrus wetlands, and lakeside bird habitats.',
            image: 'assets/images/lake-tana.jpg',
            alt: 'Tranquil sunrise over Lake Tana in Bahir Dar with traditional papyrus tankwa reed boats near forested shores.',
            packageCount: 10,
            status: 'Active',
            createdDate: '2026-02-18'
        },
        {
            id: 'dest-bale-mountains',
            name: 'Bale Mountains',
            city: 'Dinsho / Goba',
            region: 'Oromia Region',
            shortDescription: 'High-altitude Sanetti Plateau, misty Harenna Forest, and premier wildlife conservation routes.',
            fullDescription: 'Spanning dramatic Afro-alpine moorlands, glacial lakes, and southern cloud forest, Bale Mountains National Park hosts the largest population of the endangered Ethiopian wolf alongside mountain nyala and remarkable highland birdlife. Tours combine scenic plateau drives with gentle nature walks from Dinsho.',
            image: 'assets/images/bale-mountains.jpg',
            alt: 'Golden-hour view of the Bale Mountains Sanetti Plateau in Oromia Region with misty peaks and alpine moorland.',
            packageCount: 6,
            status: 'Active',
            createdDate: '2026-03-09'
        },
        {
            id: 'dest-konso',
            name: 'Konso Cultural Landscape',
            city: 'Karat / Konso',
            region: 'South Ethiopia Region',
            shortDescription: 'Centuries-old dry-stone agricultural terraces and fortified hilltop village traditions.',
            fullDescription: 'Recognized by UNESCO for its living cultural heritage, the Konso Cultural Landscape encompasses intricate stone-walled terraces spanning arid hillsides to conserve soil and rainwater. Guided community visits introduce travelers to walled compound architecture, carved wooden waka memorial figures, and woven craft traditions.',
            image: 'assets/images/konso.jpg',
            alt: 'Sweeping dry-stone agricultural terraces and traditional thatched villages in the Konso Cultural Landscape of South Ethiopia.',
            packageCount: 5,
            status: 'Active',
            createdDate: '2026-04-02'
        },
        {
            id: 'dest-axum',
            name: 'Axum',
            city: 'Axum City',
            region: 'Tigray Region',
            shortDescription: 'Ancient Aksumite capital renowned for towering carved granite obelisks and royal tombs.',
            fullDescription: 'Once the center of a powerful ancient trading civilization, Axum preserves monumental granite stelae, subterranean royal chambers, archaeological museums, and historic stone inscriptions. Heritage itineraries highlight the Stelae Park, Queen of Sheba’s Bath, and ancient stone palace foundations.',
            image: 'assets/images/axum.jpg',
            alt: 'Ancient carved granite obelisk standing in the Stelae Park of Axum, Tigray Region, under warm golden afternoon light.',
            packageCount: 4,
            status: 'Active',
            createdDate: '2026-04-21'
        },
        {
            id: 'dest-awash',
            name: 'Awash National Park',
            city: 'Awash Sebat Kilo',
            region: 'Afar Region',
            shortDescription: 'Volcanic Rift Valley savannah featuring the dramatic Awash River gorge and waterfalls.',
            fullDescription: 'Set along the Great Rift Valley where volcanic ridges meet open acacia savannah, Awash National Park features the scenic Awash Falls canyon, thermal springs, and diverse plains wildlife including Beisa oryx and over 400 bird species. Currently paused in this prototype dataset to demonstrate inactive destination status.',
            image: 'assets/images/awash.jpg',
            alt: 'Sunrise over the Awash River canyon waterfall framed by volcanic cliffs and acacia trees in Awash National Park.',
            packageCount: 0,
            status: 'Inactive',
            createdDate: '2026-05-11'
        }
    ],

    /* Seed records for Milestone 3 Tour Packages Management (demo data persisted in localStorage)
       IMPORTANT: References destination IDs only — never duplicates destination objects. */
    tourPackageRecords: [
        {
            id: 'pkg-northern-history',
            name: 'Northern Ethiopia Historical Tour',
            shortDescription: 'Journey through Lalibela’s rock-hewn churches and Axum’s ancient Aksumite obelisks over seven curated days.',
            fullDescription: 'Designed for heritage and architecture travelers, this flagship northern circuit links two UNESCO-listed centers of Ethiopian history. Enjoy privately guided visits to Bet Giyorgis and the Lalibela church clusters before continuing north to Axum’s monumental granite stelae, royal tombs, and archaeological treasures.',
            coverImage: 'assets/images/lalibela.jpg',
            destinationIds: ['dest-lalibela', 'dest-axum'],
            durationDays: 7,
            price: 1480,
            maxParticipants: 12,
            demoBookingCount: 9,
            status: 'Active',
            createdDate: '2026-01-20',
            itinerary: [
                {
                    dayNumber: 1,
                    title: 'Arrival & Orientation in Lalibela',
                    description: 'Check in to highland lodge, attend a traditional coffee ceremony, and preview the historic northern church circuit.',
                    destinationId: 'dest-lalibela'
                },
                {
                    dayNumber: 2,
                    title: 'Northwest Church Cluster Exploration',
                    description: 'Guided walk through Bet Medhane Alem, Bet Maryam, and carved courtyard tunnels with local heritage context.',
                    destinationId: 'dest-lalibela'
                },
                {
                    dayNumber: 3,
                    title: 'Bet Giyorgis & Southeast Cluster',
                    description: 'Visit the iconic cruciform Church of Saint George followed by sunset viewpoints over the Lasta mountains.',
                    destinationId: 'dest-lalibela'
                },
                {
                    dayNumber: 4,
                    title: 'Highland Transfer to Axum',
                    description: 'Travel north to the ancient Aksumite capital with scenic highland stops and an evening orientation stroll.',
                    destinationId: 'dest-axum'
                },
                {
                    dayNumber: 5,
                    title: 'Axum Stelae Park & Royal Tombs',
                    description: 'Explore towering carved granite obelisks, subterranean royal chambers, and ancient stone inscriptions.',
                    destinationId: 'dest-axum'
                },
                {
                    dayNumber: 6,
                    title: 'Archaeological Museum & Heritage Walk',
                    description: 'Discover Aksumite coins, pottery, and the ruins attributed to ancient palaces, followed by artisan workshops.',
                    destinationId: 'dest-axum'
                },
                {
                    dayNumber: 7,
                    title: 'Departure & Trip Wrap-Up',
                    description: 'Morning leisure time for photography and souvenirs before transfer for onward flights.',
                    destinationId: 'dest-axum'
                }
            ]
        },
        {
            id: 'pkg-simien-adventure',
            name: 'Simien Mountains Adventure',
            shortDescription: 'Five-day guided highland trek along sweeping escarpments, gelada habitats, and golden-hour viewpoints.',
            fullDescription: 'Ideal for outdoor enthusiasts seeking dramatic mountain scenery without extreme technical climbs. Trek across Afro-alpine plateaus from Sankaber toward Chennek with experienced local guides, camp logistics, and wildlife observation windows for gelada troops and soaring birds of prey.',
            coverImage: 'assets/images/simien-mountains.jpg',
            destinationIds: ['dest-simien-mountains'],
            durationDays: 5,
            price: 980,
            maxParticipants: 10,
            demoBookingCount: 6,
            status: 'Active',
            createdDate: '2026-02-11',
            itinerary: [
                {
                    dayNumber: 1,
                    title: 'Gateway Arrival & Acclimatization Walk',
                    description: 'Arrive at the Simien foothills, meet your trekking team, and take an easy ridge walk along the escarpment edge.',
                    destinationId: 'dest-simien-mountains'
                },
                {
                    dayNumber: 2,
                    title: 'Sankaber Ridge & Jinbar Waterfall',
                    description: 'Follow panoramic cliff trails overlooking misty valleys while observing gelada baboon troops along the plateau.',
                    destinationId: 'dest-simien-mountains'
                },
                {
                    dayNumber: 3,
                    title: 'Geech Plateau Panorama',
                    description: 'Ascend gently through giant heather and Afro-alpine grasslands toward the famed Imet Gogo viewpoint.',
                    destinationId: 'dest-simien-mountains'
                },
                {
                    dayNumber: 4,
                    title: 'Chennek Escarpment Summit',
                    description: 'Early golden-hour hike to spot endemic Walia ibex and enjoy sweeping ridge views before returning to camp.',
                    destinationId: 'dest-simien-mountains'
                },
                {
                    dayNumber: 5,
                    title: 'Return Descent & Departure',
                    description: 'Scenic morning transfer out of the national park with photo stops along the highland passes.',
                    destinationId: 'dest-simien-mountains'
                }
            ]
        },
        {
            id: 'pkg-eastern-culture',
            name: 'Eastern Ethiopia Cultural Tour',
            shortDescription: 'Four immersive days wandering the fortified lanes, spice markets, and artisan homes of Harar Jugol.',
            fullDescription: 'Step into one of East Africa’s most distinctive living heritage cities. This draft itinerary blends guided walks through Harar Jugol’s colorful alleys, historic mosques, traditional houses, local basket-weaving cooperatives, and curated culinary experiences featuring celebrated Harari coffee.',
            coverImage: 'assets/images/harar.jpg',
            destinationIds: ['dest-harar-jugol'],
            durationDays: 4,
            price: 690,
            maxParticipants: 14,
            demoBookingCount: 4,
            status: 'Draft',
            createdDate: '2026-03-16',
            itinerary: [
                {
                    dayNumber: 1,
                    title: 'Arrival & Old Town Gate Walk',
                    description: 'Enter Harar Jugol through historic stone gates and enjoy a warm welcome walk during golden hour.',
                    destinationId: 'dest-harar-jugol'
                },
                {
                    dayNumber: 2,
                    title: 'Alleyways, Mosques & Artisan Markets',
                    description: 'Explore traditional whitewashed and ochre plaster homes, historic shrines, and bustling spice markets.',
                    destinationId: 'dest-harar-jugol'
                },
                {
                    dayNumber: 3,
                    title: 'Coffee Heritage & Craft Cooperatives',
                    description: 'Hands-on coffee roasting demonstration, basketry visits, and curated evening cultural dinner.',
                    destinationId: 'dest-harar-jugol'
                },
                {
                    dayNumber: 4,
                    title: 'Morning Bazaar & Departure',
                    description: 'Final stroll for textiles and spices before transfer for departure.',
                    destinationId: 'dest-harar-jugol'
                }
            ]
        },
        {
            id: 'pkg-lake-tana-discovery',
            name: 'Lake Tana Discovery',
            shortDescription: 'Relaxed three-day lakeside getaway exploring island monasteries, papyrus reed boats, and Blue Nile origins.',
            fullDescription: 'A serene introduction to Ethiopia’s largest lake around Bahir Dar. Cruise past forested peninsulas and traditional tankwa reed canoes, visit centuries-old painted island monasteries, and unwind by calm waterfront viewpoints overlooking the source of the Blue Nile.',
            coverImage: 'assets/images/lake-tana.jpg',
            destinationIds: ['dest-lake-tana'],
            durationDays: 3,
            price: 420,
            maxParticipants: 16,
            demoBookingCount: 8,
            status: 'Active',
            createdDate: '2026-04-08',
            itinerary: [
                {
                    dayNumber: 1,
                    title: 'Bahir Dar Arrival & Sunset Promenade',
                    description: 'Settle along the palm-lined shore and enjoy an introductory sunset boat ride past tankwa reed canoes.',
                    destinationId: 'dest-lake-tana'
                },
                {
                    dayNumber: 2,
                    title: 'Island Monasteries Excursion',
                    description: 'Full-day cruise to Zege Peninsula and historic monasteries adorned with vivid religious murals and lush coffee forests.',
                    destinationId: 'dest-lake-tana'
                },
                {
                    dayNumber: 3,
                    title: 'Blue Nile Outlet & Departure',
                    description: 'Morning visit to the Lake Tana outlet and birdwatching wetlands before onward departure.',
                    destinationId: 'dest-lake-tana'
                }
            ]
        }
    ],

    /* Options and presets for Milestone 4 Tour Guides Management */
    guideLanguageOptions: [
        'Amharic',
        'English',
        'Afaan Oromo',
        'Tigrigna',
        'French',
        'German',
        'Italian',
        'Spanish',
        'Arabic',
        'Mandarin'
    ],

    guideSpecialtyOptions: [
        'Heritage & History',
        'Rock-Hewn Churches',
        'Northern Circuit',
        'Trekking & Mountains',
        'Wildlife & Birding',
        'Eco-Tourism',
        'Cultural Immersion',
        'Culinary & Coffee Tours',
        'Eastern Circuit',
        'Southern Circuit',
        'Archaeology',
        'Photography Tours',
        'Lake & Monasteries'
    ],

    guidePortraitPresets: [
        { label: 'Guide Portrait 1', src: 'assets/images/guide-abebe.jpg' },
        { label: 'Guide Portrait 2', src: 'assets/images/guide-tigist.jpg' },
        { label: 'Guide Portrait 3', src: 'assets/images/guide-kedir.jpg' },
        { label: 'Guide Portrait 4', src: 'assets/images/guide-hiwot.jpg' },
        { label: 'Guide Portrait 5', src: 'assets/images/guide-dawit.jpg' },
        { label: 'Guide Portrait 6', src: 'assets/images/guide-bethlehem.jpg' }
    ],

    /* Seed records for Milestone 4 Tour Guides Management (fictional Ethiopian demo data)
       SECURITY NOTE: Guide professional profiles are separate from future login accounts.
       `userId` is reserved (null) for future PHP backend linking — never store passwords here. */
    tourGuideRecords: [
        {
            id: 'guide-abebe-kassa',
            userId: null,
            fullName: 'Abebe Kassa',
            email: 'abebe.kassa@group5tours.example',
            phone: '+251 900 104 201',
            profileImage: 'assets/images/guide-abebe.jpg',
            bio: 'Senior heritage specialist with over a decade leading northern historic circuits across Lalibela, Gondar, and Axum. Known for calm logistics and deep storytelling around rock-hewn architecture and medieval manuscripts.',
            yearsExperience: 11,
            languages: ['Amharic', 'English', 'French'],
            specialties: ['Heritage & History', 'Rock-Hewn Churches', 'Northern Circuit'],
            certifications: 'MoT Licensed National Guide #ET-1042, Wilderness First Aid',
            availability: 'Available',
            status: 'Active',
            dateAdded: '2026-01-10'
        },
        {
            id: 'guide-tigist-alemayehu',
            userId: null,
            fullName: 'Tigist Alemayehu',
            email: 'tigist.alemayehu@group5tours.example',
            phone: '+251 900 104 202',
            profileImage: 'assets/images/guide-tigist.jpg',
            bio: 'Mountain trekking leader and conservation educator specializing in the Simien and Bale highlands. Designs low-impact itineraries focused on endemic wildlife habitats and safe altitude acclimatization.',
            yearsExperience: 8,
            languages: ['Amharic', 'English', 'German'],
            specialties: ['Trekking & Mountains', 'Wildlife & Birding', 'Eco-Tourism'],
            certifications: 'Highland Trek Leader Certificate, Leave No Trace Trainer',
            availability: 'Available',
            status: 'Active',
            dateAdded: '2026-01-28'
        },
        {
            id: 'guide-kedir-mohammed',
            userId: null,
            fullName: 'Kedir Mohammed',
            email: 'kedir.mohammed@group5tours.example',
            phone: '+251 900 104 203',
            profileImage: 'assets/images/guide-kedir.jpg',
            bio: 'Cultural historian based in eastern Ethiopia focusing on Harar Jugol’s fortified lanes, artisan cooperatives, spice bazaars, and traditional coffee ceremonies.',
            yearsExperience: 9,
            languages: ['Afaan Oromo', 'Amharic', 'English', 'Arabic'],
            specialties: ['Cultural Immersion', 'Culinary & Coffee Tours', 'Eastern Circuit'],
            certifications: 'Harari Regional Heritage Guide Permit',
            availability: 'On Tour',
            status: 'Active',
            dateAdded: '2026-02-14'
        },
        {
            id: 'guide-hiwot-gebremichael',
            userId: null,
            fullName: 'Hiwot Gebremichael',
            email: 'hiwot.g@group5tours.example',
            phone: '+251 900 104 204',
            profileImage: 'assets/images/guide-hiwot.jpg',
            bio: 'Archaeology-trained guide leading curated heritage and documentary photography journeys throughout Tigray and northern Ethiopia with strong scholarly grounding.',
            yearsExperience: 6,
            languages: ['Tigrigna', 'Amharic', 'English', 'Italian'],
            specialties: ['Heritage & History', 'Archaeology', 'Photography Tours'],
            certifications: 'Aksumite Heritage Specialist Diploma',
            availability: 'Available',
            status: 'Active',
            dateAdded: '2026-03-04'
        },
        {
            id: 'guide-dawit-tadesse',
            userId: null,
            fullName: 'Dawit Tadesse',
            email: 'dawit.tadesse@group5tours.example',
            phone: '+251 900 104 205',
            profileImage: 'assets/images/guide-dawit.jpg',
            bio: 'Veteran naturalist and birding guide covering the Great Rift Valley, Bale Mountains, and southern cultural corridors. Fluent in field safety and wildlife observation etiquette.',
            yearsExperience: 14,
            languages: ['Amharic', 'English', 'Afaan Oromo'],
            specialties: ['Wildlife & Birding', 'Trekking & Mountains', 'Southern Circuit'],
            certifications: 'Senior Ornithology Field Guide, First Responder',
            availability: 'Unavailable',
            status: 'Active',
            dateAdded: '2026-03-22'
        },
        {
            id: 'guide-bethlehem-worku',
            userId: null,
            fullName: 'Bethlehem Worku',
            email: 'bethlehem.worku@group5tours.example',
            phone: '+251 900 104 206',
            profileImage: 'assets/images/guide-bethlehem.jpg',
            bio: 'Lakeside storyteller and travel photographer curating slow-paced journeys around Lake Tana, island monasteries, and Bahir Dar markets. Currently paused for seasonal sabbatical.',
            yearsExperience: 5,
            languages: ['Amharic', 'English', 'Spanish'],
            specialties: ['Lake & Monasteries', 'Cultural Immersion', 'Photography Tours'],
            certifications: '',
            availability: 'Unavailable',
            status: 'Inactive',
            dateAdded: '2026-04-15'
        }
    ],

    /* Seed records for Milestone 5 Tour Scheduling & Guide Assignment (persisted in g5-tour-schedules-v1)
       Stores packageId & guideId references ONLY — never duplicates package, destination, or guide objects. */
    tourScheduleRecords: [
        {
            id: 'SCH-2026-001',
            packageId: 'pkg-northern-history',
            departureDate: '2026-12-25',
            returnDate: '2026-12-31',
            guideId: 'guide-kedir-mohammed',
            maxParticipants: 12,
            bookedParticipants: 8,
            status: 'Ongoing',
            notes: 'Departing Addis Ababa Bole domestic gate 07:30 EAT. All northern lodge vouchers confirmed (demo).',
            createdDate: '2026-11-28'
        },
        {
            id: 'SCH-2026-002',
            packageId: 'pkg-simien-adventure',
            departureDate: '2027-01-05',
            returnDate: '2027-01-09',
            guideId: 'guide-tigist-alemayehu',
            maxParticipants: 10,
            bookedParticipants: 6,
            status: 'Upcoming',
            notes: 'Highland camping gear briefing scheduled the evening before departure in Gondar (demo).',
            createdDate: '2026-12-06'
        },
        {
            id: 'SCH-2026-003',
            packageId: 'pkg-lake-tana-discovery',
            departureDate: '2027-01-12',
            returnDate: '2027-01-14',
            guideId: 'guide-abebe-kassa',
            maxParticipants: 16,
            bookedParticipants: 11,
            status: 'Upcoming',
            notes: 'Private sunrise boat transfer reserved at Bahir Dar lakeside pier (demo).',
            createdDate: '2026-12-10'
        },
        {
            id: 'SCH-2026-004',
            packageId: 'pkg-eastern-culture',
            departureDate: '2026-11-10',
            returnDate: '2026-11-13',
            guideId: 'guide-hiwot-gebremichael',
            maxParticipants: 14,
            bookedParticipants: 14,
            status: 'Completed',
            notes: 'Full-capacity heritage departure completed smoothly with positive guest feedback (demo).',
            createdDate: '2026-10-18'
        }
    ],

    /* Seed records for Milestone 6 Bookings Management (persisted in g5-bookings-v1)
       References scheduleId ONLY — never duplicates package, destination, guide, or schedule objects.
       Capacity sums match seed tourScheduleRecords exactly:
         SCH-2026-001: 4 + 4 = 8 / 12
         SCH-2026-002: 4 + 2 = 6 / 10 (plus 1 cancelled booking BK-2026-1009 contributing 0)
         SCH-2026-003: 6 + 5 = 11 / 16
         SCH-2026-004: 8 + 6 = 14 / 14 (Completed) */
    bookingRecords: [
        {
            id: 'BK-2026-1001',
            customerName: 'Dawit Tesfaye',
            email: 'dawit.tesfaye@example.com',
            phone: '+251 900 210 101',
            scheduleId: 'SCH-2026-001',
            participants: 4,
            bookingDate: '2026-12-04',
            unitPrice: 1480,
            totalAmount: 5920,
            amountPaid: 5920,
            outstandingBalance: 0,
            bookingStatus: 'Confirmed',
            paymentStatus: 'Paid',
            notes: 'Family group requesting adjacent lodge rooms in Lalibela (demo).'
        },
        {
            id: 'BK-2026-1002',
            customerName: 'Hannah Lindqvist',
            email: 'hannah.lindqvist@example.com',
            phone: '+46 70 000 1002',
            scheduleId: 'SCH-2026-001',
            participants: 4,
            bookingDate: '2026-12-09',
            unitPrice: 1480,
            totalAmount: 5920,
            amountPaid: 3000,
            outstandingBalance: 2920,
            bookingStatus: 'Confirmed',
            paymentStatus: 'Partially Paid',
            notes: '50% deposit received; balance due prior to briefing (demo).'
        },
        {
            id: 'BK-2026-1003',
            customerName: 'Yohannes Mekonnen',
            email: 'yohannes.m@example.com',
            phone: '+251 900 210 103',
            scheduleId: 'SCH-2026-002',
            participants: 4,
            bookingDate: '2026-12-12',
            unitPrice: 980,
            totalAmount: 3920,
            amountPaid: 3920,
            outstandingBalance: 0,
            bookingStatus: 'Confirmed',
            paymentStatus: 'Paid',
            notes: 'Vegetarian meals noted for trekking camp days (demo).'
        },
        {
            id: 'BK-2026-1004',
            customerName: 'Claire Dubois',
            email: 'claire.dubois@example.com',
            phone: '+33 6 00 00 1004',
            scheduleId: 'SCH-2026-002',
            participants: 2,
            bookingDate: '2026-12-18',
            unitPrice: 980,
            totalAmount: 1960,
            amountPaid: 0,
            outstandingBalance: 1960,
            bookingStatus: 'Pending',
            paymentStatus: 'Unpaid',
            notes: 'Awaiting invoice transfer confirmation (demo).'
        },
        {
            id: 'BK-2026-1005',
            customerName: 'Rahel Alemu',
            email: 'rahel.alemu@example.com',
            phone: '+251 900 210 105',
            scheduleId: 'SCH-2026-003',
            participants: 6,
            bookingDate: '2026-12-19',
            unitPrice: 420,
            totalAmount: 2520,
            amountPaid: 1200,
            outstandingBalance: 1320,
            bookingStatus: 'Confirmed',
            paymentStatus: 'Partially Paid',
            notes: 'Morning departure from Bahir Dar hotel pier confirmed (demo).'
        },
        {
            id: 'BK-2026-1006',
            customerName: 'Daniel Osei',
            email: 'daniel.osei@example.com',
            phone: '+233 24 000 1006',
            scheduleId: 'SCH-2026-003',
            participants: 5,
            bookingDate: '2026-12-22',
            unitPrice: 420,
            totalAmount: 2100,
            amountPaid: 0,
            outstandingBalance: 2100,
            bookingStatus: 'Pending',
            paymentStatus: 'Unpaid',
            notes: 'Hold pending airline arrival itinerary (demo).'
        },
        {
            id: 'BK-2026-1007',
            customerName: 'Samuel Girma',
            email: 'samuel.girma@example.com',
            phone: '+251 900 210 107',
            scheduleId: 'SCH-2026-004',
            participants: 8,
            bookingDate: '2026-10-22',
            unitPrice: 690,
            totalAmount: 5520,
            amountPaid: 5520,
            outstandingBalance: 0,
            bookingStatus: 'Completed',
            paymentStatus: 'Paid',
            notes: 'Corporate cultural retreat completed successfully (demo).'
        },
        {
            id: 'BK-2026-1008',
            customerName: 'Meron Desta',
            email: 'meron.desta@example.com',
            phone: '+251 900 210 108',
            scheduleId: 'SCH-2026-004',
            participants: 6,
            bookingDate: '2026-10-29',
            unitPrice: 690,
            totalAmount: 4140,
            amountPaid: 4140,
            outstandingBalance: 0,
            bookingStatus: 'Completed',
            paymentStatus: 'Paid',
            notes: 'Completed with full Harar Old Town heritage walk (demo).'
        },
        {
            id: 'BK-2026-1009',
            customerName: 'Kenji Takahashi',
            email: 'kenji.t@example.com',
            phone: '+81 90 0000 1009',
            scheduleId: 'SCH-2026-002',
            participants: 2,
            bookingDate: '2026-12-10',
            unitPrice: 980,
            totalAmount: 1960,
            amountPaid: 0,
            outstandingBalance: 0,
            bookingStatus: 'Cancelled',
            paymentStatus: 'Refunded',
            notes: 'Cancelled due to flight rescheduling; seats released automatically (demo).'
        }
    ],

    /* Seed records for Milestone 8 Staff User Management (persisted in g5-users-v1)
       SECURITY NOTE: NO plaintext passwords stored here. `demoAuthToken` stores a
       non-cryptographic prototype digest of classroom demo passphrase ONLY.
       Real authentication (password_hash / password_verify + PHP sessions) comes later. */
    staffUserRecords: [
        {
            id: 'usr-admin-01',
            fullName: 'Selamawit Bekele',
            email: 'admin@group5tours.example',
            role: 'Admin',
            status: 'Active',
            guideId: null,
            demoAuthToken: 'djb2:3879626164',
            createdDate: '2026-01-05'
        },
        {
            id: 'usr-manager-01',
            fullName: 'Dawit Lemma',
            email: 'manager@group5tours.example',
            role: 'Manager',
            status: 'Active',
            guideId: null,
            demoAuthToken: 'djb2:3879626164',
            createdDate: '2026-01-12'
        },
        {
            id: 'usr-guide-01',
            fullName: 'Kedir Mohammed',
            email: 'kedir.mohammed@group5tours.example',
            role: 'Tour Guide',
            status: 'Active',
            guideId: 'guide-kedir-mohammed',
            demoAuthToken: 'djb2:3879626164',
            createdDate: '2026-02-14'
        },
        {
            id: 'usr-guide-02',
            fullName: 'Abebe Kassa',
            email: 'abebe.kassa@group5tours.example',
            role: 'Tour Guide',
            status: 'Active',
            guideId: 'guide-abebe-kassa',
            demoAuthToken: 'djb2:3879626164',
            createdDate: '2026-01-10'
        }
    ],

    recentBookings: [
        {
            ref: 'G5-2026-1048',
            customer: 'Dawit Tesfaye',
            origin: 'Addis Ababa, ET',
            package: 'Lalibela Heritage Escape (4 Days)',
            date: 'Dec 28, 2026',
            participants: 4,
            status: 'Confirmed'
        },
        {
            ref: 'G5-2026-1047',
            customer: 'Hannah Lindqvist',
            origin: 'Stockholm, SE',
            package: 'Simien Highlands Trek (6 Days)',
            date: 'Dec 26, 2026',
            participants: 2,
            status: 'Confirmed'
        },
        {
            ref: 'G5-2026-1046',
            customer: 'Yohannes Mekonnen',
            origin: 'Hawassa, ET',
            package: 'Lake Tana & Blue Nile Falls (3 Days)',
            date: 'Dec 24, 2026',
            participants: 6,
            status: 'Pending'
        },
        {
            ref: 'G5-2026-1045',
            customer: 'Claire Dubois',
            origin: 'Lyon, FR',
            package: 'Harar Jugol Cultural Walk (3 Days)',
            date: 'Dec 22, 2026',
            participants: 3,
            status: 'Pending'
        },
        {
            ref: 'G5-2026-1044',
            customer: 'Samuel Girma',
            origin: 'Adama, ET',
            package: 'Northern Historic Circuit (8 Days)',
            date: 'Dec 20, 2026',
            participants: 5,
            status: 'Confirmed'
        },
        {
            ref: 'G5-2026-1043',
            customer: 'Kenji Takahashi',
            origin: 'Osaka, JP',
            package: 'Gondar & Simien Panorama (5 Days)',
            date: 'Dec 18, 2026',
            participants: 2,
            status: 'Cancelled'
        },
        {
            ref: 'G5-2026-1042',
            customer: 'Rahel Alemu',
            origin: 'Bahir Dar, ET',
            package: 'Lake Tana Island Monasteries (2 Days)',
            date: 'Dec 15, 2026',
            participants: 8,
            status: 'Confirmed'
        },
        {
            ref: 'G5-2026-1041',
            customer: 'Daniel Osei',
            origin: 'Accra, GH',
            package: 'Lalibela & Harar Highlights (7 Days)',
            date: 'Dec 12, 2026',
            participants: 3,
            status: 'Pending'
        }
    ],

    quickActions: [
        {
            id: 'qa-package',
            title: 'Create Tour Package',
            description: 'Draft itinerary, pricing, and capacity',
            icon: 'packages',
            targetView: 'packages'
        },
        {
            id: 'qa-destination',
            title: 'Add Destination',
            description: 'Register a new Ethiopian landmark',
            icon: 'destinations',
            targetView: 'destinations'
        },
        {
            id: 'qa-guide',
            title: 'Register Tour Guide',
            description: 'Onboard a licensed regional guide',
            icon: 'guides',
            targetView: 'guides'
        },
        {
            id: 'qa-assign-guide',
            title: 'Assign Tour Guide',
            description: 'Assign a guide to a package & departure',
            icon: 'schedules',
            targetView: 'schedules'
        },
        {
            id: 'qa-bookings',
            title: 'View Bookings',
            description: 'Review pending & confirmed trips',
            icon: 'bookings',
            targetView: 'bookings'
        }
    ],

    notifications: [
        {
            id: 'n1',
            title: 'New Booking Request',
            description: 'Yohannes Mekonnen requested 6 seats for Lake Tana & Blue Nile Falls.',
            time: '18 min ago',
            unread: true
        },
        {
            id: 'n2',
            title: 'Guide Assignment Updated',
            description: 'Abebe Kassa was marked available for the December Lalibela departure.',
            time: '2 hours ago',
            unread: true
        },
        {
            id: 'n3',
            title: 'Peak Season Notice',
            description: 'Timket travel inquiries are projected to rise across heritage packages.',
            time: 'Yesterday',
            unread: true
        },
        {
            id: 'n4',
            title: 'Prototype Reminder',
            description: 'All figures on this dashboard come from local sample JavaScript data.',
            time: '2 days ago',
            unread: false
        }
    ]
};
