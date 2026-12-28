-- ============================================================================
-- Group 5 Tour Management System — Reproducible Demo Seed Data (Milestone 11)
-- All records below are fictional Ethiopian tourism demonstration data.
--
-- IDEMPOTENCY:
--   Every INSERT uses ON DUPLICATE KEY UPDATE so running this file multiple
--   times updates existing seed rows in place without creating duplicates.
--
-- SECURITY NOTE:
--   NO plaintext passwords are stored in this file.
--   Each seeded staff user has a distinct bcrypt hash (cost 10) generated via
--   PHP password_hash(). Replace these demo hashes before any real deployment.
-- ============================================================================

USE `group5_tour_management`;

START TRANSACTION;

-- ----------------------------------------------------------------------------
-- 1. Staff Users (Admin, Manager, Tour Guide)
-- ----------------------------------------------------------------------------
INSERT INTO `users` (`id`, `full_name`, `email`, `password_hash`, `role`, `status`, `created_at`) VALUES
('usr-admin-01', 'Selamawit Bekele', 'admin@group5tours.example', '$2y$10$.ZAkwP0wLxNOy3EJ.07Zz.6HjMpv7ZVx3P4lQVXTg21nne8Blghj.', 'Admin', 'Active', '2026-01-05 09:00:00'),
('usr-manager-01', 'Dawit Lemma', 'manager@group5tours.example', '$2y$10$efodF7ur5sEzsQg2//HPr.4ugt.KGx.KTDFI2SDB5ISEPORpmQ4vq', 'Manager', 'Active', '2026-01-12 09:00:00'),
('usr-guide-01', 'Kedir Mohammed', 'kedir.mohammed@group5tours.example', '$2y$10$hVA0oUshcLUNyip8VrIS.OCf9d7rsIS2jevB74/wcD6qlNLVoa1zK', 'Tour Guide', 'Active', '2026-02-14 09:00:00'),
('usr-guide-02', 'Abebe Kassa', 'abebe.kassa@group5tours.example', '$2y$10$Hihn0LUIssnYDMpYTfmghOS2NTYxv05PDWdptRFwYqbSLz5Q8DZZi', 'Tour Guide', 'Active', '2026-01-10 09:00:00')
ON DUPLICATE KEY UPDATE
    `full_name` = VALUES(`full_name`),
    `email` = VALUES(`email`),
    `password_hash` = VALUES(`password_hash`),
    `role` = VALUES(`role`),
    `status` = VALUES(`status`);

-- ----------------------------------------------------------------------------
-- 2. Destinations (8 Ethiopian Demo Destinations)
-- ----------------------------------------------------------------------------
INSERT INTO `destinations` (`id`, `name`, `city`, `region`, `short_description`, `full_description`, `image_path`, `image_alt`, `status`, `created_at`) VALUES
('dest-lalibela', 'Lalibela', 'Lalibela Town', 'Amhara Region',
 'Iconic 12th-century monolithic rock-hewn churches carved directly into volcanic stone.',
 'Located in the Lasta Mountains of northern Ethiopia, Lalibela is celebrated for its eleven medieval monolithic churches carved straight out of living red volcanic tuff. Highlights include the cruciform Church of Saint George (Bet Giyorgis), intricate stone courtyards, and vibrant Timket and Genna pilgrimage gatherings that welcome travelers year-round.',
 'assets/images/lalibela.jpg',
 'The rock-hewn Church of Saint George in Lalibela, Ethiopia, illuminated by warm golden-hour sunlight.',
 'Active', '2026-01-14 09:00:00'),
('dest-simien-mountains', 'Simien Mountains', 'Debark / North Gondar', 'Amhara Region',
 'Dramatic Afro-alpine escarpments, panoramic highland ridges, and guided trekking routes.',
 'A UNESCO World Heritage Site featuring soaring volcanic plateaus, sheer cliffs plunging over a thousand meters, and rare endemic wildlife including gelada baboons, Walia ibex, and the Ethiopian wolf. Multi-day guided treks connect scenic highland camps between Sankaber, Geech, and Chennek.',
 'assets/images/simien-mountains.jpg',
 'Sweeping highland escarpments and misty teal valleys of the Simien Mountains National Park in Ethiopia at golden hour.',
 'Active', '2026-01-22 09:00:00'),
