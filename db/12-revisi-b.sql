/* =============================================================================
   12-revisi-b.sql — Revisi SMBD modul B (Keuangan), 21/12/2026
   Jalankan SETELAH 10-security.sql dan SEBELUM file seed 90-95.

   Isi:
     1. garment.exchange_rates      tabel kurs (asal-usul kurs pembayaran)      [B4]
     2. garment.fn_exchange_rate    kurs terakhir sebelum/pada tanggal tertentu   [B4]
     3. garment.fn_order_value      nilai bruto, diskon, nilai bersih order       [B1-B3]
     4. garment.fn_invoice_preview  rincian subtotal/diskon/PPN/kurs invoice     [B1-B4]
     5. garment.sp_issue_invoice    (CREATE OR ALTER) memakai fn_invoice_preview;
                                    PPN Keluaran otomatis ke garment.taxes        [B1-B5]
     6. trg_supplier_bills_ppn_masukan  PPN Masukan otomatis ke garment.taxes    [B5]
     7. Data contoh kurs (ASUMSI, bukan data PT Solaris)

   Hak akses: app_smbd sudah mendapat SELECT/INSERT/UPDATE/EXECUTE tingkat schema
   garment di 10-security.sql, jadi objek baru di sini ikut terjangkau tanpa GRANT
   tambahan. DELETE tidak diberikan untuk exchange_rates.
   ============================================================================= */
USE solaris_db;
GO

/* ---------------------------------------------------------------------
   1. exchange_rates — satu kurs per mata uang per tanggal.
      Kurs IDR tidak disimpan (selalu 1).
   --------------------------------------------------------------------- */
IF OBJECT_ID(N'garment.exchange_rates', N'U') IS NULL
CREATE TABLE garment.exchange_rates (
    currency  CHAR(3)       NOT NULL,
    rate_date DATE          NOT NULL,
    rate      DECIMAL(12,4) NOT NULL,          -- 1 unit mata uang = rate rupiah
    source    NVARCHAR(60)  NOT NULL,          -- contoh: Kurs Transaksi BI (JISDOR)
    CONSTRAINT pk_exchange_rates PRIMARY KEY (currency, rate_date),
    CONSTRAINT ck_exchange_rates_currency CHECK (currency COLLATE Latin1_General_BIN LIKE '[A-Z][A-Z][A-Z]' AND currency <> 'IDR'),
    CONSTRAINT ck_exchange_rates_rate CHECK (rate > 0)
);
GO

/* ---------------------------------------------------------------------
   2. fn_exchange_rate — kurs yang berlaku pada @at:
      IDR -> 1; mata uang lain -> kurs dengan rate_date terbaru <= @at;
      NULL bila belum ada kurs.
   --------------------------------------------------------------------- */
CREATE OR ALTER FUNCTION garment.fn_exchange_rate (@currency CHAR(3), @at DATE)
RETURNS DECIMAL(12,4)
AS
BEGIN
    IF @currency IS NULL OR @currency = 'IDR' RETURN 1;
    RETURN (SELECT TOP (1) rate
            FROM garment.exchange_rates
            WHERE currency = @currency AND rate_date <= @at
            ORDER BY rate_date DESC);
END;
GO

/* ---------------------------------------------------------------------
   3. fn_order_value — nilai satu order dari kontrak:
      gross_amount    = SUM((qty - cancelled_qty) * unit_price)
      discount_amount = SUM((qty - cancelled_qty) * unit_price * discount_pct / 100)
      net_amount      = gross_amount - discount_amount
   --------------------------------------------------------------------- */
