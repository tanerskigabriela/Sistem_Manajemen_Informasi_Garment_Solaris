-- =============================================================================
-- 95-seed-smbd.sql | Seed Data Demo SMBD (Modul A, B, dan C)
-- =============================================================================
-- Dijalankan SETELAH 93-seed-demo-produksi.sql (tanpa perlu reset database).
-- Aman dijalankan ulang (idempoten) dan menggunakan Stored Procedure resmi:
--   - garment.sp_process_payroll
--   - garment.sp_post_journal
--   - garment.sp_receive_material
--   - garment.sp_record_stock_movement
--   - garment.sp_issue_invoice
--   - garment.sp_record_payment
--
-- Cakupan data:
--   1. Modul A (SDM): 2 peserta magang, absensi 5 hari kerja (+ lembur),
--      penggajian bulan lalu (DIBAYAR) & bulan berjalan (DRAF).
--   2. Modul A (Jurnal): 4 jurnal umum seimbang (modal, DP, pembelian, servis).
--   3. Modul C (Gudang & Stok): 3 PO (DITERIMA_SEBAGIAN, DISETUJUI, DRAF),
--      1 penerimaan bahan via SP, 2 mutasi stok (PINDAH & KELUAR), 2 stock opname.
--   4. Modul B (Keuangan): 2 invoice (DP LUNAS & PELUNASAN BELUM_LUNAS),
--      2 tagihan supplier (LUNAS & BELUM_LUNAS), pembayaran masuk/keluar via SP,
--      3 pajak (1 DISETOR ber-NTPN, 2 TERUTANG siap demo Setor).
--   5. Modul C (Aset & Maintenance): 3 maintenance (SELESAI lewat jadwal servis,
--      DIKERJAKAN siap Selesaikan, DILAPORKAN siap Mulai Kerjakan).
-- =============================================================================
USE solaris_db;
GO

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =============================================================================
-- 1. MODUL A — SDM: PESERTA MAGANG, ABSENSI, DAN PENGGAJIAN
-- =============================================================================
DECLARE @factory_id UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.factories WHERE factory_name = N'PT Solaris Eternal Apparels');
DECLARE @today DATE = CAST(SYSDATETIME() AS DATE);

-- 1a. Tambah 2 karyawan bertipe MAGANG (syarat trigger trg_interns_check)
INSERT INTO garment.employees
    (nik, full_name, birth_date, gender, employee_type, address, phone, email,
     factory_id, division_id, position_id, shift_id, join_date)
SELECT v.nik, v.full_name, CAST(v.birth_date AS DATE), v.gender, 'MAGANG',
       v.address, v.phone, v.email,
       @factory_id, d.id, p.id, s.id, DATEADD(DAY, -30, @today)
FROM (VALUES
    ('3372010000009001', N'Raka Pratama (Magang)', '2006-05-14', 'L', N'Jl. Slamet Riyadi No. 12, Surakarta', '081399000001', 'raka.magang@solaris.local', N'Produksi', N'Supervisor', N'Pagi'),
    ('3372010000009002', N'Nadia Putri (Magang)',  '2004-08-22', 'P', N'Jl. Ir. Sutami No. 36, Surakarta',    '081399000002', 'nadia.magang@solaris.local', N'PPIC',    N'Staf PPIC',  N'Kantor')
) AS v(nik, full_name, birth_date, gender, address, phone, email, division_name, position_name, shift_name)
JOIN garment.divisions d ON d.factory_id = @factory_id AND d.division_name = v.division_name
JOIN garment.positions p ON p.position_name = v.position_name
JOIN garment.shifts    s ON s.shift_name = v.shift_name
WHERE NOT EXISTS (SELECT 1 FROM garment.employees e WHERE e.nik = v.nik);

-- 1b. Data detail magang (garment.interns)
INSERT INTO garment.interns
    (employee_id, mentor_id, institution, major, program_type, allowance, start_date, finish_date, final_score)
SELECT e.id, m.id, v.institution, v.major, v.program_type, v.allowance,
       DATEADD(DAY, -30, @today), DATEADD(DAY, 60, @today), v.final_score
FROM (VALUES
    ('3372010000009001', N'Supervisor Lini 1', N'SMK Negeri 2 Surakarta',     N'Tata Busana',          'PKL',    1200000.00, NULL),
    ('3372010000009002', N'Staf PPIC',         N'Universitas Sebelas Maret',  N'Teknik Industri',      'KAMPUS', 1500000.00, 91.50)
) AS v(nik, mentor_name, institution, major, program_type, allowance, final_score)
JOIN garment.employees e ON e.nik = v.nik
JOIN garment.employees m ON m.full_name = v.mentor_name
WHERE NOT EXISTS (SELECT 1 FROM garment.interns i WHERE i.employee_id = e.id);

