-- =============================================================================
-- 94-data-solaris.sql | Data Solaris (Seed Tambahan Realistis - 20 Order)
-- =============================================================================
-- Dijalankan SETELAH 93-seed-demo-produksi.sql (tanpa perlu reset database).
-- Aman dijalankan ulang: dilengkapi pengecekan idempoten di setiap bagian.
--
-- Cakupan data:
--   - 2 Lini Produksi tambahan (Lini 3 & Lini 4 -> total 4 lini jahit)
--   - 5 Ekspedisi (Domestik, Internasional, Keduanya)
--   - 6 Master Bahan tambahan + 8 Supplier + Supplier Materials
--   - 12 Buyer (8 Lokal + 4 Internasional)
--   - 20 Order realistis (Domestik & Internasional, skema FOB & CMT):
--       * 4 Order SELESAI (lengkap SPK, Progres, QC, Pengiriman & Surat Jalan)
--       * 7 Order DALAM_PRODUKSI (normal, Berisiko Terlambat, Melebihi Reject,
--         dan pengiriman bertahap/parsial)
--       * 3 Order DISETUJUI (2 bahan SIAP untuk demo SPK, 1 bahan BELUM_SIAP)
--       * 3 Order MENUNGGU_PERSETUJUAN (siap demo Setujui/Tolak/Tarik)
--       * 1 Order DITOLAK
--       * 1 Order DITARIK
--       * 1 Order DIBATALKAN (tercatat denda & refund via sp_cancel_order)
-- =============================================================================
USE solaris_db;
GO

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =============================================================================
-- 1. LINI PRODUKSI TAMBAHAN (Lini 3 & Lini 4)
-- =============================================================================
INSERT INTO garment.production_lines (factory_id, supervisor_id, line_name, capacity_pcs_per_day)
SELECT f.id, e.id, v.line_name, v.capacity
FROM garment.factories f
CROSS JOIN (VALUES
    (N'Lini 3', N'Supervisor Lini 3', 450),
    (N'Lini 4', N'Supervisor Lini 4', 420)
) AS v(line_name, spv_name, capacity)
JOIN garment.employees e ON e.full_name = v.spv_name
WHERE f.factory_name = N'PT Solaris Eternal Apparels'
  AND NOT EXISTS (
      SELECT 1 FROM garment.production_lines pl
      WHERE pl.factory_id = f.id AND pl.line_name = v.line_name
  );
GO

-- =============================================================================
-- 2. EKSPEDISI + MODA TRANSPORTASI
-- =============================================================================
INSERT INTO garment.expeditions (expedition_name, partner_type, coverage, contact_name, phone, email)
SELECT v.name, v.ptype, v.cov, v.contact, v.phone, v.email
FROM (VALUES
    (N'JNE Trucking (JTR)',         'EKSPEDISI', 'DOMESTIK',      N'Budi Santoso',    '081227481920', 'jtr.solo@jne.co.id'),
    (N'Dakota Cargo Solo',          'EKSPEDISI', 'DOMESTIK',      N'Slamet Riyadi',   '081329640815', 'operasional.slo@dakotacargo.co.id'),
    (N'SiCepat Kargo',              'KURIR',     'DOMESTIK',      N'Dewi Anggraini',  '081567823419', 'kargo.jateng@sicepat.com'),
    (N'Maersk Logistics Indonesia', 'FORWARDER', 'INTERNASIONAL', N'Hendra Gunawan',  '02150842710',  'id.export@maersk.com'),
    (N'DHL Global Forwarding',      'FORWARDER', 'KEDUANYA',      N'Rina Kusuma',     '02150891344',  'cs.jkt@dhl.com')
) AS v(name, ptype, cov, contact, phone, email)
WHERE NOT EXISTS (SELECT 1 FROM garment.expeditions e WHERE e.expedition_name = v.name);
GO

INSERT INTO garment.expedition_transport_modes (expedition_id, transport_mode)
SELECT e.id, v.mode
FROM garment.expeditions e
JOIN (VALUES
    (N'JNE Trucking (JTR)',         'DARAT'),
    (N'Dakota Cargo Solo',          'DARAT'),
    (N'SiCepat Kargo',              'DARAT'),
    (N'SiCepat Kargo',              'UDARA'),
    (N'Maersk Logistics Indonesia', 'LAUT'),
    (N'Maersk Logistics Indonesia', 'UDARA'),
    (N'DHL Global Forwarding',      'LAUT'),
    (N'DHL Global Forwarding',      'UDARA'),
    (N'DHL Global Forwarding',      'DARAT')
) AS v(name, mode) ON v.name = e.expedition_name
WHERE NOT EXISTS (
    SELECT 1 FROM garment.expedition_transport_modes m
    WHERE m.expedition_id = e.id AND m.transport_mode = v.mode
);
GO

-- =============================================================================
-- 3. MASTER BAHAN TAMBAHAN & SUPPLIER
-- =============================================================================
INSERT INTO garment.raw_materials (material_code, category_id, material_name, specification, color, unit, hs_code, minimum_stock)
SELECT v.code, c.id, v.name, v.spec, NULL, v.unit, v.hs, v.min_stock
FROM (VALUES
    ('KN-CTN-24S', N'Kain',      N'Kain Cotton Combed 24s',   N'Rajut single jersey, 185 gsm',       N'kg',    '6006', 250),
    ('KN-PIQ-200', N'Kain',      N'Kain Lacoste Pique CVC',   N'Rajut pique polo, 210 gsm',          N'kg',    '6006', 200),
    ('KN-DRL-AMR', N'Kain',      N'Kain American Drill',      N'Tenun twill seragam, lebar 150 cm',  N'meter', '5209', 350),
    ('KN-BTY-280', N'Kain',      N'Kain Baby Terry Fleece',   N'Rajut jaket ringan, 280 gsm',        N'kg',    '6001', 180),
    ('KN-RYN-120', N'Kain',      N'Kain Rayon Viscose',       N'Tenun dress halus, lebar 150 cm',    N'meter', '5516', 250),
    ('AK-RSL-60',  N'Aksesoris', N'Resleting YKK 60 cm',      N'Open-end nylon zipper #5',           N'pcs',   '9607', 1500)
) AS v(code, category, name, spec, unit, hs, min_stock)
JOIN garment.material_categories c ON c.category_name = v.category
WHERE NOT EXISTS (SELECT 1 FROM garment.raw_materials rm WHERE rm.material_code = v.code);
GO

INSERT INTO garment.suppliers
    (supplier_name, supplier_type, country_code, contact_name, phone, email, address, city,
     currency, tax_id_no, rating, payment_term, payment_term_days)