CREATE OR ALTER FUNCTION garment.fn_order_value (@order_id UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT CAST(ISNULL(SUM((z.qty - z.cancelled_qty) * d.unit_price), 0) AS DECIMAL(16,2)) AS gross_amount,
           CAST(ISNULL(SUM((z.qty - z.cancelled_qty) * d.unit_price * d.discount_pct / 100.0), 0) AS DECIMAL(16,2)) AS discount_amount,
           CAST(ISNULL(SUM((z.qty - z.cancelled_qty) * d.unit_price), 0) AS DECIMAL(16,2))
         - CAST(ISNULL(SUM((z.qty - z.cancelled_qty) * d.unit_price * d.discount_pct / 100.0), 0) AS DECIMAL(16,2)) AS net_amount
    FROM garment.order_details d
    JOIN garment.order_detail_sizes z ON z.order_detail_id = d.id
    WHERE d.order_id = @order_id;
GO

/* ---------------------------------------------------------------------
   4. fn_invoice_preview — rincian nilai invoice DP/PELUNASAN sebelum terbit.
      Dipakai sp_issue_invoice dan endpoint preview supaya angka di layar
      sama persis dengan angka yang disimpan.
      - DP        : subtotal = gross x dp_pct / 100
                    discount = diskon order x dp_pct / 100
      - PELUNASAN tanpa surat jalan:
                    subtotal = gross - subtotal invoice DP/PELUNASAN yang tidak BATAL
                    discount = diskon order - diskon invoice tersebut
      - PELUNASAN dengan surat jalan:
                    nilai kiriman = SUM(qty kirim x unit_price), diskon kiriman
                    = SUM(qty kirim x unit_price x discount_pct / 100);
                    bila sudah ada DP, keduanya dikali (1 - dp_pct / 100)
                    karena porsi DP sudah ditagih; hasilnya dibatasi sisa tagihan.
      - PPN       = (subtotal - discount) x tarif PPN bila level order PPN.
      - Kurs      = exchange_rates pada hari ini; bila belum ada, kurs order.
   --------------------------------------------------------------------- */
CREATE OR ALTER FUNCTION garment.fn_invoice_preview
    (@order_id UNIQUEIDENTIFIER, @invoice_type VARCHAR(9), @shipment_id UNIQUEIDENTIFIER, @at DATE)
RETURNS TABLE
AS
RETURN
    WITH o AS (
        SELECT o.id, o.currency, o.exchange_rate AS order_rate,
               l.min_down_payment_pct AS dp_pct, l.vat_treatment
        FROM garment.orders o
        JOIN garment.order_levels l ON l.level_code = o.level_code
        WHERE o.id = @order_id
    ),
    v AS (
        SELECT gross_amount, discount_amount FROM garment.fn_order_value(@order_id)
    ),
    billed AS (
        SELECT CAST(ISNULL(SUM(subtotal), 0) AS DECIMAL(16,2)) AS billed_subtotal,
               CAST(ISNULL(SUM(discount), 0) AS DECIMAL(16,2)) AS billed_discount,
               CAST(ISNULL(SUM(CASE WHEN invoice_type = 'DP' THEN 1 ELSE 0 END), 0) AS INT) AS dp_count
        FROM garment.sales_invoices
        WHERE order_id = @order_id AND invoice_type IN ('DP', 'PELUNASAN') AND status <> 'BATAL'
    ),
    ship AS (
        SELECT CAST(ISNULL(SUM(si.qty * d.unit_price), 0) AS DECIMAL(16,2)) AS ship_gross,
               CAST(ISNULL(SUM(si.qty * d.unit_price * d.discount_pct / 100.0), 0) AS DECIMAL(16,2)) AS ship_discount
        FROM garment.shipment_items si
        JOIN garment.order_details d ON d.id = si.order_detail_id
        WHERE si.shipment_id = @shipment_id AND d.order_id = @order_id
    ),
    vat AS (
        SELECT TOP (1) id AS vat_type_id, rate_pct
        FROM garment.tax_types
        WHERE tax_name = N'PPN' AND valid_from <= @at
        ORDER BY valid_from DESC
    ),
    calc AS (
        SELECT o.currency, o.order_rate, o.dp_pct, o.vat_treatment,
               v.gross_amount, v.discount_amount, b.billed_subtotal, b.billed_discount, b.dp_count,
               s.ship_gross, s.ship_discount,
               CAST(v.gross_amount - b.billed_subtotal AS DECIMAL(16,2)) AS remaining_subtotal,
               CAST(v.discount_amount - b.billed_discount AS DECIMAL(16,2)) AS remaining_discount,
               CAST(ROUND(s.ship_gross * CASE WHEN b.dp_count > 0 THEN 1 - o.dp_pct / 100.0 ELSE 1 END, 2) AS DECIMAL(16,2)) AS ship_subtotal_net_dp,
               CAST(ROUND(s.ship_discount * CASE WHEN b.dp_count > 0 THEN 1 - o.dp_pct / 100.0 ELSE 1 END, 2) AS DECIMAL(16,2)) AS ship_discount_net_dp
        FROM o
        CROSS JOIN v
        CROSS JOIN billed b
        CROSS JOIN ship s
    ),
    amt AS (
        SELECT c.*,
               CAST(CASE
                   WHEN @invoice_type = 'DP' THEN ROUND(c.gross_amount * c.dp_pct / 100.0, 2)
                   WHEN @invoice_type = 'PELUNASAN' AND @shipment_id IS NULL THEN c.remaining_subtotal
                   WHEN @invoice_type = 'PELUNASAN' THEN
                        CASE WHEN c.ship_subtotal_net_dp < c.remaining_subtotal THEN c.ship_subtotal_net_dp ELSE c.remaining_subtotal END
               END AS DECIMAL(16,2)) AS subtotal,
               CAST(CASE
                   WHEN @invoice_type = 'DP' THEN ROUND(c.discount_amount * c.dp_pct / 100.0, 2)
                   WHEN @invoice_type = 'PELUNASAN' AND @shipment_id IS NULL THEN c.remaining_discount
                   WHEN @invoice_type = 'PELUNASAN' THEN
                        CASE WHEN c.ship_discount_net_dp < c.remaining_discount THEN c.ship_discount_net_dp ELSE c.remaining_discount END
               END AS DECIMAL(16,2)) AS discount
        FROM calc c
    )
    SELECT a.currency, a.dp_pct, a.vat_treatment,
           a.gross_amount, a.discount_amount, a.billed_subtotal, a.billed_discount, a.dp_count,
           a.ship_gross, a.ship_discount, a.remaining_subtotal, a.remaining_discount,
           a.subtotal, a.discount,
           CAST(CASE WHEN a.vat_treatment = 'PPN' THEN ISNULL(t.rate_pct, 0) ELSE 0 END AS DECIMAL(5,2)) AS vat_pct,
           CAST(CASE WHEN a.vat_treatment = 'PPN' THEN t.vat_type_id END AS UNIQUEIDENTIFIER) AS vat_type_id,
           CAST((a.subtotal - a.discount) * CASE WHEN a.vat_treatment = 'PPN' THEN ISNULL(t.rate_pct, 0) ELSE 0 END / 100
                AS DECIMAL(16,2)) AS vat_amount,
           CAST(ISNULL(garment.fn_exchange_rate(a.currency, @at), a.order_rate) AS DECIMAL(12,4)) AS exchange_rate,
           CAST(CASE WHEN a.currency = 'IDR' THEN 'IDR'
                     WHEN garment.fn_exchange_rate(a.currency, @at) IS NOT NULL THEN 'EXCHANGE_RATES'
                     ELSE 'KURS_ORDER' END AS VARCHAR(14)) AS rate_source
    FROM amt a
    LEFT JOIN vat t ON 1 = 1;
GO

/* ---------------------------------------------------------------------
   5. sp_issue_invoice (revisi)
      Perubahan dari versi 09-objects-order.sql:
      - DP dan PELUNASAN: subtotal, diskon, PPN, dan kurs diambil dari
        fn_invoice_preview; nilai @subtotal/@discount/@vat_amount yang
        dikirim untuk kedua jenis ini diabaikan.
        Ditolak DP_EXISTS bila order sudah punya invoice DP yang tidak BATAL,
        NOTHING_TO_BILL bila tidak ada sisa yang bisa ditagih, dan
        INVALID_SHIPMENT bila surat jalan sudah punya invoice yang tidak BATAL.
      - DENDA: tetap seperti sebelumnya (subtotal dari penalty_amount), kurs
        mengikuti aturan yang sama dengan DP/PELUNASAN.
      - Bila PPN > 0: satu baris PPN Keluaran dicatat ke garment.taxes,
        DPP = (subtotal - discount) x kurs (dalam rupiah), referensi = nomor invoice.
      Parameter lama tidak berubah sehingga pemanggil lama (seed, backend) tetap jalan.
   --------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE garment.sp_issue_invoice
    @order_id UNIQUEIDENTIFIER,
    @invoice_type VARCHAR(9),
    @subtotal DECIMAL(16,2) = NULL,
    @discount DECIMAL(16,2) = 0,
    @vat_amount DECIMAL(16,2) = NULL,
    @due_date DATE = NULL,
    @shipment_id UNIQUEIDENTIFIER = NULL,
    @cancellation_id UNIQUEIDENTIFIER = NULL,
    @invoice_id UNIQUEIDENTIFIER OUTPUT,
    @invoice_no CHAR(12) OUTPUT,
    @result VARCHAR(20) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SELECT @invoice_id = NULL, @invoice_no = NULL, @result = NULL;

    DECLARE @status VARCHAR(20), @term SMALLINT, @today DATE = CAST(SYSDATETIME() AS DATE),
            @factory_id UNIQUEIDENTIFIER, @currency CHAR(3), @rate DECIMAL(12,4),
            @vat_type_id UNIQUEIDENTIFIER, @dp_count INT;

    SELECT @status = o.status, @term = b.payment_term_days, @factory_id = o.factory_id
    FROM garment.orders o
    JOIN garment.buyers b ON b.id = o.buyer_id
    WHERE o.id = @order_id;

    IF @status IS NULL BEGIN SET @result = 'NOT_FOUND'; RETURN; END;
    IF ISNULL(@invoice_type, '') NOT IN ('DP', 'PELUNASAN', 'DENDA') BEGIN SET @result = 'INVALID_TYPE'; RETURN; END;

    IF @shipment_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM garment.shipments WHERE id = @shipment_id AND order_id = @order_id)
        BEGIN SET @result = 'INVALID_SHIPMENT'; RETURN; END;

    IF @invoice_type = 'DENDA'
    BEGIN
        IF @status <> 'DIBATALKAN'
           OR NOT EXISTS (SELECT 1 FROM garment.order_cancellations
                          WHERE id = @cancellation_id AND order_id = @order_id AND status = 'DISETUJUI')
            BEGIN SET @result = 'INVALID_CANCELLATION'; RETURN; END;
        IF @subtotal IS NULL
            SELECT @subtotal = penalty_amount FROM garment.order_cancellations WHERE id = @cancellation_id;
        SET @discount = ISNULL(@discount, 0);
        SET @vat_amount = ISNULL(@vat_amount, 0);
        SELECT @currency = currency, @rate = exchange_rate
        FROM garment.fn_invoice_preview(@order_id, 'DENDA', NULL, @today);
    END
    ELSE
    BEGIN
        IF @status NOT IN ('DISETUJUI', 'DALAM_PRODUKSI', 'SELESAI') BEGIN SET @result = 'ORDER_NOT_BILLABLE'; RETURN; END;
        IF @cancellation_id IS NOT NULL BEGIN SET @result = 'INVALID_CANCELLATION'; RETURN; END;
        IF @invoice_type = 'DP' AND @shipment_id IS NOT NULL BEGIN SET @result = 'INVALID_SHIPMENT'; RETURN; END;
        IF @shipment_id IS NOT NULL
           AND EXISTS (SELECT 1 FROM garment.sales_invoices
                       WHERE shipment_id = @shipment_id AND invoice_type = 'PELUNASAN' AND status <> 'BATAL')
            BEGIN SET @result = 'INVALID_SHIPMENT'; RETURN; END;

        SELECT @subtotal = subtotal, @discount = discount, @vat_amount = vat_amount,
               @vat_type_id = vat_type_id, @currency = currency, @rate = exchange_rate, @dp_count = dp_count
        FROM garment.fn_invoice_preview(@order_id, @invoice_type, @shipment_id, @today);

        IF @invoice_type = 'DP' AND @dp_count > 0 BEGIN SET @result = 'DP_EXISTS'; RETURN; END;
        IF @invoice_type = 'PELUNASAN' AND ISNULL(@subtotal - @discount, 0) <= 0
            BEGIN SET @result = 'NOTHING_TO_BILL'; RETURN; END;
    END;

    IF @subtotal IS NULL OR @subtotal <= 0 OR @discount < 0 OR @discount > @subtotal OR @vat_amount < 0
        BEGIN SET @result = 'INVALID_AMOUNT'; RETURN; END;

    SET @due_date = ISNULL(@due_date, DATEADD(DAY, ISNULL(@term, 0), @today));

    DECLARE @own_tran BIT = CASE WHEN @@TRANCOUNT = 0 THEN 1 ELSE 0 END;

    BEGIN TRY
        IF @own_tran = 1 BEGIN TRANSACTION;

        DECLARE @lock INT,
                @like_inv VARCHAR(20) = 'INV-' + RIGHT(CAST(YEAR(@today) AS VARCHAR(4)), 2)
                                        + RIGHT('0' + CAST(MONTH(@today) AS VARCHAR(2)), 2) + '-%';
        SELECT @lock = COUNT(*) FROM garment.sales_invoices WITH (UPDLOCK, HOLDLOCK) WHERE invoice_no LIKE @like_inv;
        SET @invoice_no = CAST(app.fn_next_doc_no('INV', @today) AS CHAR(12));
        IF @invoice_no IS NULL THROW 50063, 'ERR-INV-01: nomor invoice bulan ini habis (lebih dari 999).', 1;

        DECLARE @new TABLE (id UNIQUEIDENTIFIER);
        INSERT INTO garment.sales_invoices (invoice_no, order_id, shipment_id, cancellation_id, invoice_type,
                                            currency, exchange_rate, subtotal, discount, vat_amount, due_date)
        OUTPUT inserted.id INTO @new
        VALUES (@invoice_no, @order_id, @shipment_id, @cancellation_id, @invoice_type,
                @currency, @rate, @subtotal, @discount, @vat_amount, @due_date);
        SELECT @invoice_id = id FROM @new;

        -- PPN Keluaran (B5): DPP dalam rupiah = (subtotal - discount) x kurs invoice
        IF @vat_amount > 0 AND @vat_type_id IS NOT NULL
            INSERT INTO garment.taxes (tax_type_id, factory_id, tax_year, tax_month, tax_base_amount,
                                       reference_type, reference_no)
            VALUES (@vat_type_id, @factory_id, YEAR(@today), MONTH(@today),
                    CAST(ROUND((@subtotal - @discount) * @rate, 2) AS DECIMAL(16,2)),
                    'INVOICE', RTRIM(@invoice_no));

        IF @own_tran = 1 COMMIT TRANSACTION;
        SET @result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        IF @own_tran = 1 AND XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO

/* ---------------------------------------------------------------------
   6. trg_supplier_bills_ppn_masukan — PPN Masukan (B5)
      Setiap tagihan supplier baru dicatat satu baris PPN Masukan di taxes.
      Asumsi: total tagihan supplier SUDAH termasuk PPN, sehingga
        DPP = total x kurs x 100 / (100 + tarif PPN)
      Kurs dari exchange_rates pada tanggal tagihan (IDR = 1). Tagihan mata
      uang asing yang kursnya belum ada tidak dicatat (tidak bisa dihitung).
   --------------------------------------------------------------------- */
CREATE OR ALTER TRIGGER garment.trg_supplier_bills_ppn_masukan
ON garment.supplier_bills
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    INSERT INTO garment.taxes (tax_type_id, factory_id, tax_year, tax_month, tax_base_amount,
                               reference_type, reference_no)
    SELECT t.id, po.factory_id, YEAR(i.bill_date), MONTH(i.bill_date),
           CAST(ROUND(i.total * garment.fn_exchange_rate(i.currency, i.bill_date) * 100.0 / (100 + t.rate_pct), 2)
                AS DECIMAL(16,2)),
           'TAGIHAN_SUPPLIER', i.supplier_invoice_no
    FROM inserted i
    JOIN garment.purchase_orders po ON po.id = i.po_id
    CROSS APPLY (SELECT TOP (1) tt.id, tt.rate_pct
                 FROM garment.tax_types tt
                 WHERE tt.tax_name = N'PPN' AND tt.valid_from <= i.bill_date
                 ORDER BY tt.valid_from DESC) t
    WHERE garment.fn_exchange_rate(i.currency, i.bill_date) IS NOT NULL;
END;
GO

/* ---------------------------------------------------------------------
   7. Data contoh kurs — ASUMSI untuk demo, bukan data PT Solaris.
      Ganti dengan kurs resmi (misalnya Kurs Transaksi BI) lewat tab Kurs.
   --------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM garment.exchange_rates)
INSERT INTO garment.exchange_rates (currency, rate_date, rate, source) VALUES
    ('USD', '2026-12-01', 16000.0000, N'Asumsi demo (bukan kurs resmi)'),
    ('EUR', '2026-12-01', 17500.0000, N'Asumsi demo (bukan kurs resmi)');
GO