('dest-harar-jugol', 'Harar Jugol', 'Harar Old Town', 'Harari Region',
 'Fortified historic city famed for colorful alleyways, mosques, and artisan heritage.',
 'Encircled by centuries-old stone walls in eastern Ethiopia, Harar Jugol blends Islamic, African, and courtyard architectural traditions. Visitors stroll narrow cobbled lanes lined with ochre, terracotta, and teal plastered homes, explore spice markets and historic shrines, and experience traditional coffee culture.',
 'assets/images/harar.jpg',
 'Historic cobblestone alleyway inside the walled city of Harar Jugol with warm ochre and teal traditional plaster houses.',
 'Active', '2026-02-05 09:00:00'),
('dest-lake-tana', 'Lake Tana', 'Bahir Dar', 'Amhara Region',
 'Ethiopia''s largest lake with tranquil island monasteries, papyrus boats, and Blue Nile origins.',
 'Stretching across the highland basin at Bahir Dar, Lake Tana serves as the source of the Blue Nile and shelters over thirty islands with historic painted monasteries such as Ura Kidane Mihret. Boat excursions at sunrise pass traditional tankwa reed canoes, lush papyrus wetlands, and lakeside bird habitats.',
 'assets/images/lake-tana.jpg',
 'Tranquil sunrise over Lake Tana in Bahir Dar with traditional papyrus tankwa reed boats near forested shores.',
 'Active', '2026-02-18 09:00:00'),
('dest-bale-mountains', 'Bale Mountains', 'Dinsho / Goba', 'Oromia Region',
 'High-altitude Sanetti Plateau, misty Harenna Forest, and premier wildlife conservation routes.',
 'Spanning dramatic Afro-alpine moorlands, glacial lakes, and southern cloud forest, Bale Mountains National Park hosts the largest population of the endangered Ethiopian wolf alongside mountain nyala and remarkable highland birdlife. Tours combine scenic plateau drives with gentle nature walks from Dinsho.',
 'assets/images/bale-mountains.jpg',
 'Golden-hour view of the Bale Mountains Sanetti Plateau in Oromia Region with misty peaks and alpine moorland.',
 'Active', '2026-03-09 09:00:00'),
('dest-konso', 'Konso Cultural Landscape', 'Karat / Konso', 'South Ethiopia Region',
 'Centuries-old dry-stone agricultural terraces and fortified hilltop village traditions.',
 'Recognized by UNESCO for its living cultural heritage, the Konso Cultural Landscape encompasses intricate stone-walled terraces spanning arid hillsides to conserve soil and rainwater. Guided community visits introduce travelers to walled compound architecture, carved wooden waka memorial figures, and woven craft traditions.',
 'assets/images/konso.jpg',
 'Sweeping dry-stone agricultural terraces and traditional thatched villages in the Konso Cultural Landscape of South Ethiopia.',
 'Active', '2026-04-02 09:00:00'),
('dest-axum', 'Axum', 'Axum City', 'Tigray Region',
 'Ancient Aksumite capital renowned for towering carved granite obelisks and royal tombs.',
 'Once the center of a powerful ancient trading civilization, Axum preserves monumental granite stelae, subterranean royal chambers, archaeological museums, and historic stone inscriptions. Heritage itineraries highlight the Stelae Park, Queen of Sheba''s Bath, and ancient stone palace foundations.',
 'assets/images/axum.jpg',
 'Ancient carved granite obelisk standing in the Stelae Park of Axum, Tigray Region, under warm golden afternoon light.',
 'Active', '2026-04-21 09:00:00'),
('dest-awash', 'Awash National Park', 'Awash Sebat Kilo', 'Afar Region',
 'Volcanic Rift Valley savannah featuring the dramatic Awash River gorge and waterfalls.',
 'Set along the Great Rift Valley where volcanic ridges meet open acacia savannah, Awash National Park features the scenic Awash Falls canyon, thermal springs, and diverse plains wildlife including Beisa oryx and over 400 bird species. Currently paused in this prototype dataset to demonstrate inactive destination status.',
 'assets/images/awash.jpg',
 'Sunrise over the Awash River canyon waterfall framed by volcanic cliffs and acacia trees in Awash National Park.',
 'Inactive', '2026-05-11 09:00:00')
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `city` = VALUES(`city`),
    `region` = VALUES(`region`),
    `short_description` = VALUES(`short_description`),
    `full_description` = VALUES(`full_description`),
    `image_path` = VALUES(`image_path`),
    `image_alt` = VALUES(`image_alt`),
    `status` = VALUES(`status`);