-- 1c. Absensi 5 hari terakhir di bulan berjalan (dengan jam lembur untuk payroll)
DECLARE @d1 DATE = DATEFROMPARTS(YEAR(@today), MONTH(@today), 1);
DECLARE @d2 DATE = DATEADD(DAY, 1, @d1);
DECLARE @d3 DATE = DATEADD(DAY, 2, @d1);
DECLARE @d4 DATE = DATEADD(DAY, 3, @d1);
DECLARE @d5 DATE = DATEADD(DAY, 4, @d1);

INSERT INTO garment.attendances
    (employee_id, work_date, clock_in, clock_out, overtime_hours, attendance_status)
SELECT e.id, v.work_date, v.clock_in, v.clock_out, v.ot, v.st
FROM (VALUES
    (N'Staf Sistem Informasi', @d1, CAST('08:00:00' AS TIME(0)), CAST('17:00:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Staf Sistem Informasi', @d2, CAST('08:00:00' AS TIME(0)), CAST('19:00:00' AS TIME(0)), 2.0, 'HADIR'),
    (N'Staf IT',               @d1, CAST('08:05:00' AS TIME(0)), CAST('17:05:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Staf IT',               @d2, CAST('08:00:00' AS TIME(0)), CAST('18:30:00' AS TIME(0)), 1.5, 'HADIR'),
    (N'Direktur',              @d1, CAST('08:00:00' AS TIME(0)), CAST('17:00:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Staf Marketing',        @d1, CAST('08:00:00' AS TIME(0)), CAST('17:00:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Staf Marketing',        @d2, NULL,                        NULL,                        0.0, 'IZIN'),
    (N'Staf PPIC',             @d1, CAST('08:00:00' AS TIME(0)), CAST('19:00:00' AS TIME(0)), 2.0, 'HADIR'),
    (N'Staf PPIC',             @d2, CAST('08:00:00' AS TIME(0)), CAST('17:00:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Supervisor Lini 1',     @d1, CAST('07:00:00' AS TIME(0)), CAST('17:00:00' AS TIME(0)), 2.0, 'HADIR'),
    (N'Supervisor Lini 1',     @d2, CAST('07:00:00' AS TIME(0)), CAST('16:00:00' AS TIME(0)), 1.0, 'HADIR'),
    (N'Supervisor Lini 1',     @d3, CAST('07:00:00' AS TIME(0)), CAST('15:00:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Staf QC',               @d1, CAST('07:00:00' AS TIME(0)), CAST('15:00:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Staf QC',               @d2, NULL,                        NULL,                        0.0, 'SAKIT'),
    (N'Staf QC',               @d3, CAST('07:00:00' AS TIME(0)), CAST('16:30:00' AS TIME(0)), 1.5, 'HADIR'),
    (N'Staf PPIC',             @d4, CAST('08:00:00' AS TIME(0)), CAST('17:00:00' AS TIME(0)), 0.0, 'HADIR'),
    (N'Staf Marketing',        @d5, CAST('08:00:00' AS TIME(0)), CAST('17:00:00' AS TIME(0)), 0.0, 'HADIR')
) AS v(full_name, work_date, clock_in, clock_out, ot, st)
JOIN garment.employees e ON e.full_name = v.full_name
WHERE NOT EXISTS (
    SELECT 1 FROM garment.attendances a
    WHERE a.employee_id = e.id AND a.work_date = v.work_date
);

-- 1d. Penggajian via sp_process_payroll (bulan lalu DIBAYAR, bulan ini DRAF)
DECLARE @bank_idr UNIQUEIDENTIFIER = (
    SELECT TOP 1 id FROM garment.company_bank_accounts
    WHERE factory_id = @factory_id AND currency = 'IDR'
    ORDER BY account_no
);
DECLARE @prev_month_date DATE = DATEADD(MONTH, -1, @today);
DECLARE @prev_y SMALLINT = YEAR(@prev_month_date);
DECLARE @prev_m TINYINT  = MONTH(@prev_month_date);
DECLARE @curr_y SMALLINT = YEAR(@today);
DECLARE @curr_m TINYINT  = MONTH(@today);
DECLARE @pay_rows INT;

DECLARE @prev_paid_date DATE = EOMONTH(@prev_month_date);

IF @bank_idr IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM garment.payrolls WHERE period_year = @prev_y AND period_month = @prev_m
)
BEGIN
    EXEC garment.sp_process_payroll
        @period_year     = @prev_y,
        @period_month    = @prev_m,
        @factory_id      = @factory_id,
        @bank_account_id = @bank_idr,
        @mark_paid       = 1,
        @paid_date       = @prev_paid_date,
        @rows_created    = @pay_rows OUTPUT;
END;

IF @bank_idr IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM garment.payrolls WHERE period_year = @curr_y AND period_month = @curr_m
)
BEGIN
    EXEC garment.sp_process_payroll
        @period_year     = @curr_y,
        @period_month    = @curr_m,
        @factory_id      = @factory_id,
        @bank_account_id = @bank_idr,
        @mark_paid       = 0,
        @paid_date       = NULL,
        @rows_created    = @pay_rows OUTPUT;
END;
GO

-- =============================================================================
-- 2. MODUL A — JURNAL AKUNTANSI (via garment.sp_post_journal)
-- =============================================================================
DECLARE @factory_id UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.factories WHERE factory_name = N'PT Solaris Eternal Apparels');
DECLARE @si_emp     UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.employees WHERE full_name = N'Staf Sistem Informasi');
DECLARE @today      DATE = CAST(SYSDATETIME() AS DATE);
DECLARE @j_id       UNIQUEIDENTIFIER;
DECLARE @j_no       CHAR(11);

DECLARE @j1_date DATE = DATEADD(DAY, -15, @today);
DECLARE @j2_date DATE = DATEADD(DAY, -7, @today);
DECLARE @j3_date DATE = DATEADD(DAY, -4, @today);
DECLARE @j4_date DATE = DATEADD(DAY, -1, @today);

IF NOT EXISTS (SELECT 1 FROM garment.journals WHERE reference_no = 'SEED-JRN-01')
BEGIN
    EXEC garment.sp_post_journal
        @factory_id     = @factory_id,
        @created_by     = @si_emp,
        @journal_date   = @j1_date,
        @description    = N'Setoran modal kerja awal operasional pabrik',
        @lines          = N'[{"account_code":"1-1200","debit":250000000,"credit":0},{"account_code":"3-1100","debit":0,"credit":250000000}]',
        @reference_type = 'MANUAL',
        @reference_no   = 'SEED-JRN-01',
        @journal_id     = @j_id OUTPUT,
        @journal_no     = @j_no OUTPUT;
END;

IF NOT EXISTS (SELECT 1 FROM garment.journals WHERE reference_no = 'SEED-JRN-02')
BEGIN
    EXEC garment.sp_post_journal
        @factory_id     = @factory_id,
        @created_by     = @si_emp,
        @journal_date   = @j2_date,
        @description    = N'Penerimaan uang muka (DP) order buyer domestik',
        @lines          = N'[{"account_code":"1-1200","debit":5550000,"credit":0},{"account_code":"2-4100","debit":0,"credit":5000000},{"account_code":"2-2100","debit":0,"credit":550000}]',
        @reference_type = 'INVOICE',
        @reference_no   = 'SEED-JRN-02',
        @journal_id     = @j_id OUTPUT,
        @journal_no     = @j_no OUTPUT;
END;

IF NOT EXISTS (SELECT 1 FROM garment.journals WHERE reference_no = 'SEED-JRN-03')
BEGIN
    EXEC garment.sp_post_journal
        @factory_id     = @factory_id,
        @created_by     = @si_emp,
        @journal_date   = @j3_date,
        @description    = N'Pembelian bahan baku kain dan benang dari PT Tekstil Contoh',
        @lines          = N'[{"account_code":"1-3100","debit":12540000,"credit":0},{"account_code":"1-4100","debit":1379400,"credit":0},{"account_code":"2-1100","debit":0,"credit":13919400}]',
        @reference_type = 'PO',
        @reference_no   = 'SEED-JRN-03',
        @journal_id     = @j_id OUTPUT,
        @journal_no     = @j_no OUTPUT;
END;

IF NOT EXISTS (SELECT 1 FROM garment.journals WHERE reference_no = 'SEED-JRN-04')
BEGIN
    EXEC garment.sp_post_journal
        @factory_id     = @factory_id,
        @created_by     = @si_emp,
        @journal_date   = @j4_date,
        @description    = N'Biaya perawatan berkala mesin jahit lini produksi',
        @lines          = N'[{"account_code":"5-4100","debit":350000,"credit":0},{"account_code":"1-1100","debit":0,"credit":350000}]',
        @reference_type = 'MAINTENANCE',
        @reference_no   = 'SEED-JRN-04',
        @journal_id     = @j_id OUTPUT,
        @journal_no     = @j_no OUTPUT;
END;
GO

-- =============================================================================
-- 3. MODUL C — GUDANG & STOK (PO, PENERIMAAN VIA SP, MUTASI VIA SP, OPNAME)
-- =============================================================================
DECLARE @factory_id UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.factories WHERE factory_name = N'PT Solaris Eternal Apparels');
DECLARE @ppic_emp   UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.employees WHERE full_name = N'Staf PPIC');
DECLARE @dir_emp    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.employees WHERE full_name = N'Direktur');
DECLARE @sup_tek    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.suppliers WHERE supplier_name = N'PT Tekstil Contoh');
DECLARE @sup_aks    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.suppliers WHERE supplier_name = N'CV Aksesoris Garmen Contoh');
DECLARE @wh_bahan   UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.warehouses WHERE warehouse_name = N'Gudang Bahan');
DECLARE @rak_a01    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.rack_locations WHERE warehouse_id = @wh_bahan AND rack_code = 'RM-A01');
DECLARE @rak_a02    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.rack_locations WHERE warehouse_id = @wh_bahan AND rack_code = 'RM-A02');
DECLARE @rak_a03    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.rack_locations WHERE warehouse_id = @wh_bahan AND rack_code = 'RM-A03');
DECLARE @mat_ctn    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.raw_materials WHERE material_code = 'KN-CTN-30S');
DECLARE @mat_oxf    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.raw_materials WHERE material_code = 'KN-OXF-01');
DECLARE @mat_bng    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.raw_materials WHERE material_code = 'BN-PLY-40');
DECLARE @mat_kcg    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.raw_materials WHERE material_code = 'AK-KCG-14');
DECLARE @mat_lbl    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.raw_materials WHERE material_code = 'AK-LBL-01');
DECLARE @today      DATE = CAST(SYSDATETIME() AS DATE);

-- 3a. PO #1: PT Tekstil Contoh -> DISETUJUI lalu diterima sebagian via sp_receive_material
IF NOT EXISTS (SELECT 1 FROM garment.material_receipts WHERE supplier_delivery_note_no = 'SJ-SUP-SMBD-01')
   AND @sup_tek IS NOT NULL AND @mat_ctn IS NOT NULL AND @mat_bng IS NOT NULL
BEGIN
    DECLARE @po1_no CHAR(11) = CAST(app.fn_next_doc_no('PO', @today) AS CHAR(11));
    DECLARE @po1_t  TABLE (id UNIQUEIDENTIFIER);
    DECLARE @po1_id UNIQUEIDENTIFIER;

    INSERT INTO garment.purchase_orders
        (po_no, supplier_id, factory_id, created_by, approved_by, po_date, required_date, currency, exchange_rate, status)
    OUTPUT INSERTED.id INTO @po1_t (id)
    VALUES (@po1_no, @sup_tek, @factory_id, @ppic_emp, @dir_emp, @today, DATEADD(DAY, 7, @today), 'IDR', 1, 'DISETUJUI');
    SELECT @po1_id = id FROM @po1_t;

    DECLARE @poi1_t TABLE (id UNIQUEIDENTIFIER);
    DECLARE @poi1_id UNIQUEIDENTIFIER;
    INSERT INTO garment.purchase_order_items (po_id, material_id, ordered_qty, unit_price)
    OUTPUT INSERTED.id INTO @poi1_t (id)
    VALUES (@po1_id, @mat_ctn, 100.00, 120000.00);
    SELECT @poi1_id = id FROM @poi1_t;

    INSERT INTO garment.purchase_order_items (po_id, material_id, ordered_qty, unit_price)
    VALUES (@po1_id, @mat_bng, 30.00, 18000.00);

    -- Terima sebagian item pertama (60 dari 100 kg, 2 kg ditolak -> 58 kg masuk stok)
    DECLARE @rcv_items NVARCHAR(MAX) = CONCAT(
        N'[{"po_item_id":"', CAST(@poi1_id AS NVARCHAR(36)),
        N'","origin_country":"ID","batch_no":"B-SMBD-001","received_qty":60,"rejected_qty":2,"location_id":"',
        CAST(@rak_a01 AS NVARCHAR(36)), N'"}]'
    );
    DECLARE @rcv_id UNIQUEIDENTIFIER, @rcv_res VARCHAR(20);
    EXEC garment.sp_receive_material
        @po_id                     = @po1_id,
        @warehouse_id              = @wh_bahan,
        @employee_id               = @ppic_emp,
        @supplier_delivery_note_no = 'SJ-SUP-SMBD-01',
        @arrival_date              = @today,
        @items                     = @rcv_items,
        @receipt_id                = @rcv_id OUTPUT,
        @result                    = @rcv_res OUTPUT;
END;

-- 3b. PO #2: CV Aksesoris Garmen Contoh -> status DISETUJUI (siap demo Penerimaan & Tagihan Supplier)
IF NOT EXISTS (
    SELECT 1 FROM garment.purchase_orders
    WHERE supplier_id = @sup_aks AND status = 'DISETUJUI'
) AND @sup_aks IS NOT NULL AND @mat_kcg IS NOT NULL AND @mat_lbl IS NOT NULL
BEGIN
    DECLARE @po2_no CHAR(11) = CAST(app.fn_next_doc_no('PO', @today) AS CHAR(11));
    DECLARE @po2_t  TABLE (id UNIQUEIDENTIFIER);
    DECLARE @po2_id UNIQUEIDENTIFIER;

    INSERT INTO garment.purchase_orders
        (po_no, supplier_id, factory_id, created_by, approved_by, po_date, required_date, currency, exchange_rate, status)
    OUTPUT INSERTED.id INTO @po2_t (id)
    VALUES (@po2_no, @sup_aks, @factory_id, @ppic_emp, @dir_emp, @today, DATEADD(DAY, 5, @today), 'IDR', 1, 'DISETUJUI');
    SELECT @po2_id = id FROM @po2_t;

    INSERT INTO garment.purchase_order_items (po_id, material_id, ordered_qty, unit_price)
    VALUES (@po2_id, @mat_kcg, 2000.00, 150.00),
           (@po2_id, @mat_lbl, 1500.00, 500.00);