SELECT v.name, v.stype, v.cc, v.contact, v.phone, v.email, v.addr, v.city, v.cur, v.npwp, v.rating, v.term, v.days
FROM (VALUES
    (N'PT Solo Tekstil Mandiri',     'LOKAL', 'ID', N'Agus Wijaya',     '081226741830', 'sales@solotekstil.co.id',      N'Jl. Raya Sukoharjo Km 8,5',       N'Sukoharjo',  'IDR', '01.842.619.3-526.000', 4.8, 'KREDIT',     30),
    (N'PT Priangan Tekstil Bandung', 'LOKAL', 'ID', N'Dedi Kurniawan',  '081222915407', 'order@priangantekstil.co.id',  N'Jl. Raya Rancaekek Km 23',        N'Bandung',    'IDR', '01.519.284.7-444.000', 4.7, 'KREDIT',     45),
    (N'CV Benang Emas Nusantara',    'LOKAL', 'ID', N'Siti Aminah',     '081328409162', 'marketing@benangemas.id',      N'Jl. Ahmad Yani No. 114',          N'Surakarta',  'IDR', '02.634.190.5-526.000', 4.5, 'KREDIT',     14),
    (N'CV Trimindo Aksesoris',       'LOKAL', 'ID', N'Rudi Hartono',    '081391527384', 'sales@trimindo.co.id',         N'Kawasan Industri Candi Blok B-12',N'Semarang',   'IDR', '02.791.408.2-503.000', 4.6, 'DP',         14),
    (N'PT Label & Hangtag Prima',    'LOKAL', 'ID', N'Nia Puspita',     '081568372914', 'order@labelprima.co.id',       N'Jl. Slamet Riyadi No. 310',       N'Surakarta',  'IDR', '01.407.926.8-526.000', 4.4, 'LUNAS_AWAL',  0),
    (N'UD Kemasan Kartasura Jaya',   'LOKAL', 'ID', N'Eko Prasetyo',    '081725836190', 'cs@kemasankartasura.id',       N'Jl. Adi Sucipto No. 45',          N'Kartasura',  'IDR', NULL,                   4.3, 'LUNAS_AWAL',  0),
    (N'Ningbo Oriental Textile Co.', 'IMPOR', 'CN', N'Chen Wei',        '+8657487294163','export@ningbotextile.cn',     N'88 Haishu Industrial Park',       N'Ningbo',     'USD', NULL,                   4.6, 'DP',         30),
    (N'Kansai Fabric Trading Ltd.',  'IMPOR', 'JP', N'Kenji Takahashi', '+81663419285', 'global@kansaifabric.jp',       N'2-2-8 Dojima Hama, Kita-ku',      N'Osaka',      'USD', NULL,                   4.9, 'KREDIT',     45)
) AS v(name, stype, cc, contact, phone, email, addr, city, cur, npwp, rating, term, days)
WHERE NOT EXISTS (SELECT 1 FROM garment.suppliers s WHERE s.supplier_name = v.name);
GO

INSERT INTO garment.supplier_materials
    (supplier_id, material_id, origin_country, offer_price, currency, lead_time_days, minimum_order, is_main_supplier)
SELECT s.id, m.id, v.origin, v.price, v.cur, v.lead, v.min_order, v.main
FROM (VALUES
    (N'PT Solo Tekstil Mandiri',     'KN-CTN-24S', 'ID', 114500.00, 'IDR',  5,  50, 1),
    (N'PT Solo Tekstil Mandiri',     'KN-DRL-AMR', 'ID',  41500.00, 'IDR',  7, 100, 1),
    (N'PT Priangan Tekstil Bandung', 'KN-PIQ-200', 'ID', 127000.00, 'IDR',  7,  50, 1),
    (N'PT Priangan Tekstil Bandung', 'KN-BTY-280', 'ID', 136500.00, 'IDR', 10,  50, 1),
    (N'PT Priangan Tekstil Bandung', 'KN-RYN-120', 'ID',  37500.00, 'IDR',  7, 100, 1),
    (N'CV Trimindo Aksesoris',       'AK-RSL-60',  'ID',   4400.00, 'IDR',  4, 500, 1),
    (N'Ningbo Oriental Textile Co.', 'KN-PIQ-200', 'CN',      7.65, 'USD', 28, 300, 0),
    (N'Kansai Fabric Trading Ltd.',  'KN-RYN-120', 'JP',      3.15, 'USD', 25, 400, 0)
) AS v(supplier, code, origin, price, cur, lead, min_order, main)
JOIN garment.suppliers s     ON s.supplier_name = v.supplier
JOIN garment.raw_materials m ON m.material_code = v.code
WHERE NOT EXISTS (
    SELECT 1 FROM garment.supplier_materials sm
    WHERE sm.supplier_id = s.id AND sm.material_id = m.id
);
GO

-- =============================================================================
-- 4. 12 BUYER (8 LOKAL + 4 INTERNASIONAL)
-- =============================================================================
INSERT INTO garment.buyers
    (buyer_code, buyer_name, buyer_type, country_code, contact_name, phone, email, address, city, tax_id_no, default_currency, payment_term_days)
SELECT v.code, v.name, v.btype, v.cc, v.contact, v.phone, v.email, v.addr, v.city, v.npwp, v.cur, v.term
FROM (VALUES
    ('MBN', N'PT Mandiri Busana Nusantara',  'LOKAL', 'ID', N'Rina Wulandari',   '081210847291', 'procurement@mbn-retail.co.id',  N'Jl. Jenderal Sudirman Kav 52',      N'Jakarta Selatan', '01.628.491.2-011.000', 'IDR', 30),
    ('LSS', N'CV Lestari Sandang Solo',      'LOKAL', 'ID', N'Haryanto Putra',   '081329418605', 'order@lestarisandang.co.id',    N'Jl. Dr. Radjiman No. 218',          N'Surakarta',       '02.419.835.6-526.000', 'IDR', 14),
    ('GAI', N'PT Griya Apparel Indonesia',   'LOKAL', 'ID', N'Dian Permatasari', '081222639148', 'buying@griyaapparel.id',        N'Jl. Soekarno Hatta No. 412',        N'Bandung',         '01.903.274.8-429.000', 'IDR', 30),
    ('KSM', N'PT Karya Seragam Mandiri',     'LOKAL', 'ID', N'Bambang Susilo',   '081390752416', 'purchasing@karyaseragam.co.id', N'Jl. Pemuda No. 88',                 N'Semarang',        '01.374.812.9-504.000', 'IDR', 30),
    ('MKB', N'CV Mode Klasik Bandung',       'LOKAL', 'ID', N'Nadia Kusuma',     '081560284937', 'hello@modeklasik.id',           N'Jl. Cihampelas No. 105',            N'Bandung',         '02.851.609.4-423.000', 'IDR', 14),
    ('NRI', N'PT Nusantara Retailindo',      'LOKAL', 'ID', N'Fajar Nugroho',    '081188392740', 'merchandising@nusantararetail.id', N'Jl. HR Rasuna Said Blok X-2',    N'Jakarta Selatan', '01.746.158.3-012.000', 'IDR', 45),
    ('CGJ', N'PT Citra Gaya Jakarta',        'LOKAL', 'ID', N'Larasati Dewi',    '081280519623', 'sourcing@citragaya.co.id',      N'Jl. Kemang Raya No. 64',            N'Jakarta Selatan', '01.295.740.1-015.000', 'IDR', 30),
    ('BKS', N'CV Bintang Konveksi Semarang', 'LOKAL', 'ID', N'Yusuf Hakim',      '081325964172', 'admin@bintangkonveksi.id',      N'Jl. Majapahit No. 175',             N'Semarang',        '02.583.427.6-504.000', 'IDR', 21),
    ('TUW', N'Tokyo Urban Wear Co., Ltd.',   'ASING', 'JP', N'Haruto Sato',      '+81355482916', 'sourcing@tokyourbanwear.jp',    N'3-14-5 Shibuya, Shibuya-ku',        N'Tokyo',           NULL,                   'USD', 45),
    ('PAG', N'Pacific Apparel Group LLC',    'ASING', 'US', N'Michael Carter',   '+12136894127', 'orders@pacificapparel.com',     N'840 S Los Angeles St, Suite 400',   N'Los Angeles',     NULL,                   'USD', 60),
    ('SCF', N'Sydney Coastal Fashion Pty',   'ASING', 'AU', N'Emily Watson',     '+61292814736', 'buying@sydneycoastal.com.au',   N'45 Surry Hills Rd, NSW 2010',       N'Sydney',          NULL,                   'USD', 45),
    ('SSS', N'Seoul Street Studio Co.',      'ASING', 'KR', N'Min-Jae Park',     '+8225483910',  'md@seoulstreetstudio.kr',       N'27 Apgujeong-ro, Gangnam-gu',       N'Seoul',           NULL,                   'USD', 45),
    ('AOI', N'PT Apparel One Indonesia',     'LOKAL', 'ID', N'Bagian Merchandising AOI', '024-8664484', 'sourcing@bbi-apparel.com', N'Kawasan Industri Wijayakusuma Blok B-05, Jl. Raya Semarang-Kendal KM 12, Randugarut, Tugu', N'Semarang', NULL, 'IDR', 30)
) AS v(code, name, btype, cc, contact, phone, email, addr, city, npwp, cur, term)
WHERE NOT EXISTS (SELECT 1 FROM garment.buyers b WHERE b.buyer_code = v.code);
GO

-- =============================================================================
-- 5. 22 ORDER REALISTIS + BAHAN BAKU + SPK + PROGRES + QC + PENGIRIMAN
-- =============================================================================
SET QUOTED_IDENTIFIER ON;
DECLARE @today DATE = CAST(SYSDATETIME() AS DATE);

DECLARE @mkt   UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Staf Marketing');
DECLARE @dir   UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Direktur');
DECLARE @ppic  UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Staf PPIC');
DECLARE @spv1  UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Supervisor Lini 1');
DECLARE @spv2  UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Supervisor Lini 2');
DECLARE @spv3  UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Supervisor Lini 3');
DECLARE @spv4  UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Supervisor Lini 4');
DECLARE @qc    UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Staf QC');

DECLARE @line1 UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.production_lines WHERE line_name = N'Lini 1');
DECLARE @line2 UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.production_lines WHERE line_name = N'Lini 2');
DECLARE @line3 UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.production_lines WHERE line_name = N'Lini 3');
DECLARE @line4 UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.production_lines WHERE line_name = N'Lini 4');

DECLARE @exp_jne    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.expeditions WHERE expedition_name = N'JNE Trucking (JTR)');
DECLARE @exp_dakota UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.expeditions WHERE expedition_name = N'Dakota Cargo Solo');
DECLARE @exp_maersk UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.expeditions WHERE expedition_name = N'Maersk Logistics Indonesia');
DECLARE @exp_dhl    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.expeditions WHERE expedition_name = N'DHL Global Forwarding');

DECLARE @std_ks  UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.qc_standards WHERE type_code = 'KS');
DECLARE @std_km  UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.qc_standards WHERE type_code = 'KM');
DECLARE @std_pl  UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.qc_standards WHERE type_code = 'PL');
DECLARE @std_sr  UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.qc_standards WHERE type_code = 'SR');
DECLARE @std_all UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.qc_standards WHERE type_code IS NULL);

DECLARE @def_loncat UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.defect_types WHERE defect_name = N'Jahitan loncat');
DECLARE @def_noda   UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.defect_types WHERE defect_name = N'Noda');
DECLARE @def_benang UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.defect_types WHERE defect_name = N'Benang tidak dipotong');
DECLARE @def_ukuran UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.defect_types WHERE defect_name = N'Ukuran tidak sesuai');
DECLARE @def_belang UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.defect_types WHERE defect_name = N'Warna belang');
DECLARE @def_sobek  UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.defect_types WHERE defect_name = N'Kain sobek');

DECLARE @sup_solo     UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.suppliers WHERE supplier_name = N'PT Solo Tekstil Mandiri');
DECLARE @sup_priangan UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.suppliers WHERE supplier_name = N'PT Priangan Tekstil Bandung');
DECLARE @sup_benang   UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.suppliers WHERE supplier_name = N'CV Benang Emas Nusantara');

DECLARE @mat_24s  UNIQUEIDENTIFIER = (SELECT id FROM garment.raw_materials WHERE material_code = 'KN-CTN-24S');
DECLARE @mat_oxf  UNIQUEIDENTIFIER = (SELECT id FROM garment.raw_materials WHERE material_code = 'KN-OXF-01');
DECLARE @mat_piq  UNIQUEIDENTIFIER = (SELECT id FROM garment.raw_materials WHERE material_code = 'KN-PIQ-200');
DECLARE @mat_drl  UNIQUEIDENTIFIER = (SELECT id FROM garment.raw_materials WHERE material_code = 'KN-DRL-AMR');
DECLARE @mat_bty  UNIQUEIDENTIFIER = (SELECT id FROM garment.raw_materials WHERE material_code = 'KN-BTY-280');
DECLARE @mat_ryn  UNIQUEIDENTIFIER = (SELECT id FROM garment.raw_materials WHERE material_code = 'KN-RYN-120');
DECLARE @mat_bng  UNIQUEIDENTIFIER = (SELECT id FROM garment.raw_materials WHERE material_code = 'BN-PLY-40');

DECLARE @orders_plan TABLE (
    seq INT PRIMARY KEY,
    buyer_code CHAR(3),
    level_code VARCHAR(13),
    deadline_days INT,
    scheme VARCHAR(3),
    reject_limit DECIMAL(5,2),
    late_penalty NVARCHAR(500),
    po_no VARCHAR(30),
    currency CHAR(3),
    ex_rate DECIMAL(12,4),
    incoterm VARCHAR(3) NULL,
    dest_cc CHAR(2) NULL,
    dest_port NVARCHAR(60) NULL,
    type_code CHAR(2),
    item_name NVARCHAR(100),
    style_name NVARCHAR(100),
    style_code VARCHAR(30),
    color NVARCHAR(50),
    unit_price DECIMAL(16,2),
    discount_pct DECIMAL(5,2),
    q_s INT, q_m INT, q_l INT, q_xl INT,
    target_state VARCHAR(25),
    ship_days_ago INT NULL,
    reason NVARCHAR(500) NULL
);

