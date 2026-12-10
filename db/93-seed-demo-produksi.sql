-- =============================================================================
-- 93-seed-demo-produksi.sql | Pemilik: C | Rencana Kerja Hari 13 (data demo)
-- Data demo produksi supaya halaman Pengiriman, Surat Jalan, Riwayat Pengiriman,
-- Rekap, dan Dashboard langsung punya isi. Dijalankan setelah 92-seed-produksi.sql.
--
-- Hasil (order PO-BRT-0001 menjadi DALAM_PRODUKSI):
--   - Kaos Basic Hitam : SPK disetujui, progres dan QC lengkap sampai Packing.
--                        485 pcs siap kirim (dibatasi sisa pesanan per ukuran).
--   - Kaos Basic Putih : SPK disetujui, produksi masih berjalan (Cutting selesai,
--                        QC Cutting selesai, Sewing baru sebagian).
--   - Kemeja Kerja Biru: tidak diubah (bahan belum dicatat, contoh ERR-SPK-02).
--   Order NKO (MENUNGGU_PERSETUJUAN) tidak diubah.
--
-- SPK dibuat dan diputuskan lewat sp_submit_spk dan sp_decide_spk, sehingga nomor
-- SPK, status order, dan notifikasi mengikuti aturan yang sama dengan aplikasi.
-- Tanggal dihitung mundur dari hari skrip dijalankan. Data hanya contoh.
-- =============================================================================
USE solaris_db;
GO

SET NOCOUNT ON;
GO

DECLARE @today DATE = CAST(SYSDATETIME() AS DATE);

DECLARE @ppic UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Staf PPIC');
DECLARE @dir  UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Direktur');
DECLARE @spv  UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Supervisor Lini 1');
DECLARE @qc   UNIQUEIDENTIFIER = (SELECT id FROM garment.employees WHERE full_name = N'Staf QC');
DECLARE @line UNIQUEIDENTIFIER = (SELECT id FROM garment.production_lines WHERE line_name = N'Lini 1');
DECLARE @std  UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM garment.qc_standards
                                  WHERE type_code = 'KS' AND parameter_name = N'Kerapian jahitan');

DECLARE @hitam UNIQUEIDENTIFIER = (
    SELECT d.id FROM garment.order_details d
    JOIN garment.orders o ON o.id = d.order_id
    JOIN garment.items i  ON i.id = d.item_id
    WHERE o.buyer_po_no = 'PO-BRT-0001' AND i.buyer_style_name = N'Basic Tee' AND d.color = N'Hitam');
DECLARE @putih UNIQUEIDENTIFIER = (
    SELECT d.id FROM garment.order_details d
    JOIN garment.orders o ON o.id = d.order_id
    JOIN garment.items i  ON i.id = d.item_id
    WHERE o.buyer_po_no = 'PO-BRT-0001' AND i.buyer_style_name = N'Basic Tee' AND d.color = N'Putih');

IF @ppic IS NULL OR @dir IS NULL OR @spv IS NULL OR @qc IS NULL OR @line IS NULL OR @std IS NULL
   OR @hitam IS NULL OR @putih IS NULL
    THROW 50093, N'Data dasar untuk seed demo tidak ditemukan. Jalankan skrip 00 sampai 92 terlebih dahulu.', 1;

DECLARE @spk_hitam UNIQUEIDENTIFIER, @spk_putih UNIQUEIDENTIFIER,
        @spk_no CHAR(12), @result VARCHAR(20), @sizes NVARCHAR(MAX);

-- ---------------------------------------------------------------------------
-- 1. SPK: diajukan PPIC lalu disetujui Pimpinan (jumlah = pesanan per ukuran)
-- ---------------------------------------------------------------------------
SELECT @sizes = (SELECT size, qty FROM garment.order_detail_sizes
                 WHERE order_detail_id = @hitam FOR JSON PATH);
EXEC garment.sp_submit_spk @order_detail_id = @hitam, @line_id = @line, @employee_id = @ppic,
     @target_date = '2026-12-20', @sizes = @sizes,
     @spk_id = @spk_hitam OUTPUT, @spk_no = @spk_no OUTPUT, @result = @result OUTPUT;
IF @result <> 'SUCCESS' THROW 50093, N'Gagal membuat SPK Kaos Basic Hitam.', 1;
EXEC garment.sp_decide_spk @spk_id = @spk_hitam, @decision = 'APPROVE', @employee_id = @dir, @result = @result OUTPUT;
IF @result <> 'SUCCESS' THROW 50093, N'Gagal menyetujui SPK Kaos Basic Hitam.', 1;

SELECT @sizes = (SELECT size, qty FROM garment.order_detail_sizes
                 WHERE order_detail_id = @putih FOR JSON PATH);
EXEC garment.sp_submit_spk @order_detail_id = @putih, @line_id = @line, @employee_id = @ppic,
     @target_date = '2026-12-24', @sizes = @sizes,
     @spk_id = @spk_putih OUTPUT, @spk_no = @spk_no OUTPUT, @result = @result OUTPUT;
IF @result <> 'SUCCESS' THROW 50093, N'Gagal membuat SPK Kaos Basic Putih.', 1;
EXEC garment.sp_decide_spk @spk_id = @spk_putih, @decision = 'APPROVE', @employee_id = @dir, @result = @result OUTPUT;
IF @result <> 'SUCCESS' THROW 50093, N'Gagal menyetujui SPK Kaos Basic Putih.', 1;

-- Waktu pengajuan dan persetujuan dimundurkan agar urut dengan tanggal progres
UPDATE garment.spk
SET created_at  = DATEADD(DAY, -10, CAST(@today AS DATETIME2(0))),
    approved_at = DATEADD(DAY, -9,  CAST(@today AS DATETIME2(0)))
WHERE id IN (@spk_hitam, @spk_putih);

-- ---------------------------------------------------------------------------
-- 2. Progres harian (Supervisor) dan hasil QC (QC)
--    Aturan yang dipenuhi: Cutting = jumlah SPK (tanpa keterangan selisih),
--    tiap tahap <= lolos QC tahap sebelumnya, lolos QC <= selesai, Packing tanpa QC.
-- ---------------------------------------------------------------------------
DECLARE @p TABLE (spk_id UNIQUEIDENTIFIER, stage_code VARCHAR(10), d INT, qty INT);
INSERT INTO @p VALUES
    -- Kaos Basic Hitam (500 pcs): lengkap sampai Packing
    (@spk_hitam, 'CUTTING',   -8, 300), (@spk_hitam, 'CUTTING',   -7, 200),
    (@spk_hitam, 'SEWING',    -6, 250), (@spk_hitam, 'SEWING',    -5, 245),
    (@spk_hitam, 'TRIMMING',  -4, 490),
    (@spk_hitam, 'FINISHING', -3, 488),
    (@spk_hitam, 'IRONING',   -2, 485),
    (@spk_hitam, 'PACKING',   -1, 485),
    -- Kaos Basic Putih (200 pcs): masih berjalan
    (@spk_putih, 'CUTTING',   -4, 200),
    (@spk_putih, 'SEWING',    -2, 120);

INSERT INTO garment.production_progress (spk_id, stage_code, work_date, qty_done, recorded_by)
SELECT spk_id, stage_code, DATEADD(DAY, d, @today), qty, @spv FROM @p;

DECLARE @q TABLE (spk_id UNIQUEIDENTIFIER, stage_code VARCHAR(10), d INT, passed INT,
                  defect NVARCHAR(50) NULL, defect_qty INT NULL);
INSERT INTO @q VALUES
    (@spk_hitam, 'CUTTING',   -7, 495, N'Ukuran tidak sesuai',   5),
    (@spk_hitam, 'SEWING',    -5, 490, N'Jahitan loncat',        5),
    (@spk_hitam, 'TRIMMING',  -4, 488, N'Benang tidak dipotong', 2),
    (@spk_hitam, 'FINISHING', -3, 485, N'Noda',                  3),
    (@spk_hitam, 'IRONING',   -2, 485, NULL,                     NULL),
    (@spk_putih, 'CUTTING',   -3, 198, N'Noda',                  2);

DECLARE @qc_ids TABLE (id UNIQUEIDENTIFIER, spk_id UNIQUEIDENTIFIER, stage_code VARCHAR(10));
INSERT INTO garment.qc_results (inspection_type, spk_id, stage_code, standard_id, inspected_by,
                                check_date, sample_qty, qty_passed)
OUTPUT inserted.id, inserted.spk_id, inserted.stage_code INTO @qc_ids
SELECT 'INLINE', spk_id, stage_code, @std, @qc, DATEADD(DAY, d, @today), 20, passed FROM @q;

INSERT INTO garment.qc_defects (qc_id, defect_type_id, qty)
SELECT r.id, t.id, q.defect_qty
FROM @q q
JOIN @qc_ids r ON r.spk_id = q.spk_id AND r.stage_code = q.stage_code
JOIN garment.defect_types t ON t.defect_name = q.defect
WHERE q.defect IS NOT NULL;

-- Perbarui tanda berisiko dan melebihi batas reject untuk semua style
DECLARE @changed INT;
EXEC garment.sp_evaluate_flags @order_detail_id = NULL, @changed = @changed OUTPUT;

PRINT N'Seed demo produksi selesai: Kaos Basic Hitam siap kirim, Kaos Basic Putih sedang produksi.';
GO