-- ----------------------------------------------------------------------------
-- 3. Tour Packages (4 Demo Packages)
-- ----------------------------------------------------------------------------
INSERT INTO `tour_packages` (`id`, `name`, `short_description`, `full_description`, `cover_image`, `duration_days`, `price`, `max_participants`, `status`, `created_at`) VALUES
('pkg-northern-history', 'Northern Ethiopia Historical Tour',
 'Journey through Lalibela''s rock-hewn churches and Axum''s ancient Aksumite obelisks over seven curated days.',
 'Designed for heritage and architecture travelers, this flagship northern circuit links two UNESCO-listed centers of Ethiopian history. Enjoy privately guided visits to Bet Giyorgis and the Lalibela church clusters before continuing north to Axum''s monumental granite stelae, royal tombs, and archaeological treasures.',
 'assets/images/lalibela.jpg', 7, 1480.00, 12, 'Active', '2026-01-20 09:00:00'),
('pkg-simien-adventure', 'Simien Mountains Adventure',
 'Five-day guided highland trek along sweeping escarpments, gelada habitats, and golden-hour viewpoints.',
 'Ideal for outdoor enthusiasts seeking dramatic mountain scenery without extreme technical climbs. Trek across Afro-alpine plateaus from Sankaber toward Chennek with experienced local guides, camp logistics, and wildlife observation windows for gelada troops and soaring birds of prey.',
 'assets/images/simien-mountains.jpg', 5, 980.00, 10, 'Active', '2026-02-11 09:00:00'),
('pkg-eastern-culture', 'Eastern Ethiopia Cultural Tour',
 'Four immersive days wandering the fortified lanes, spice markets, and artisan homes of Harar Jugol.',
 'Step into one of East Africa''s most distinctive living heritage cities. This draft itinerary blends guided walks through Harar Jugol''s colorful alleys, historic mosques, traditional houses, local basket-weaving cooperatives, and curated culinary experiences featuring celebrated Harari coffee.',
 'assets/images/harar.jpg', 4, 690.00, 14, 'Draft', '2026-03-16 09:00:00'),
('pkg-lake-tana-discovery', 'Lake Tana Discovery',
 'Relaxed three-day lakeside getaway exploring island monasteries, papyrus reed boats, and Blue Nile origins.',
 'A serene introduction to Ethiopia''s largest lake around Bahir Dar. Cruise past forested peninsulas and traditional tankwa reed canoes, visit centuries-old painted island monasteries, and unwind by calm waterfront viewpoints overlooking the source of the Blue Nile.',
 'assets/images/lake-tana.jpg', 3, 420.00, 16, 'Active', '2026-04-08 09:00:00')
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `short_description` = VALUES(`short_description`),
    `full_description` = VALUES(`full_description`),
    `cover_image` = VALUES(`cover_image`),
    `duration_days` = VALUES(`duration_days`),
    `price` = VALUES(`price`),
    `max_participants` = VALUES(`max_participants`),
    `status` = VALUES(`status`);

-- ----------------------------------------------------------------------------
-- 4. Package <-> Destinations (Many-to-Many)
-- ----------------------------------------------------------------------------
INSERT INTO `package_destinations` (`package_id`, `destination_id`, `stop_order`) VALUES
('pkg-northern-history', 'dest-lalibela', 1),
('pkg-northern-history', 'dest-axum', 2),
('pkg-simien-adventure', 'dest-simien-mountains', 1),
('pkg-eastern-culture', 'dest-harar-jugol', 1),
('pkg-lake-tana-discovery', 'dest-lake-tana', 1)
ON DUPLICATE KEY UPDATE
    `stop_order` = VALUES(`stop_order`);