END;

-- 3c. PO #3: PT Tekstil Contoh -> status DRAF (siap demo tombol Setujui PO)
IF NOT EXISTS (
    SELECT 1 FROM garment.purchase_orders
    WHERE supplier_id = @sup_tek AND status = 'DRAF'
) AND @sup_tek IS NOT NULL AND @mat_oxf IS NOT NULL
BEGIN
    DECLARE @po3_no CHAR(11) = CAST(app.fn_next_doc_no('PO', @today) AS CHAR(11));
    DECLARE @po3_t  TABLE (id UNIQUEIDENTIFIER);
    DECLARE @po3_id UNIQUEIDENTIFIER;

    INSERT INTO garment.purchase_orders
        (po_no, supplier_id, factory_id, created_by, po_date, required_date, currency, exchange_rate, status)
    OUTPUT INSERTED.id INTO @po3_t (id)
    VALUES (@po3_no, @sup_tek, @factory_id, @ppic_emp, @today, DATEADD(DAY, 10, @today), 'IDR', 1, 'DRAF');
    SELECT @po3_id = id FROM @po3_t;

    INSERT INTO garment.purchase_order_items (po_id, material_id, ordered_qty, unit_price)
    VALUES (@po3_id, @mat_oxf, 150.00, 35000.00);
END;

-- 3d. Mutasi stok contoh via sp_record_stock_movement (PINDAH & KELUAR)
DECLARE @mv_id UNIQUEIDENTIFIER, @mv_res VARCHAR(20);

IF NOT EXISTS (SELECT 1 FROM garment.stock_movements WHERE reference_no = 'SEED-MV-01')
   AND @rak_a01 IS NOT NULL AND @rak_a02 IS NOT NULL AND @mat_ctn IS NOT NULL
BEGIN
    EXEC garment.sp_record_stock_movement
        @movement_type    = 'PINDAH',
        @from_location_id = @rak_a01,
        @to_location_id   = @rak_a02,
        @material_id      = @mat_ctn,
        @batch_no         = 'B-2611-001',
        @qty              = 20.00,
        @reference_type   = 'TRANSFER',
        @reference_no     = 'SEED-MV-01',
        @employee_id      = @ppic_emp,
        @movement_id      = @mv_id OUTPUT,
        @result           = @mv_res OUTPUT;
END;

IF NOT EXISTS (SELECT 1 FROM garment.stock_movements WHERE reference_no = 'SEED-MV-02')
   AND @rak_a03 IS NOT NULL AND @mat_bng IS NOT NULL
BEGIN
    EXEC garment.sp_record_stock_movement
        @movement_type    = 'KELUAR',
        @from_location_id = @rak_a03,
        @to_location_id   = NULL,
        @material_id      = @mat_bng,
        @batch_no         = 'B-2611-003',
        @qty              = 5.00,
        @reference_type   = 'PRODUKSI',
        @reference_no     = 'SEED-MV-02',
        @employee_id      = @ppic_emp,
        @movement_id      = @mv_id OUTPUT,
        @result           = @mv_res OUTPUT;
END;

-- 3e. Stock Opname (2 baris: 1 cocok, 1 selisih -2.5)
IF NOT EXISTS (
    SELECT 1 FROM garment.stock_counts
    WHERE location_id = @rak_a01 AND material_id = @mat_ctn AND count_date = @today
) AND @rak_a01 IS NOT NULL AND @mat_ctn IS NOT NULL
BEGIN
    DECLARE @sys1 DECIMAL(12,2) = ISNULL((
        SELECT SUM(available_qty) FROM garment.material_stocks
        WHERE location_id = @rak_a01 AND material_id = @mat_ctn
    ), 0);
    INSERT INTO garment.stock_counts
        (location_id, material_id, variant_id, counted_by, count_date, system_stock, physical_stock)
    VALUES (@rak_a01, @mat_ctn, NULL, @ppic_emp, @today, @sys1, @sys1);
END;

IF NOT EXISTS (
    SELECT 1 FROM garment.stock_counts
    WHERE location_id = @rak_a03 AND material_id = @mat_bng AND count_date = @today
) AND @rak_a03 IS NOT NULL AND @mat_bng IS NOT NULL
BEGIN
    DECLARE @sys2 DECIMAL(12,2) = ISNULL((
        SELECT SUM(available_qty) FROM garment.material_stocks
        WHERE location_id = @rak_a03 AND material_id = @mat_bng
    ), 0);
    INSERT INTO garment.stock_counts
        (location_id, material_id, variant_id, counted_by, count_date, system_stock, physical_stock)
    VALUES (@rak_a03, @mat_bng, NULL, @ppic_emp, @today, @sys2, CASE WHEN @sys2 >= 2.5 THEN @sys2 - 2.5 ELSE @sys2 END);
END;
GO

-- =============================================================================
-- 4. MODUL B — KEUANGAN (INVOICE VIA SP, TAGIHAN SUPPLIER, PEMBAYARAN VIA SP, PAJAK)
-- =============================================================================
DECLARE @factory_id UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.factories WHERE factory_name = N'PT Solaris Eternal Apparels');
DECLARE @bank_idr   UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.company_bank_accounts WHERE factory_id = @factory_id AND currency = 'IDR' ORDER BY account_no);
DECLARE @ord_bill   UNIQUEIDENTIFIER = (
    SELECT TOP 1 id FROM garment.orders
    WHERE status IN ('DISETUJUI', 'DALAM_PRODUKSI', 'SELESAI') AND currency = 'IDR'
    ORDER BY order_date ASC, order_code ASC
);
DECLARE @today DATE = CAST(SYSDATETIME() AS DATE);
DECLARE @due14 DATE = DATEADD(DAY, 14, @today);
DECLARE @due30 DATE = DATEADD(DAY, 30, @today);

-- 4a. Invoice #1: DP -> dibayar LUNAS via sp_record_payment
IF @ord_bill IS NOT NULL AND @bank_idr IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM garment.sales_invoices WHERE order_id = @ord_bill AND invoice_type = 'DP')
BEGIN
    DECLARE @inv1_id UNIQUEIDENTIFIER, @inv1_no CHAR(12), @inv1_res VARCHAR(20);
    EXEC garment.sp_issue_invoice
        @order_id     = @ord_bill,
        @invoice_type = 'DP',
        @subtotal     = 5000000.00,
        @discount     = 0.00,
        @vat_amount   = NULL,
        @due_date     = @due14,
        @invoice_id   = @inv1_id OUTPUT,
        @invoice_no   = @inv1_no OUTPUT,
        @result       = @inv1_res OUTPUT;

    IF @inv1_res = 'SUCCESS' AND NOT EXISTS (SELECT 1 FROM garment.payments WHERE reference_no = 'TRF-SMBD-INV-01')
    BEGIN
        DECLARE @inv1_total DECIMAL(16,2) = (SELECT subtotal - discount + vat_amount FROM garment.sales_invoices WHERE id = @inv1_id);
        DECLARE @p1_id UNIQUEIDENTIFIER, @p1_res VARCHAR(20);
        EXEC garment.sp_record_payment
            @bank_account_id = @bank_idr,
            @amount          = @inv1_total,
            @payment_method  = 'TRANSFER',
            @reference_no    = 'TRF-SMBD-INV-01',
            @paid_date       = @today,
            @invoice_id      = @inv1_id,
            @status          = 'BERHASIL',
            @payment_id      = @p1_id OUTPUT,
            @result          = @p1_res OUTPUT;
    END;
END;

-- 4b. Invoice #2: PELUNASAN -> dibayar sebagian (status tetap BELUM_LUNAS, siap demo Pembayaran)
IF @ord_bill IS NOT NULL AND @bank_idr IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM garment.sales_invoices WHERE order_id = @ord_bill AND invoice_type = 'PELUNASAN')
BEGIN
    DECLARE @inv2_id UNIQUEIDENTIFIER, @inv2_no CHAR(12), @inv2_res VARCHAR(20);
    EXEC garment.sp_issue_invoice
        @order_id     = @ord_bill,
        @invoice_type = 'PELUNASAN',
        @subtotal     = 7500000.00,
        @discount     = 250000.00,
        @vat_amount   = NULL,
        @due_date     = @due30,
        @invoice_id   = @inv2_id OUTPUT,
        @invoice_no   = @inv2_no OUTPUT,
        @result       = @inv2_res OUTPUT;

    IF @inv2_res = 'SUCCESS' AND NOT EXISTS (SELECT 1 FROM garment.payments WHERE reference_no = 'TRF-SMBD-INV-02')
    BEGIN
        DECLARE @p2_id UNIQUEIDENTIFIER, @p2_res VARCHAR(20);
        EXEC garment.sp_record_payment
            @bank_account_id = @bank_idr,
            @amount          = 3000000.00,
            @payment_method  = 'TRANSFER',
            @reference_no    = 'TRF-SMBD-INV-02',
            @paid_date       = @today,
            @invoice_id      = @inv2_id,
            @status          = 'BERHASIL',
            @payment_id      = @p2_id OUTPUT,
            @result          = @p2_res OUTPUT;
    END;
END;

-- 4c. Tagihan Supplier (1 BELUM_LUNAS untuk PO #1, 1 LUNAS untuk PO #2 via sp_record_payment)
DECLARE @po_part UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.purchase_orders WHERE status = 'DITERIMA_SEBAGIAN' ORDER BY po_date DESC);
DECLARE @po_appr UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.purchase_orders WHERE status = 'DISETUJUI' ORDER BY po_date DESC);

IF @po_part IS NOT NULL AND NOT EXISTS (SELECT 1 FROM garment.supplier_bills WHERE supplier_invoice_no = 'INV-TEK-SMBD-01')
BEGIN
    INSERT INTO garment.supplier_bills (po_id, supplier_invoice_no, bill_date, due_date, currency, total, status)
    VALUES (@po_part, 'INV-TEK-SMBD-01', @today, DATEADD(DAY, 30, @today), 'IDR', 12540000.00, 'BELUM_LUNAS');
END;

IF @po_appr IS NOT NULL AND @bank_idr IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM garment.supplier_bills WHERE supplier_invoice_no = 'INV-AKS-SMBD-02')
BEGIN
    DECLARE @bill2_t TABLE (id UNIQUEIDENTIFIER);
    DECLARE @bill2_id UNIQUEIDENTIFIER;
    INSERT INTO garment.supplier_bills (po_id, supplier_invoice_no, bill_date, due_date, currency, total, status)
    OUTPUT INSERTED.id INTO @bill2_t (id)
    VALUES (@po_appr, 'INV-AKS-SMBD-02', @today, DATEADD(DAY, 14, @today), 'IDR', 1050000.00, 'BELUM_LUNAS');
    SELECT @bill2_id = id FROM @bill2_t;

    DECLARE @pb_id UNIQUEIDENTIFIER, @pb_res VARCHAR(20);
    EXEC garment.sp_record_payment
        @bank_account_id = @bank_idr,
        @amount          = 1050000.00,
        @payment_method  = 'TRANSFER',
        @reference_no    = 'TRF-SMBD-BILL-01',
        @paid_date       = @today,
        @bill_id         = @bill2_id,
        @status          = 'BERHASIL',
        @payment_id      = @pb_id OUTPUT,
        @result          = @pb_res OUTPUT;
END;

-- 4d. Pajak (1 DISETOR ber-NTPN masa bulan lalu, 2 TERUTANG masa bulan ini siap demo Setor)
DECLARE @tax_ppn   UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.tax_types WHERE tax_name = N'PPN' ORDER BY valid_from DESC);
DECLARE @tax_pph21 UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.tax_types WHERE tax_name = N'PPh 21' ORDER BY valid_from DESC);
DECLARE @prev_m_d  DATE = DATEADD(MONTH, -1, @today);

IF @tax_ppn IS NOT NULL AND NOT EXISTS (SELECT 1 FROM garment.taxes WHERE reference_no = 'TAX-SMBD-PPN-01')
BEGIN
    INSERT INTO garment.taxes
        (tax_type_id, factory_id, tax_year, tax_month, tax_base_amount, tax_invoice_no, reference_type, reference_no, ntpn, status, deposit_date)
    VALUES
        (@tax_ppn, @factory_id, YEAR(@prev_m_d), MONTH(@prev_m_d), 15000000.00, '010.001-26.00000001', 'INVOICE', 'TAX-SMBD-PPN-01', 'NTPN2611SMBD0001', 'DISETOR', EOMONTH(@prev_m_d));