INSERT INTO @orders_plan VALUES
-- 4 Order SELESAI (format PO, rasio ukuran, dan tanggal kirim tersebar realistis)
( 1, 'MBN', 'DOMESTIK',      24, 'FOB', 2.0, N'Denda 1% per hari keterlambatan, maksimal 10% nilai PO',      'MBN/PO/26/0418',  'IDR',     1, NULL,  NULL, NULL,           'KS', N'Kaos Crewneck Combed 24s', N'Essential Crew Tee',     'CT-26A',   N'Hitam',        52500, 0,   85, 165, 170,  80, 'SELESAI', 7, NULL),
( 2, 'LSS', 'DOMESTIK',      19, 'FOB', 3.0, N'Potongan 0,5% per hari setelah batas waktu kirim',            'LSS-2611-089',    'IDR',     1, NULL,  NULL, NULL,           'KM', N'Kemeja Oxford Kasual',     N'Regular Oxford Shirt',   'OXF-104',  N'Putih',       104000, 5,   55, 115, 105,  45, 'SELESAI', 5, NULL),
( 3, 'KSM', 'DOMESTIK',      29, 'FOB', 2.5, N'Denda 1% per hari, toleransi keterlambatan 2 hari kerja',     'PO-KSM/XI/26-312','IDR',     1, NULL,  NULL, NULL,           'SR', N'Seragam Kerja Lapangan',   N'Twill Field Uniform',    'WUP-08',   N'Biru Dongker',136000, 0,   45, 130, 145,  80, 'SELESAI', 3, NULL),
( 4, 'TUW', 'INTERNASIONAL', 52, 'FOB', 1.5, N'Late penalty 0.5% per day, capped at 5% of total PO',         'TUW-AW26-712',    'USD', 16120, 'FOB', 'JP', N'Yokohama',    'PL', N'Polo Pique Ekspor',        N'Relaxed Fit Pique Polo', 'PP-2604',  N'Navy',          8.45, 0,  180, 360, 310, 150, 'SELESAI', 2, NULL),

-- 7 Order DALAM_PRODUKSI (normal, berisiko terlambat, melebihi reject, pengiriman parsial)
( 5, 'GAI', 'DOMESTIK',      34, 'FOB', 2.5, N'Denda 1% per hari keterlambatan dari sisa barang',            'GAI-PO-261208',   'IDR',     1, NULL,  NULL, NULL,           'DR', N'Dress Rayon Midi',         N'A-Line Rayon Midi Dress','DRS-M12',  N'Olive',       147500, 0,   75, 135, 125,  65, 'PRODUKSI_NORMAL', NULL, NULL),
( 6, 'PAG', 'INTERNASIONAL', 47, 'FOB', 2.0, N'Penalty 0.5% per day delay, max 7% of shipment value',        'PAG-44901',       'USD', 16210, 'CIF', 'US', N'Los Angeles', 'JK', N'Jaket Fleece Resleting',   N'Full-Zip Fleece Jacket', 'ZF-880',   N'Charcoal',     14.35, 2,  220, 410, 370, 200, 'PRODUKSI_NORMAL', NULL, NULL),
( 7, 'NRI', 'DOMESTIK',      11, 'FOB', 2.0, N'Denda 1,5% per hari setelah tanggal deadline',                'NRI/2026/PO-904', 'IDR',     1, NULL,  NULL, NULL,           'KS', N'Kaos Heavyweight 24s',     N'Heavyweight Cotton Tee', 'HVT-24',   N'Abu Misty',    57500, 0,  110, 215, 195,  80, 'PRODUKSI_RISIKO', NULL, NULL),
( 8, 'SCF', 'INTERNASIONAL', 14, 'FOB', 1.5, N'Late shipment penalty 1% per day, max 8%',                    'SCF-26-108B',     'USD', 16150, 'FOB', 'AU', N'Sydney',      'DR', N'Dress Rayon Resort',       N'Linen-Look Resort Dress','BRD-09',   N'Terracotta',   12.60, 0,  190, 320, 310, 180, 'PRODUKSI_RISIKO', NULL, NULL),
( 9, 'CGJ', 'DOMESTIK',      27, 'CMT', 2.0, N'Potongan 1% per hari terlambat & potongan reject di atas 2%', 'CGJ-CMT-26-175',  'IDR',     1, NULL,  NULL, NULL,           'KM', N'Kemeja Formal Slimfit',    N'Slimfit Poplin Shirt',   'SLM-312',  N'Biru Muda',    61500, 0,   90, 160, 165,  85, 'PRODUKSI_REJECT', NULL, NULL),
(10, 'MKB', 'DOMESTIK',      31, 'FOB', 3.0, N'Denda 0,5% per hari keterlambatan',                           'MKB/2612/054',    'IDR',     1, NULL,  NULL, NULL,           'CL', N'Celana Chino Regular',     N'Slim Tapered Chino',     'CHN-45',   N'Khaki',       124000, 5,   70, 155, 145,  80, 'PRODUKSI_PARSIAL', 1, NULL),
(11, 'SSS', 'INTERNASIONAL', 39, 'FOB', 2.0, N'Penalty 0.5% per day delay, max 5% of PO value',              'SSS-FW26-092',    'USD', 16090, 'CFR', 'KR', N'Busan',       'JK', N'Jaket Track Oversize',     N'Oversized Track Jacket', 'TRK-77',   N'Hitam',        15.40, 0,  230, 360, 270, 140, 'PRODUKSI_PARSIAL', 2, NULL),

-- 3 Order DISETUJUI (2 bahan SIAP -> siap demo buat SPK; 1 bahan BELUM_SIAP)
(12, 'BKS', 'DOMESTIK',      37, 'FOB', 2.5, N'Denda 1% per hari keterlambatan',                             'BKS-PO-26-229',   'IDR',     1, NULL,  NULL, NULL,           'PL', N'Kaos Polo Komunitas',      N'Classic CVC Polo',       'PLK-18',   N'Maroon',       73500, 0,   75, 130, 125,  70, 'DISETUJUI_SIAP', NULL, NULL),
(13, 'MBN', 'DOMESTIK',      41, 'FOB', 2.0, N'Denda 1% per hari keterlambatan, maksimal 10% nilai PO',      'MBN/PO/26/0531',  'IDR',     1, NULL,  NULL, NULL,           'KS', N'Kaos Crewneck Combed 24s', N'Essential Crew Tee',     'CT-26B',   N'Putih',        53000, 3,  140, 220, 210, 130, 'DISETUJUI_SIAP', NULL, NULL),
(14, 'LSS', 'DOMESTIK',      44, 'CMT', 3.0, N'Potongan 0,5% per hari keterlambatan',                        'LSS-2612-104',    'IDR',     1, NULL,  NULL, NULL,           'SR', N'Seragam Kombinasi Batik',  N'Batik Trim Uniform',     'BTU-14',   N'Cokelat',      77500, 0,   55, 105, 110,  50, 'DISETUJUI_BELUM', NULL, NULL),

-- 3 Order MENUNGGU_PERSETUJUAN (siap demo Setujui/Tolak Pimpinan atau Tarik Pengajuan Marketing)
(15, 'KSM', 'DOMESTIK',      49, 'FOB', 2.0, N'Denda 1% per hari keterlambatan',                             'PO-KSM/XII/26-408','IDR',    1, NULL,  NULL, NULL,           'SR', N'Seragam Teknis Pabrik',    N'Drill Safety Wearpack',  'WPK-19',   N'Abu Tua',     141500, 0,   90, 190, 185, 135, 'MENUNGGU', NULL, NULL),
(16, 'GAI', 'DOMESTIK',      46, 'FOB', 2.5, N'Denda 1% per hari, potongan reject di atas 2,5%',             'GAI-PO-261241',   'IDR',     1, NULL,  NULL, NULL,           'CL', N'Celana Kulot Rayon',       N'Wide Leg Culotte',       'WLC-22',   N'Cream',       117500, 0,   85, 140, 130,  65, 'MENUNGGU', NULL, NULL),
(17, 'TUW', 'INTERNASIONAL', 64, 'FOB', 1.5, N'Late penalty 0.5% per day, capped at 5% of total PO',         'TUW-SS27-019',    'USD', 16200, 'FOB', 'JP', N'Tokyo',       'KM', N'Kemeja Chambray Ekspor',   N'Chambray Work Shirt',    'CWS-27',   N'Indigo',       11.30, 0,  240, 410, 360, 190, 'MENUNGGU', NULL, NULL),

-- 1 Order DITOLAK, 1 Order DITARIK, 1 Order DIBATALKAN
(18, 'BKS', 'DOMESTIK',      21, 'FOB', 1.0, N'Denda 2% per hari keterlambatan',                             'BKS-PO-26-240',   'IDR',     1, NULL,  NULL, NULL,           'JK', N'Jaket Bomber Ringan',      N'Lightweight Bomber',     'LBM-06',   N'Hijau Army',  109000, 10,  70, 110, 105,  65, 'DITOLAK', NULL,    N'Margin harga di bawah standar HPP dan batas reject 1% terlalu ketat untuk jaket bomber.'),
(19, 'CGJ', 'DOMESTIK',      38, 'FOB', 2.5, N'Denda 1% per hari keterlambatan',                             'CGJ-FOB-26-203',  'IDR',     1, NULL,  NULL, NULL,           'KS', N'Kaos Oversize Grafis',     N'Boxy Graphic Tee',       'BGT-11',   N'Putih',        60500, 0,   90, 130, 120,  60, 'DITARIK', NULL,    N'Buyer meminta revisi rasio ukuran M dan L sebelum kontrak disetujui; akan diajukan ulang.'),
(20, 'NRI', 'DOMESTIK',      33, 'FOB', 2.0, N'Denda 1% per hari keterlambatan',                             'NRI/2026/PO-937', 'IDR',     1, NULL,  NULL, NULL,           'PL', N'Kaos Polo Promosi',        N'Corporate Event Polo',   'CEP-05',   N'Merah',        78500, 0,   75, 125, 125,  75, 'DIBATALKAN', NULL, N'Agenda peluncuran produk buyer ditunda ke kuartal berikutnya sebelum Cutting dimulai.'),

-- 2 Order dari PT Apparel One Indonesia (AOI) Semarang (1 CMT Dalam Produksi, 1 FOB Disetujui Siap)
(21, 'AOI', 'DOMESTIK',      30, 'CMT', 1.5, N'Denda 1% per hari keterlambatan dan potongan reject >1,5%',   'AOI/SUB/26-1142', 'IDR',     1, NULL,  NULL, NULL,           'JK', N'Jaket Training Ringan',    N'Active Track Jacket',    'AOI-ATJ26',N'Navy',         68000, 0,  120, 230, 210, 140, 'PRODUKSI_NORMAL', NULL, NULL),
(22, 'AOI', 'DOMESTIK',      43, 'FOB', 2.0, N'Denda 1% per hari keterlambatan, maksimal 10% nilai PO',      'AOI/PO/26-1189',  'IDR',     1, NULL,  NULL, NULL,           'PL', N'Kaos Polo Performance',    N'Dry-Fit Pique Polo',     'AOI-DFP26',N'Hitam',        89000, 0,  100, 180, 170, 100, 'DISETUJUI_SIAP', NULL, NULL);

DECLARE
    @seq INT = 1,
    @buyer_code CHAR(3), @buyer_id UNIQUEIDENTIFIER, @level VARCHAR(13), @dl INT,
    @scheme VARCHAR(3), @rej DECIMAL(5,2), @pen NVARCHAR(500), @po VARCHAR(30),
    @cur CHAR(3), @rate DECIMAL(12,4), @inco VARCHAR(3), @dcc CHAR(2), @dport NVARCHAR(60),
    @tcode CHAR(2), @iname NVARCHAR(100), @sname NVARCHAR(100), @scode VARCHAR(30),
    @color NVARCHAR(50), @price DECIMAL(16,2), @disc DECIMAL(5,2),
    @qs INT, @qm INT, @ql INT, @qxl INT, @total_qty INT,
    @state VARCHAR(25), @ship_ago INT, @reason NVARCHAR(500),
    @payload NVARCHAR(MAX), @oid UNIQUEIDENTIFIER, @ocode CHAR(12), @did UNIQUEIDENTIFIER,
    @iid UNIQUEIDENTIFIER, @res VARCHAR(20), @sres NVARCHAR(200),
    @spk_id UNIQUEIDENTIFIER, @spk_no CHAR(12), @sizes_json NVARCHAR(MAX), @spk_target DATE,
    @line_use UNIQUEIDENTIFIER, @spv_use UNIQUEIDENTIFIER, @std_use UNIQUEIDENTIFIER,
    @mat_use UNIQUEIDENTIFIER, @sup_use UNIQUEIDENTIFIER, @mat_price DECIMAL(16,2), @mat_unit NVARCHAR(20),
    @exp_use UNIQUEIDENTIFIER, @addr_use NVARCHAR(200), @koli INT, @ship_dt DATE,
    @ship_id UNIQUEIDENTIFIER, @sj_no CHAR(11), @ship_json NVARCHAR(MAX),
    @cancel_id UNIQUEIDENTIFIER, @pen_amt DECIMAL(16,2), @ref_amt DECIMAL(16,2),
    @qc_id UNIQUEIDENTIFIER, @cut_buf INT, @pack_qty INT, @err NVARCHAR(300);

WHILE @seq <= 22
BEGIN
    SELECT
        @buyer_code = buyer_code, @level = level_code, @dl = deadline_days, @scheme = scheme,
        @rej = reject_limit, @pen = late_penalty, @po = po_no, @cur = currency, @rate = ex_rate,
        @inco = incoterm, @dcc = dest_cc, @dport = dest_port, @tcode = type_code,
        @iname = item_name, @sname = style_name, @scode = style_code, @color = color,
        @price = unit_price, @disc = discount_pct, @qs = q_s, @qm = q_m, @ql = q_l, @qxl = q_xl,
        @state = target_state, @ship_ago = ship_days_ago, @reason = reason
    FROM @orders_plan WHERE seq = @seq;

    SET @total_qty = @qs + @qm + @ql + @qxl;
    IF EXISTS (SELECT 1 FROM garment.orders WHERE buyer_po_no = @po)
    BEGIN
        SET @seq += 1;
        CONTINUE;
    END;

    SELECT @buyer_id = id, @addr_use = CONCAT(address, N', ', city) FROM garment.buyers WHERE buyer_code = @buyer_code;

    SET @payload = CONCAT(
        N'{"buyer_id":"', @buyer_id,
        N'","level_code":"', @level,
        N'","deadline":"', CONVERT(CHAR(10), DATEADD(DAY, @dl, @today), 23),
        N'","scheme":"', @scheme,
        N'","reject_limit_pct":', CAST(@rej AS NVARCHAR(10)),
        N',"late_penalty":"', @pen,
        N'","buyer_po_no":"', @po, N'"',
        CASE WHEN @level = 'INTERNASIONAL' THEN CONCAT(
            N',"currency":"', @cur,
            N'","exchange_rate":', CAST(@rate AS NVARCHAR(20)),
            N',"incoterm":"', @inco,
            N'","destination_country":"', @dcc,
            N'","destination_port":"', @dport, N'"'
        ) ELSE N'' END,
        N',"styles":[{"item_id":null,"type_code":"', @tcode,
        N'","item_name":"', @iname,
        N'","buyer_style_name":"', @sname,
        N'","buyer_style_code":"', @scode,
        N'","color":"', @color,
        N'","unit_price":', CAST(@price AS NVARCHAR(20)),
        N',"discount_pct":', CAST(@disc AS NVARCHAR(10)),
        N',"sizes":[',
            N'{"size":"S","qty":', @qs, N'},',
            N'{"size":"M","qty":', @qm, N'},',
            N'{"size":"L","qty":', @ql, N'},',
            N'{"size":"XL","qty":', @qxl, N'}',
        N']}]}'
    );

    EXEC garment.sp_create_order
        @employee_id = @mkt, @payload = @payload,
        @order_id = @oid OUTPUT, @order_code = @ocode OUTPUT, @result = @res OUTPUT;
    IF @res <> 'SUCCESS'
    BEGIN
        SET @err = CONCAT(N'Gagal sp_create_order seq ', @seq, N' (', @po, N'): ', @res);
        THROW 50094, @err, 1;
    END;

    SELECT TOP 1 @did = id, @iid = item_id FROM garment.order_details WHERE order_id = @oid;

    SET @mat_use = CASE @tcode
        WHEN 'KS' THEN @mat_24s
        WHEN 'KM' THEN @mat_oxf
        WHEN 'PL' THEN @mat_piq
        WHEN 'SR' THEN @mat_drl
        WHEN 'CL' THEN @mat_drl
        WHEN 'JK' THEN @mat_bty
        ELSE @mat_ryn END;
    SET @mat_unit = CASE WHEN @tcode IN ('KM','SR','CL','DR') THEN N'meter' ELSE N'kg' END;
    SET @sup_use  = CASE WHEN @tcode IN ('KS','KM','SR','CL') THEN @sup_solo ELSE @sup_priangan END;
    SET @mat_price = CASE @tcode
        WHEN 'KS' THEN 114500 WHEN 'KM' THEN 35000 WHEN 'PL' THEN 127000
        WHEN 'SR' THEN 41500  WHEN 'CL' THEN 41500 WHEN 'JK' THEN 136500 ELSE 37500 END;

    IF NOT EXISTS (SELECT 1 FROM garment.bom WHERE item_id = @iid AND material_id = @mat_use)
    BEGIN
        INSERT INTO garment.bom (item_id, material_id, qty_per_pcs, unit, waste_tolerance_pct)
        VALUES (@iid, @mat_use, CASE WHEN @mat_unit = N'meter' THEN 1.5000 ELSE 0.2800 END, @mat_unit, 5),
               (@iid, @mat_bng, 0.0150, N'cone', 0);
    END;

    SET @line_use = CASE (@seq % 4) WHEN 1 THEN @line1 WHEN 2 THEN @line2 WHEN 3 THEN @line3 ELSE @line4 END;
    SET @spv_use  = CASE (@seq % 4) WHEN 1 THEN @spv1  WHEN 2 THEN @spv2  WHEN 3 THEN @spv3  ELSE @spv4  END;
    SET @std_use  = CASE @tcode WHEN 'KS' THEN @std_ks WHEN 'KM' THEN @std_km WHEN 'PL' THEN @std_pl WHEN 'SR' THEN @std_sr ELSE @std_all END;
    SET @exp_use  = CASE
        WHEN @level = 'INTERNASIONAL' AND (@seq % 2) = 0 THEN @exp_maersk
        WHEN @level = 'INTERNASIONAL' THEN @exp_dhl
        WHEN (@seq % 2) = 0 THEN @exp_dakota
        ELSE @exp_jne END;

    IF @state = 'DITOLAK'
    BEGIN
        EXEC garment.sp_change_order_status @order_id = @oid, @action = 'REJECT', @employee_id = @dir, @reason = @reason, @result = @res OUTPUT;
        IF @res <> 'SUCCESS' THROW 50094, N'Gagal REJECT order.', 1;
    END
    ELSE IF @state = 'DITARIK'
    BEGIN
        EXEC garment.sp_change_order_status @order_id = @oid, @action = 'WITHDRAW', @employee_id = @mkt, @reason = @reason, @result = @res OUTPUT;
        IF @res <> 'SUCCESS' THROW 50094, N'Gagal WITHDRAW order.', 1;
    END
    ELSE IF @state <> 'MENUNGGU'
    BEGIN
        EXEC garment.sp_change_order_status @order_id = @oid, @action = 'APPROVE', @employee_id = @dir, @result = @res OUTPUT;
        IF @res <> 'SUCCESS' THROW 50094, N'Gagal APPROVE order.', 1;

        IF @state = 'DIBATALKAN'
        BEGIN
            EXEC garment.sp_cancel_order
                @order_id = @oid, @employee_id = @dir, @reason = @reason, @requested_by_party = 'BUYER',
                @cancellation_id = @cancel_id OUTPUT, @penalty_amount = @pen_amt OUTPUT,
                @refund_amount = @ref_amt OUTPUT, @result = @res OUTPUT;
            IF @res <> 'SUCCESS'
            BEGIN
                SET @err = CONCAT(N'Gagal sp_cancel_order seq ', @seq, N': ', @res);
                THROW 50094, @err, 1;
            END;
        END
        ELSE IF @state <> 'DISETUJUI_BELUM'
        BEGIN
            INSERT INTO garment.order_materials
                (order_detail_id, material_id, qty, unit, source, supplier_id, material_price, received_date, checked_by)
            VALUES
                (@did, @mat_use, CEILING(@total_qty * CASE WHEN @mat_unit = N'meter' THEN 1.55 ELSE 0.30 END),
                 @mat_unit, CASE WHEN @scheme = 'CMT' THEN 'BUYER' ELSE 'SUPPLIER' END,
                 CASE WHEN @scheme = 'CMT' THEN NULL ELSE @sup_use END,
                 CASE WHEN @scheme = 'CMT' THEN NULL ELSE @mat_price END,
                 DATEADD(DAY, -15 - (@seq % 4), @today), @ppic),
                (@did, @mat_bng, CEILING(@total_qty * 0.02),
                 N'cone', 'SUPPLIER', @sup_benang, 18000, DATEADD(DAY, -15 - (@seq % 4), @today), @ppic);

            IF @state <> 'DISETUJUI_SIAP'
            BEGIN
                SET @spk_target = DATEADD(DAY, @dl - 3, @today);
                SELECT @sizes_json = (SELECT size, qty FROM garment.order_detail_sizes WHERE order_detail_id = @did FOR JSON PATH);
                EXEC garment.sp_submit_spk
                    @order_detail_id = @did, @line_id = @line_use, @employee_id = @ppic,
                    @target_date = @spk_target, @sizes = @sizes_json,
                    @spk_id = @spk_id OUTPUT, @spk_no = @spk_no OUTPUT, @result = @res OUTPUT;
                IF @res <> 'SUCCESS'
                BEGIN
                    SET @err = CONCAT(N'Gagal sp_submit_spk seq ', @seq, N': ', @res);
                    THROW 50094, @err, 1;
                END;

                EXEC garment.sp_decide_spk
                    @spk_id = @spk_id, @decision = 'APPROVE', @employee_id = @dir, @result = @res OUTPUT;
                IF @res <> 'SUCCESS' THROW 50094, N'Gagal APPROVE SPK.', 1;

                UPDATE garment.spk
                SET created_at  = DATEADD(DAY, CASE WHEN @state = 'PRODUKSI_RISIKO' THEN -22 ELSE -14 END, CAST(@today AS DATETIME2(0))),
                    approved_at = DATEADD(DAY, CASE WHEN @state = 'PRODUKSI_RISIKO' THEN -20 ELSE -13 END, CAST(@today AS DATETIME2(0))),
                    target_date = @spk_target
                WHERE id = @spk_id;

                IF @state = 'SELESAI'
                BEGIN
                    -- Realistis: Cutting memakai buffer potong +6 pcs (dengan keterangan selisih)
                    -- lalu ada 3-4 pcs cacat minor sehingga lolos Packing tepat = @total_qty
                    SET @cut_buf = @total_qty + 6;
                    INSERT INTO garment.production_progress (spk_id, stage_code, work_date, qty_done, variance_note, recorded_by) VALUES
                    (@spk_id, 'CUTTING',   DATEADD(DAY, -12, @today), @cut_buf,      N'Buffer potong cadangan 6 pcs sesuai standar cutting', @spv_use),
                    (@spk_id, 'SEWING',    DATEADD(DAY, -10, @today), @total_qty + 3, NULL, @spv_use),
                    (@spk_id, 'TRIMMING',  DATEADD(DAY,  -9, @today), @total_qty + 1, NULL, @spv_use),
                    (@spk_id, 'FINISHING', DATEADD(DAY,  -8, @today), @total_qty,     NULL, @spv_use),
                    (@spk_id, 'IRONING',   DATEADD(DAY,  -8, @today), @total_qty,     NULL, @spv_use),
                    (@spk_id, 'PACKING',   DATEADD(DAY,  -7, @today), @total_qty,     NULL, @spv_use);

                    SET @qc_id = NEWID();
                    INSERT INTO garment.qc_results (id, inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed)
                    VALUES (@qc_id, 'INLINE', @spk_id, 'CUTTING', @std_use, @qc, DATEADD(DAY, -11, @today), 20, @total_qty + 3);
                    INSERT INTO garment.qc_defects (qc_id, defect_type_id, qty, action_taken) VALUES (@qc_id, @def_noda, 3, N'Ganti panel dari cadangan cutting');

                    SET @qc_id = NEWID();
                    INSERT INTO garment.qc_results (id, inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed)
                    VALUES (@qc_id, 'INLINE', @spk_id, 'SEWING', @std_use, @qc, DATEADD(DAY, -10, @today), 32, @total_qty + 1);
                    INSERT INTO garment.qc_defects (qc_id, defect_type_id, qty, action_taken) VALUES (@qc_id, @def_loncat, 2, N'Jahit ulang di lini');

                    INSERT INTO garment.qc_results (inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed) VALUES
                    ('INLINE', @spk_id, 'TRIMMING',  @std_use, @qc, DATEADD(DAY, -9, @today), 20, @total_qty),
                    ('INLINE', @spk_id, 'FINISHING', @std_use, @qc, DATEADD(DAY, -8, @today), 20, @total_qty),
                    ('FINAL',  @spk_id, 'IRONING',   @std_use, @qc, DATEADD(DAY, -7, @today), 32, @total_qty);

                    SET @ship_dt = DATEADD(DAY, -ISNULL(@ship_ago, 2), @today);
                    SET @koli = CAST(CEILING(@total_qty / 40.0) AS INT);
                    SELECT @ship_json = (
                        SELECT order_detail_id, size, qty, CONCAT('KRT-', @seq, '-', size) AS carton_no
                        FROM garment.order_detail_sizes WHERE order_detail_id = @did FOR JSON PATH
                    );
                    EXEC garment.sp_record_shipment
                        @order_id = @oid, @employee_id = @ppic,
                        @ship_date = @ship_dt, @expedition_id = @exp_use,
                        @destination_address = @addr_use, @items = @ship_json,
                        @package_count = @koli,
                        @shipment_id = @ship_id OUTPUT, @delivery_note_no = @sj_no OUTPUT, @result = @sres OUTPUT;
                    IF @sres <> N'SUCCESS'
                    BEGIN
                        SET @err = CONCAT(N'Gagal sp_record_shipment SELESAI seq ', @seq, N': ', @sres);
                        THROW 50094, @err, 1;
                    END;
                END
                ELSE IF @state = 'PRODUKSI_NORMAL'
                BEGIN
                    INSERT INTO garment.production_progress (spk_id, stage_code, work_date, qty_done, recorded_by) VALUES
                    (@spk_id, 'CUTTING',   DATEADD(DAY, -9, @today), @total_qty, @spv_use),
                    (@spk_id, 'SEWING',    DATEADD(DAY, -6, @today), @total_qty - 4, @spv_use),
                    (@spk_id, 'TRIMMING',  DATEADD(DAY, -4, @today), @total_qty - 8, @spv_use),
                    (@spk_id, 'FINISHING', DATEADD(DAY, -2, @today), CAST(@total_qty * 0.68 AS INT), @spv_use);

                    SET @qc_id = NEWID();
                    INSERT INTO garment.qc_results (id, inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed)
                    VALUES (@qc_id, 'INLINE', @spk_id, 'CUTTING', @std_use, @qc, DATEADD(DAY, -8, @today), 20, @total_qty - 2);
                    INSERT INTO garment.qc_defects (qc_id, defect_type_id, qty, action_taken) VALUES (@qc_id, @def_noda, 2, N'Bersihkan bercak kapur');

                    INSERT INTO garment.qc_results (inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed) VALUES
                    ('INLINE', @spk_id, 'SEWING',   @std_use, @qc, DATEADD(DAY, -5, @today), 32, @total_qty - 6),
                    ('INLINE', @spk_id, 'TRIMMING', @std_use, @qc, DATEADD(DAY, -3, @today), 20, @total_qty - 10);
                END
                ELSE IF @state = 'PRODUKSI_RISIKO'
                BEGIN
                    INSERT INTO garment.production_progress (spk_id, stage_code, work_date, qty_done, recorded_by) VALUES
                    (@spk_id, 'CUTTING', DATEADD(DAY, -12, @today), @total_qty, @spv_use),
                    (@spk_id, 'SEWING',  DATEADD(DAY,  -3, @today), CAST(@total_qty * 0.24 AS INT), @spv_use);

                    INSERT INTO garment.qc_results (inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed) VALUES
                    ('INLINE', @spk_id, 'CUTTING', @std_use, @qc, DATEADD(DAY, -11, @today), 20, @total_qty - 3);
                END
                ELSE IF @state = 'PRODUKSI_REJECT'
                BEGIN
                    INSERT INTO garment.production_progress (spk_id, stage_code, work_date, qty_done, recorded_by) VALUES
                    (@spk_id, 'CUTTING', DATEADD(DAY, -8, @today), @total_qty, @spv_use),
                    (@spk_id, 'SEWING',  DATEADD(DAY, -5, @today), @total_qty - 18, @spv_use);

                    SET @qc_id = NEWID();
                    INSERT INTO garment.qc_results (id, inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed)
                    VALUES (@qc_id, 'INLINE', @spk_id, 'CUTTING', @std_use, @qc, DATEADD(DAY, -7, @today), 32, @total_qty - 18);
                    INSERT INTO garment.qc_defects (qc_id, defect_type_id, qty, action_taken) VALUES
                    (@qc_id, @def_belang, 11, N'Pisahkan panel belang untuk laporan ke buyer'),
                    (@qc_id, @def_sobek,   7, N'Ganti panel dari sisa gulungan');

                    SET @qc_id = NEWID();
                    INSERT INTO garment.qc_results (id, inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed)
                    VALUES (@qc_id, 'INLINE', @spk_id, 'SEWING', @std_use, @qc, DATEADD(DAY, -4, @today), 32, @total_qty - 41);
                    INSERT INTO garment.qc_defects (qc_id, defect_type_id, qty, action_taken) VALUES
                    (@qc_id, @def_loncat, 14, N'Rework jahit ulang di Lini 1'),
                    (@qc_id, @def_ukuran,  9, N'Koreksi jahitan samping');
                END
                ELSE IF @state = 'PRODUKSI_PARSIAL'
                BEGIN
                    SET @pack_qty = @qs + @qm;
                    INSERT INTO garment.production_progress (spk_id, stage_code, work_date, qty_done, recorded_by) VALUES
                    (@spk_id, 'CUTTING',   DATEADD(DAY, -10, @today), @total_qty, @spv_use),
                    (@spk_id, 'SEWING',    DATEADD(DAY,  -8, @today), @total_qty - 5, @spv_use),
                    (@spk_id, 'TRIMMING',  DATEADD(DAY,  -6, @today), @pack_qty + 35, @spv_use),
                    (@spk_id, 'FINISHING', DATEADD(DAY,  -4, @today), @pack_qty + 18, @spv_use),
                    (@spk_id, 'IRONING',   DATEADD(DAY,  -3, @today), @pack_qty + 8,  @spv_use),
                    (@spk_id, 'PACKING',   DATEADD(DAY,  -2, @today), @pack_qty,      @spv_use);

                    INSERT INTO garment.qc_results (inspection_type, spk_id, stage_code, standard_id, inspected_by, check_date, sample_qty, qty_passed) VALUES
                    ('INLINE', @spk_id, 'CUTTING',   @std_use, @qc, DATEADD(DAY, -9, @today), 20, @total_qty - 2),
                    ('INLINE', @spk_id, 'SEWING',    @std_use, @qc, DATEADD(DAY, -7, @today), 32, @total_qty - 7),
                    ('INLINE', @spk_id, 'TRIMMING',  @std_use, @qc, DATEADD(DAY, -5, @today), 20, @pack_qty + 30),
                    ('INLINE', @spk_id, 'FINISHING', @std_use, @qc, DATEADD(DAY, -4, @today), 20, @pack_qty + 15),
                    ('FINAL',  @spk_id, 'IRONING',   @std_use, @qc, DATEADD(DAY, -3, @today), 32, @pack_qty + 4);

                    SET @ship_dt = DATEADD(DAY, -ISNULL(@ship_ago, 1), @today);
                    SET @koli = CAST(CEILING(@pack_qty / 40.0) AS INT);
                    SELECT @ship_json = (
                        SELECT order_detail_id, size, qty, CONCAT('KRT-', @seq, '-', size) AS carton_no
                        FROM garment.order_detail_sizes
                        WHERE order_detail_id = @did AND size IN ('S', 'M') FOR JSON PATH
                    );
                    EXEC garment.sp_record_shipment
                        @order_id = @oid, @employee_id = @ppic,
                        @ship_date = @ship_dt, @expedition_id = @exp_use,
                        @destination_address = @addr_use, @items = @ship_json,
                        @package_count = @koli,
                        @shipment_id = @ship_id OUTPUT, @delivery_note_no = @sj_no OUTPUT, @result = @sres OUTPUT;
                    IF @sres <> N'SUCCESS'
                    BEGIN
                        SET @err = CONCAT(N'Gagal sp_record_shipment PARSIAL seq ', @seq, N': ', @sres);
                        THROW 50094, @err, 1;
                    END;
                END;
            END;
        END;
    END;

    SET @seq += 1;
END;

-- Hitung ulang tanda Berisiko Terlambat & Melebihi Batas Reject seluruh order aktif
DECLARE @changed INT;
EXEC garment.sp_evaluate_flags @order_detail_id = NULL, @changed = @changed OUTPUT;

PRINT CONCAT(N'94-data-solaris.sql selesai: 13 buyer (termasuk PT Apparel One Indonesia), 8 supplier, 5 ekspedisi, 22 order realistis berhasil ditambahkan. Flags diperbarui: ', @changed);
GO
