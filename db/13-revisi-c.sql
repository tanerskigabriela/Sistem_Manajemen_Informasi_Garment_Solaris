-- =====================================================================
-- 13-revisi-c.sql  |  Pemilik: C  |  Revisi SMBD 21/12/2026
-- Arahan dosen: setiap angka yang dicatat sistem harus punya asal-usul
-- (diambil dari master data atau dihitung dari transaksi lain).
--
-- Isi file ini:
--   C4  garment.fn_po_suggestion       jumlah pesan PO dari kebutuhan BOM
--   C6  garment.trg_maintenances_asset_status
--                                      status alat/fasilitas ikut maintenance
--   C8  garment.sp_apply_stock_count   selisih opname -> mutasi PENYESUAIAN
--
-- C1 dan C2 tidak butuh objek baru: tabel garment.supplier_materials
-- sudah ada (04-produksi.sql) dan sekarang punya halaman kelola.
--
-- Dijalankan SETELAH 00-10 (butuh tabel dan sp_record_stock_movement).
-- Aman dijalankan ulang (CREATE OR ALTER). Izin: app_smbd sudah punya
-- SELECT dan EXECUTE pada schema garment (10-security.sql).
-- =====================================================================
USE solaris_db;
GO

/* ---------- C4: fn_po_suggestion ----------
   Saran jumlah pesan PO untuk satu order dan satu supplier.
     kebutuhan  = jumlah required_qty fn_material_requirement semua style order itu
     stok bebas = SUM(available_qty - allocated_qty) di material_stocks
     PO terbuka = jumlah pesan - jumlah diterima bersih, PO berstatus
                  DRAF / DISETUJUI / DITERIMA_SEBAGIAN
     kekurangan = kebutuhan - stok bebas - PO terbuka (minimal 0)
     saran      = 0 bila tidak kurang; minimum_order supplier bila kekurangan
                  di bawah minimum; selain itu sama dengan kekurangan.
   Bahan yang tidak ditawarkan supplier tetap ditampilkan dengan is_offered = 0
   supaya pengguna tahu harus memesan ke supplier lain. */