END;

IF @tax_ppn IS NOT NULL AND NOT EXISTS (SELECT 1 FROM garment.taxes WHERE reference_no = 'TAX-SMBD-PPN-02')
BEGIN
    INSERT INTO garment.taxes
        (tax_type_id, factory_id, tax_year, tax_month, tax_base_amount, tax_invoice_no, reference_type, reference_no, ntpn, status, deposit_date)
    VALUES
        (@tax_ppn, @factory_id, YEAR(@today), MONTH(@today), 12250000.00, '010.001-26.00000002', 'INVOICE', 'TAX-SMBD-PPN-02', NULL, 'TERUTANG', NULL);
END;

IF @tax_pph21 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM garment.taxes WHERE reference_no = 'TAX-SMBD-PPH21-01')
BEGIN
    INSERT INTO garment.taxes
        (tax_type_id, factory_id, tax_year, tax_month, tax_base_amount, tax_invoice_no, reference_type, reference_no, ntpn, status, deposit_date)
    VALUES
        (@tax_pph21, @factory_id, YEAR(@today), MONTH(@today), 30000000.00, NULL, 'PAYROLL', 'TAX-SMBD-PPH21-01', NULL, 'TERUTANG', NULL);
END;
GO

-- =============================================================================
-- 5. MODUL C — ASET & MAINTENANCE (SELESAI Lewat Jadwal, DIKERJAKAN, DILAPORKAN)
-- =============================================================================
DECLARE @spv_emp UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.employees WHERE full_name = N'Supervisor Lini 1');
DECLARE @it_emp  UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.employees WHERE full_name = N'Staf IT');
DECLARE @eq1     UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.equipment WHERE serial_no = 'SN-JHT-1001');
DECLARE @eq2     UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.equipment WHERE serial_no = 'SN-OBR-1001');
DECLARE @fac1    UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.facilities ORDER BY facility_name);

-- 5a. SELESAI 99 hari lalu (interval 90 hari -> next_service_due lewat, badge "Lewat" tampil)
IF @eq1 IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM garment.maintenances WHERE damage_description = N'[Seed] Servis berkala dan penggantian oli mesin jahit L1-01'
)
BEGIN
    INSERT INTO garment.maintenances
        (equipment_id, facility_id, reported_by, technician_id, maintenance_type, damage_description, corrective_action, repair_cost, status, reported_date, finish_date)
    VALUES
        (@eq1, NULL, @spv_emp, @it_emp, 'PREVENTIF',
         N'[Seed] Servis berkala dan penggantian oli mesin jahit L1-01',
         N'Pembersihan rotary hook, ganti oli, dan kalibrasi tegangan benang',
         350000.00, 'SELESAI',
         DATEADD(DAY, -100, SYSDATETIME()), DATEADD(DAY, -99, SYSDATETIME()));
END;

-- 5b. DIKERJAKAN (siap demo tombol Selesaikan)
IF @eq2 IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM garment.maintenances WHERE damage_description = N'[Seed] Pisau potong mesin obras L1-01 tumpul dan bergetar'
)
BEGIN
    INSERT INTO garment.maintenances
        (equipment_id, facility_id, reported_by, technician_id, maintenance_type, damage_description, status, reported_date)
    VALUES
        (@eq2, NULL, @spv_emp, @it_emp, 'KOREKTIF',
         N'[Seed] Pisau potong mesin obras L1-01 tumpul dan bergetar',
         'DIKERJAKAN', DATEADD(DAY, -2, SYSDATETIME()));
END;

-- 5c. DILAPORKAN (fasilitas, siap demo tombol Mulai Kerjakan)
IF @fac1 IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM garment.maintenances WHERE damage_description = N'[Seed] Pemeriksaan rutin instalasi dan ventilasi ruang produksi'
)
BEGIN
    INSERT INTO garment.maintenances
        (equipment_id, facility_id, reported_by, maintenance_type, damage_description, status, reported_date)
    VALUES
        (NULL, @fac1, @spv_emp, 'PREVENTIF',
         N'[Seed] Pemeriksaan rutin instalasi dan ventilasi ruang produksi',
         'DILAPORKAN', SYSDATETIME());
END;
GO

PRINT N'=== 95-seed-smbd.sql selesai dijalankan dengan sukses ===';
GO