-- ----------------------------------------------------------------------------
-- 5. Package Itineraries (19 Day-by-Day Entries across 4 Packages)
-- ----------------------------------------------------------------------------
INSERT INTO `package_itineraries` (`package_id`, `day_number`, `title`, `description`, `destination_id`) VALUES
('pkg-northern-history', 1, 'Arrival & Orientation in Lalibela', 'Check in to highland lodge, attend a traditional coffee ceremony, and preview the historic northern church circuit.', 'dest-lalibela'),
('pkg-northern-history', 2, 'Northwest Church Cluster Exploration', 'Guided walk through Bet Medhane Alem, Bet Maryam, and carved courtyard tunnels with local heritage context.', 'dest-lalibela'),
('pkg-northern-history', 3, 'Bet Giyorgis & Southeast Cluster', 'Visit the iconic cruciform Church of Saint George followed by sunset viewpoints over the Lasta mountains.', 'dest-lalibela'),
('pkg-northern-history', 4, 'Highland Transfer to Axum', 'Travel north to the ancient Aksumite capital with scenic highland stops and an evening orientation stroll.', 'dest-axum'),
('pkg-northern-history', 5, 'Axum Stelae Park & Royal Tombs', 'Explore towering carved granite obelisks, subterranean royal chambers, and ancient stone inscriptions.', 'dest-axum'),
('pkg-northern-history', 6, 'Archaeological Museum & Heritage Walk', 'Discover Aksumite coins, pottery, and the ruins attributed to ancient palaces, followed by artisan workshops.', 'dest-axum'),
('pkg-northern-history', 7, 'Departure & Trip Wrap-Up', 'Morning leisure time for photography and souvenirs before transfer for onward flights.', 'dest-axum'),
('pkg-simien-adventure', 1, 'Gateway Arrival & Acclimatization Walk', 'Arrive at the Simien foothills, meet your trekking team, and take an easy ridge walk along the escarpment edge.', 'dest-simien-mountains'),
('pkg-simien-adventure', 2, 'Sankaber Ridge & Jinbar Waterfall', 'Follow panoramic cliff trails overlooking misty valleys while observing gelada baboon troops along the plateau.', 'dest-simien-mountains'),
('pkg-simien-adventure', 3, 'Geech Plateau Panorama', 'Ascend gently through giant heather and Afro-alpine grasslands toward the famed Imet Gogo viewpoint.', 'dest-simien-mountains'),
('pkg-simien-adventure', 4, 'Chennek Escarpment Summit', 'Early golden-hour hike to spot endemic Walia ibex and enjoy sweeping ridge views before returning to camp.', 'dest-simien-mountains'),
('pkg-simien-adventure', 5, 'Return Descent & Departure', 'Scenic morning transfer out of the national park with photo stops along the highland passes.', 'dest-simien-mountains'),
('pkg-eastern-culture', 1, 'Arrival & Old Town Gate Walk', 'Enter Harar Jugol through historic stone gates and enjoy a warm welcome walk during golden hour.', 'dest-harar-jugol'),
('pkg-eastern-culture', 2, 'Alleyways, Mosques & Artisan Markets', 'Explore traditional whitewashed and ochre plaster homes, historic shrines, and bustling spice markets.', 'dest-harar-jugol'),
('pkg-eastern-culture', 3, 'Coffee Heritage & Craft Cooperatives', 'Hands-on coffee roasting demonstration, basketry visits, and curated evening cultural dinner.', 'dest-harar-jugol'),
('pkg-eastern-culture', 4, 'Morning Bazaar & Departure', 'Final stroll for textiles and spices before transfer for departure.', 'dest-harar-jugol'),
('pkg-lake-tana-discovery', 1, 'Bahir Dar Arrival & Sunset Promenade', 'Settle along the palm-lined shore and enjoy an introductory sunset boat ride past tankwa reed canoes.', 'dest-lake-tana'),
('pkg-lake-tana-discovery', 2, 'Island Monasteries Excursion', 'Full-day cruise to Zege Peninsula and historic monasteries adorned with vivid religious murals and lush coffee forests.', 'dest-lake-tana'),
('pkg-lake-tana-discovery', 3, 'Blue Nile Outlet & Departure', 'Morning visit to the Lake Tana outlet and birdwatching wetlands before onward departure.', 'dest-lake-tana')
ON DUPLICATE KEY UPDATE
    `title` = VALUES(`title`),
    `description` = VALUES(`description`),
    `destination_id` = VALUES(`destination_id`);

-- ----------------------------------------------------------------------------
-- 6. Tour Guides (6 Fictional Ethiopian Guide Profiles)
-- Links usr-guide-01 -> Kedir Mohammed, usr-guide-02 -> Abebe Kassa
-- ----------------------------------------------------------------------------
INSERT INTO `tour_guides` (`id`, `user_id`, `full_name`, `email`, `phone`, `profile_image`, `bio`, `years_experience`, `languages_json`, `specialties_json`, `certifications`, `availability`, `status`, `created_at`) VALUES
('guide-abebe-kassa', 'usr-guide-02', 'Abebe Kassa', 'abebe.kassa@group5tours.example', '+251 900 104 201', 'assets/images/guide-abebe.jpg',
 'Senior heritage specialist with over a decade leading northern historic circuits across Lalibela, Gondar, and Axum. Known for calm logistics and deep storytelling around rock-hewn architecture and medieval manuscripts.',
 11, '["Amharic","English","French"]', '["Heritage & History","Rock-Hewn Churches","Northern Circuit"]',
 'MoT Licensed National Guide #ET-1042, Wilderness First Aid', 'Available', 'Active', '2026-01-10 09:00:00'),
('guide-tigist-alemayehu', NULL, 'Tigist Alemayehu', 'tigist.alemayehu@group5tours.example', '+251 900 104 202', 'assets/images/guide-tigist.jpg',
 'Mountain trekking leader and conservation educator specializing in the Simien and Bale highlands. Designs low-impact itineraries focused on endemic wildlife habitats and safe altitude acclimatization.',
 8, '["Amharic","English","German"]', '["Trekking & Mountains","Wildlife & Birding","Eco-Tourism"]',
 'Highland Trek Leader Certificate, Leave No Trace Trainer', 'Available', 'Active', '2026-01-28 09:00:00'),
('guide-kedir-mohammed', 'usr-guide-01', 'Kedir Mohammed', 'kedir.mohammed@group5tours.example', '+251 900 104 203', 'assets/images/guide-kedir.jpg',
 'Cultural historian based in eastern Ethiopia focusing on Harar Jugol''s fortified lanes, artisan cooperatives, spice bazaars, and traditional coffee ceremonies.',
 9, '["Afaan Oromo","Amharic","English","Arabic"]', '["Cultural Immersion","Culinary & Coffee Tours","Eastern Circuit"]',
 'Harari Regional Heritage Guide Permit', 'On Tour', 'Active', '2026-02-14 09:00:00'),
('guide-hiwot-gebremichael', NULL, 'Hiwot Gebremichael', 'hiwot.g@group5tours.example', '+251 900 104 204', 'assets/images/guide-hiwot.jpg',
 'Archaeology-trained guide leading curated heritage and documentary photography journeys throughout Tigray and northern Ethiopia with strong scholarly grounding.',
 6, '["Tigrigna","Amharic","English","Italian"]', '["Heritage & History","Archaeology","Photography Tours"]',
 'Aksumite Heritage Specialist Diploma', 'Available', 'Active', '2026-03-04 09:00:00'),
('guide-dawit-tadesse', NULL, 'Dawit Tadesse', 'dawit.tadesse@group5tours.example', '+251 900 104 205', 'assets/images/guide-dawit.jpg',
 'Veteran naturalist and birding guide covering the Great Rift Valley, Bale Mountains, and southern cultural corridors. Fluent in field safety and wildlife observation etiquette.',
 14, '["Amharic","English","Afaan Oromo"]', '["Wildlife & Birding","Trekking & Mountains","Southern Circuit"]',
 'Senior Ornithology Field Guide, First Responder', 'Unavailable', 'Active', '2026-03-22 09:00:00'),
('guide-bethlehem-worku', NULL, 'Bethlehem Worku', 'bethlehem.worku@group5tours.example', '+251 900 104 206', 'assets/images/guide-bethlehem.jpg',
 'Lakeside storyteller and travel photographer curating slow-paced journeys around Lake Tana, island monasteries, and Bahir Dar markets. Currently paused for seasonal sabbatical.',
 5, '["Amharic","English","Spanish"]', '["Lake & Monasteries","Cultural Immersion","Photography Tours"]',
 NULL, 'Unavailable', 'Inactive', '2026-04-15 09:00:00')
ON DUPLICATE KEY UPDATE
    `user_id` = VALUES(`user_id`),
    `full_name` = VALUES(`full_name`),
    `email` = VALUES(`email`),
    `phone` = VALUES(`phone`),
    `profile_image` = VALUES(`profile_image`),
    `bio` = VALUES(`bio`),
    `years_experience` = VALUES(`years_experience`),
    `languages_json` = VALUES(`languages_json`),
    `specialties_json` = VALUES(`specialties_json`),
    `certifications` = VALUES(`certifications`),
    `availability` = VALUES(`availability`),
    `status` = VALUES(`status`);

-- ----------------------------------------------------------------------------
-- 7. Tour Schedules (4 Scheduled Departures)
-- booked_participants matches non-cancelled booking sums exactly.
-- ----------------------------------------------------------------------------
INSERT INTO `tour_schedules` (`id`, `package_id`, `guide_id`, `departure_date`, `return_date`, `max_participants`, `booked_participants`, `status`, `notes`, `created_at`) VALUES
('SCH-2026-001', 'pkg-northern-history', 'guide-kedir-mohammed', '2026-12-25', '2026-12-31', 12, 8, 'Ongoing', 'Departing Addis Ababa Bole domestic gate 07:30 EAT. All northern lodge vouchers confirmed (demo).', '2026-11-28 09:00:00'),
('SCH-2026-002', 'pkg-simien-adventure', 'guide-tigist-alemayehu', '2027-01-05', '2027-01-09', 10, 6, 'Upcoming', 'Highland camping gear briefing scheduled the evening before departure in Gondar (demo).', '2026-12-06 09:00:00'),
('SCH-2026-003', 'pkg-lake-tana-discovery', 'guide-abebe-kassa', '2027-01-12', '2027-01-14', 16, 11, 'Upcoming', 'Private sunrise boat transfer reserved at Bahir Dar lakeside pier (demo).', '2026-12-10 09:00:00'),
('SCH-2026-004', 'pkg-eastern-culture', 'guide-hiwot-gebremichael', '2026-11-10', '2026-11-13', 14, 14, 'Completed', 'Full-capacity heritage departure completed smoothly with positive guest feedback (demo).', '2026-10-18 09:00:00')
ON DUPLICATE KEY UPDATE
    `package_id` = VALUES(`package_id`),
    `guide_id` = VALUES(`guide_id`),
    `departure_date` = VALUES(`departure_date`),
    `return_date` = VALUES(`return_date`),
    `max_participants` = VALUES(`max_participants`),
    `booked_participants` = VALUES(`booked_participants`),
    `status` = VALUES(`status`),
    `notes` = VALUES(`notes`);

-- ----------------------------------------------------------------------------
-- 8. Bookings (9 Demo Reservations)
-- Active total = $32,000.00 | Collected = $23,700.00 | Outstanding = $8,300.00
-- ----------------------------------------------------------------------------
INSERT INTO `bookings` (`id`, `schedule_id`, `customer_name`, `customer_email`, `customer_phone`, `participants`, `booking_date`, `unit_price`, `total_amount`, `booking_status`, `payment_status`, `notes`) VALUES
('BK-2026-1001', 'SCH-2026-001', 'Dawit Tesfaye', 'dawit.tesfaye@example.com', '+251 900 210 101', 4, '2026-12-04', 1480.00, 5920.00, 'Confirmed', 'Paid', 'Family group requesting adjacent lodge rooms in Lalibela (demo).'),
('BK-2026-1002', 'SCH-2026-001', 'Hannah Lindqvist', 'hannah.lindqvist@example.com', '+46 70 000 1002', 4, '2026-12-09', 1480.00, 5920.00, 'Confirmed', 'Partially Paid', '50% deposit received; balance due prior to briefing (demo).'),
('BK-2026-1003', 'SCH-2026-002', 'Yohannes Mekonnen', 'yohannes.m@example.com', '+251 900 210 103', 4, '2026-12-12', 980.00, 3920.00, 'Confirmed', 'Paid', 'Vegetarian meals noted for trekking camp days (demo).'),
('BK-2026-1004', 'SCH-2026-002', 'Claire Dubois', 'claire.dubois@example.com', '+33 6 00 00 1004', 2, '2026-12-18', 980.00, 1960.00, 'Pending', 'Unpaid', 'Awaiting invoice transfer confirmation (demo).'),
('BK-2026-1005', 'SCH-2026-003', 'Rahel Alemu', 'rahel.alemu@example.com', '+251 900 210 105', 6, '2026-12-19', 420.00, 2520.00, 'Confirmed', 'Partially Paid', 'Morning departure from Bahir Dar hotel pier confirmed (demo).'),
('BK-2026-1006', 'SCH-2026-003', 'Daniel Osei', 'daniel.osei@example.com', '+233 24 000 1006', 5, '2026-12-22', 420.00, 2100.00, 'Pending', 'Unpaid', 'Hold pending airline arrival itinerary (demo).'),
('BK-2026-1007', 'SCH-2026-004', 'Samuel Girma', 'samuel.girma@example.com', '+251 900 210 107', 8, '2026-10-22', 690.00, 5520.00, 'Completed', 'Paid', 'Corporate cultural retreat completed successfully (demo).'),
('BK-2026-1008', 'SCH-2026-004', 'Meron Desta', 'meron.desta@example.com', '+251 900 210 108', 6, '2026-10-29', 690.00, 4140.00, 'Completed', 'Paid', 'Completed with full Harar Old Town heritage walk (demo).'),
('BK-2026-1009', 'SCH-2026-002', 'Kenji Takahashi', 'kenji.t@example.com', '+81 90 0000 1009', 2, '2026-12-10', 980.00, 1960.00, 'Cancelled', 'Refunded', 'Cancelled due to flight rescheduling; seats released automatically (demo).')
ON DUPLICATE KEY UPDATE
    `schedule_id` = VALUES(`schedule_id`),
    `customer_name` = VALUES(`customer_name`),
    `customer_email` = VALUES(`customer_email`),
    `customer_phone` = VALUES(`customer_phone`),
    `participants` = VALUES(`participants`),
    `booking_date` = VALUES(`booking_date`),
    `unit_price` = VALUES(`unit_price`),
    `total_amount` = VALUES(`total_amount`),
    `booking_status` = VALUES(`booking_status`),
    `payment_status` = VALUES(`payment_status`),
    `notes` = VALUES(`notes`);

-- ----------------------------------------------------------------------------
-- 9. Booking Payments (Ledger entries matching frontend payment totals exactly)
-- ----------------------------------------------------------------------------
INSERT INTO `booking_payments` (`id`, `booking_id`, `transaction_reference`, `amount`, `payment_type`, `payment_method`, `payment_status`, `paid_at`, `recorded_by_user_id`, `notes`) VALUES
('PAY-2026-0001', 'BK-2026-1001', 'TXN-DEMO-2026-1001', 5920.00, 'Payment', 'Bank Transfer', 'Completed', '2026-12-04 14:20:00', 'usr-admin-01', 'Full settlement for Lalibela & Axum booking (demo).'),
('PAY-2026-0002', 'BK-2026-1002', 'TXN-DEMO-2026-1002', 3000.00, 'Payment', 'Card', 'Completed', '2026-12-09 11:05:00', 'usr-manager-01', 'Partial deposit payment; remaining $2,920.00 due (demo).'),
('PAY-2026-0003', 'BK-2026-1003', 'TXN-DEMO-2026-1003', 3920.00, 'Payment', 'Mobile Money', 'Completed', '2026-12-12 16:45:00', 'usr-manager-01', 'Full trekking payment received (demo).'),
('PAY-2026-0004', 'BK-2026-1005', 'TXN-DEMO-2026-1005', 1200.00, 'Payment', 'Bank Transfer', 'Completed', '2026-12-19 10:15:00', 'usr-admin-01', 'Deposit received; remaining $1,320.00 due (demo).'),
('PAY-2026-0005', 'BK-2026-1007', 'TXN-DEMO-2026-1007', 5520.00, 'Payment', 'Bank Transfer', 'Completed', '2026-10-22 15:30:00', 'usr-admin-01', 'Full corporate retreat settlement (demo).'),
('PAY-2026-0006', 'BK-2026-1008', 'TXN-DEMO-2026-1008', 4140.00, 'Payment', 'Cash', 'Completed', '2026-10-29 13:10:00', 'usr-manager-01', 'Full payment settled prior to Harar departure (demo).'),
('PAY-2026-0007', 'BK-2026-1009', 'TXN-DEMO-2026-1009-P', 1960.00, 'Payment', 'Card', 'Completed', '2026-12-10 09:40:00', 'usr-manager-01', 'Initial full payment before cancellation (demo).'),
('PAY-2026-0008', 'BK-2026-1009', 'TXN-DEMO-2026-1009-R', 1960.00, 'Refund', 'Card', 'Completed', '2026-12-11 12:00:00', 'usr-admin-01', 'Full refund issued after flight rescheduling cancellation (demo).')
ON DUPLICATE KEY UPDATE
    `booking_id` = VALUES(`booking_id`),
    `amount` = VALUES(`amount`),
    `payment_type` = VALUES(`payment_type`),
    `payment_method` = VALUES(`payment_method`),
    `payment_status` = VALUES(`payment_status`),
    `paid_at` = VALUES(`paid_at`),
    `recorded_by_user_id` = VALUES(`recorded_by_user_id`),
    `notes` = VALUES(`notes`);

COMMIT;