CREATE OR ALTER FUNCTION garment.fn_po_suggestion
    (@order_id UNIQUEIDENTIFIER, @supplier_id UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
WITH need AS (
    SELECT r.material_id, SUM(r.required_qty) AS required_qty
    FROM garment.order_details d
    CROSS APPLY garment.fn_material_requirement(d.id) r
    WHERE d.order_id = @order_id
    GROUP BY r.material_id
),
stock AS (
    SELECT material_id, SUM(available_qty - allocated_qty) AS free_qty
    FROM garment.material_stocks
    GROUP BY material_id
),
open_po AS (
    SELECT poi.material_id,
           SUM(CASE WHEN poi.ordered_qty - ISNULL(rc.net_qty, 0) > 0
                    THEN poi.ordered_qty - ISNULL(rc.net_qty, 0) ELSE 0 END) AS open_qty
    FROM garment.purchase_order_items poi
    JOIN garment.purchase_orders po ON po.id = poi.po_id
    OUTER APPLY (SELECT SUM(ri.received_qty - ri.rejected_qty) AS net_qty
                 FROM garment.material_receipt_items ri
                 WHERE ri.po_item_id = poi.id) rc
    WHERE po.status IN ('DRAF', 'DISETUJUI', 'DITERIMA_SEBAGIAN')
    GROUP BY poi.material_id
)
SELECT
    n.material_id,
    rm.material_code,
    rm.material_name,
    rm.unit,
    CAST(n.required_qty AS DECIMAL(14,2))          AS required_qty,
    CAST(ISNULL(s.free_qty, 0) AS DECIMAL(14,2))   AS stock_qty,
    CAST(ISNULL(o.open_qty, 0) AS DECIMAL(14,2))   AS open_po_qty,
    CAST(k.shortage_qty AS DECIMAL(14,2))          AS shortage_qty,
    CAST(CASE WHEN sm.material_id IS NULL THEN 0 ELSE 1 END AS BIT) AS is_offered,
    sm.offer_price,
    sm.currency,
    sm.minimum_order,
    sm.lead_time_days,
    CAST(CASE
            WHEN sm.material_id IS NULL OR k.shortage_qty <= 0 THEN 0
            WHEN k.shortage_qty < sm.minimum_order THEN sm.minimum_order
            ELSE k.shortage_qty
         END AS DECIMAL(14,2))                     AS suggested_qty
FROM need n
JOIN garment.raw_materials rm ON rm.id = n.material_id
LEFT JOIN stock s   ON s.material_id = n.material_id
LEFT JOIN open_po o ON o.material_id = n.material_id
LEFT JOIN garment.supplier_materials sm
       ON sm.material_id = n.material_id AND sm.supplier_id = @supplier_id
CROSS APPLY (SELECT CASE WHEN n.required_qty - ISNULL(s.free_qty, 0) - ISNULL(o.open_qty, 0) > 0
                         THEN n.required_qty - ISNULL(s.free_qty, 0) - ISNULL(o.open_qty, 0)
                         ELSE 0 END AS shortage_qty) k;
GO

/* ---------- C6: trg_maintenances_asset_status ----------
   Status alat dan fasilitas mengikuti maintenance, tidak diubah terpisah:
     maintenance DIKERJAKAN -> equipment PERBAIKAN / facility PERBAIKAN
     maintenance SELESAI    -> equipment AKTIF     / facility BAIK,
                               bila tidak ada maintenance lain yang masih DIKERJAKAN.
   Jadwal servis berikutnya sudah dihitung dari maintenance SELESAI terakhir
   + service_interval_days (c.aset.ts), jadi tidak perlu kolom baru. */
CREATE OR ALTER TRIGGER garment.trg_maintenances_asset_status
ON garment.maintenances
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE(status) RETURN;   -- UPDATE(status) juga TRUE untuk INSERT

    /* sedang dikerjakan */
    UPDATE e SET status = 'PERBAIKAN'
    FROM garment.equipment e
    WHERE e.status <> 'PERBAIKAN'
      AND e.id IN (SELECT equipment_id FROM inserted
                   WHERE status = 'DIKERJAKAN' AND equipment_id IS NOT NULL);

    UPDATE f SET status = 'PERBAIKAN'
    FROM garment.facilities f
    WHERE f.status <> 'PERBAIKAN'
      AND f.id IN (SELECT facility_id FROM inserted
                   WHERE status = 'DIKERJAKAN' AND facility_id IS NOT NULL);

    /* selesai, dan tidak ada pekerjaan lain yang masih berjalan */
    UPDATE e SET status = 'AKTIF'
    FROM garment.equipment e
    WHERE e.status <> 'AKTIF'
      AND e.id IN (SELECT equipment_id FROM inserted
                   WHERE status = 'SELESAI' AND equipment_id IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM garment.maintenances m
                      WHERE m.equipment_id = e.id AND m.status = 'DIKERJAKAN');

    UPDATE f SET status = 'BAIK'
    FROM garment.facilities f
    WHERE f.status <> 'BAIK'
      AND f.id IN (SELECT facility_id FROM inserted
                   WHERE status = 'SELESAI' AND facility_id IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM garment.maintenances m
                      WHERE m.facility_id = f.id AND m.status = 'DIKERJAKAN');
END;
GO

/* ---------- C8: sp_apply_stock_count ----------
   Selisih stok opname (physical_stock - system_stock) dicatat sebagai mutasi
   PENYESUAIAN lewat sp_record_stock_movement, supaya stok sistem sama dengan
   hasil hitung fisik dan asal-usul perubahannya tercatat.
     selisih < 0 : dikurangi dari lokasi, per batch (batch_no terkecil dulu)
     selisih > 0 : ditambahkan ke batch terakhir di lokasi itu, atau batch
                   baru 'OPN-yyyymmdd' bila lokasi belum punya batch bahan itu
   reference_type = 'OPNAME', reference_no = 'OPN-yyyymmdd'.
   @result: SUCCESS | NO_DIFF | NOT_FOUND | STOK_KURANG | INVALID */
CREATE OR ALTER PROCEDURE garment.sp_apply_stock_count
    @stock_count_id UNIQUEIDENTIFIER,
    @employee_id    UNIQUEIDENTIFIER,
    @adjusted_qty   DECIMAL(12,2) OUTPUT,
    @result         VARCHAR(20)   OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SELECT @adjusted_qty = 0, @result = NULL;

    DECLARE @location_id UNIQUEIDENTIFIER, @material_id UNIQUEIDENTIFIER,
            @variant_id UNIQUEIDENTIFIER, @diff DECIMAL(12,2), @count_date DATE;

    SELECT @location_id = location_id, @material_id = material_id, @variant_id = variant_id,
           @diff = physical_stock - system_stock, @count_date = count_date
    FROM garment.stock_counts
    WHERE id = @stock_count_id;

    IF @location_id IS NULL BEGIN SET @result = 'NOT_FOUND'; RETURN; END;
    IF @diff = 0 BEGIN SET @result = 'NO_DIFF'; RETURN; END;

    DECLARE @ref_no VARCHAR(30) = CONCAT('OPN-', CONVERT(CHAR(8), @count_date, 112));
    DECLARE @qty DECIMAL(12,2) = ABS(@diff);
    DECLARE @mv_id UNIQUEIDENTIFIER, @mv_result VARCHAR(20);
    DECLARE @own_tran BIT = CASE WHEN @@TRANCOUNT = 0 THEN 1 ELSE 0 END;

    BEGIN TRY
        IF @own_tran = 1 BEGIN TRANSACTION;

        IF @variant_id IS NOT NULL
        BEGIN
            /* barang jadi: tanpa batch */
            IF @diff < 0
                EXEC garment.sp_record_stock_movement
                     @movement_type = 'PENYESUAIAN', @from_location_id = @location_id,
                     @variant_id = @variant_id, @qty = @qty,
                     @reference_type = 'OPNAME', @reference_no = @ref_no, @employee_id = @employee_id,
                     @movement_id = @mv_id OUTPUT, @result = @mv_result OUTPUT;
            ELSE
                EXEC garment.sp_record_stock_movement
                     @movement_type = 'PENYESUAIAN', @to_location_id = @location_id,
                     @variant_id = @variant_id, @qty = @qty,
                     @reference_type = 'OPNAME', @reference_no = @ref_no, @employee_id = @employee_id,
                     @movement_id = @mv_id OUTPUT, @result = @mv_result OUTPUT;

            IF @mv_result <> 'SUCCESS'
            BEGIN
                SET @result = @mv_result;
                IF @own_tran = 1 ROLLBACK TRANSACTION;
                RETURN;
            END;
        END
        ELSE IF @diff > 0
        BEGIN
            /* bahan baku bertambah: batch terakhir di lokasi itu */
            DECLARE @batch_in VARCHAR(30) =
                (SELECT TOP 1 batch_no FROM garment.material_stocks
                 WHERE location_id = @location_id AND material_id = @material_id
                 ORDER BY updated_at DESC, batch_no DESC);
            IF @batch_in IS NULL SET @batch_in = @ref_no;

            EXEC garment.sp_record_stock_movement
                 @movement_type = 'PENYESUAIAN', @to_location_id = @location_id,
                 @material_id = @material_id, @batch_no = @batch_in, @qty = @qty,
                 @reference_type = 'OPNAME', @reference_no = @ref_no, @employee_id = @employee_id,
                 @movement_id = @mv_id OUTPUT, @result = @mv_result OUTPUT;

            IF @mv_result <> 'SUCCESS'
            BEGIN
                SET @result = @mv_result;
                IF @own_tran = 1 ROLLBACK TRANSACTION;
                RETURN;
            END;
        END
        ELSE
        BEGIN
            /* bahan baku berkurang: habiskan per batch, batch_no terkecil dulu */
            DECLARE @remaining DECIMAL(12,2) = @qty;
            DECLARE @batch VARCHAR(30), @free DECIMAL(12,2), @take DECIMAL(12,2);

            DECLARE b CURSOR LOCAL FAST_FORWARD FOR
                SELECT batch_no, available_qty - allocated_qty
                FROM garment.material_stocks
                WHERE location_id = @location_id AND material_id = @material_id
                  AND available_qty - allocated_qty > 0
                ORDER BY batch_no;
            OPEN b;
            FETCH NEXT FROM b INTO @batch, @free;
            WHILE @@FETCH_STATUS = 0 AND @remaining > 0
            BEGIN
                SET @take = CASE WHEN @free < @remaining THEN @free ELSE @remaining END;

                EXEC garment.sp_record_stock_movement
                     @movement_type = 'PENYESUAIAN', @from_location_id = @location_id,
                     @material_id = @material_id, @batch_no = @batch, @qty = @take,
                     @reference_type = 'OPNAME', @reference_no = @ref_no, @employee_id = @employee_id,
                     @movement_id = @mv_id OUTPUT, @result = @mv_result OUTPUT;

                IF @mv_result <> 'SUCCESS' BREAK;
                SET @remaining = @remaining - @take;
                FETCH NEXT FROM b INTO @batch, @free;
            END;
            CLOSE b;
            DEALLOCATE b;

            IF @remaining > 0 OR @mv_result <> 'SUCCESS'
            BEGIN
                SET @result = 'STOK_KURANG';
                IF @own_tran = 1 ROLLBACK TRANSACTION;
                RETURN;
            END;
        END;

        IF @own_tran = 1 COMMIT TRANSACTION;
        SELECT @adjusted_qty = @diff, @result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        IF @own_tran = 1 AND XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO
