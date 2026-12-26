-- =============================================================================
-- 11-revisi-a.sql | Revisi SMBD Modul A (A1–A7 & A9)
-- =============================================================================
-- Pemilik  : Tanerski Gabriela Gienaldi (SDM, Penggajian, Jurnal)
-- Sifat    : Idempoten — aman dijalankan berulang di database yang sudah ada
--            tanpa mereset tabel maupun mengubah file db/01..10.
-- Urutan   : Jalankan SETELAH db/01..10 (dan sebaiknya setelah seed 90/91).
--
-- Cakupan revisi:
--   A1: Jam lembur di garment.attendances otomatis lewat function
--       garment.fn_overtime_hours + trigger AFTER INSERT, UPDATE
--       garment.trg_attendances_overtime.
--   A2: Upah lembur berjenjang per hari kerja (jam 1 = 1,5x, berikutnya = 2x,
--       upah sejam = (gaji pokok + tunjangan jabatan) / 173) dari
--       garment.payroll_settings.
--   A3: Tunjangan jabatan diambil dari kolom baru garment.positions.position_allowance.
--   A4: Tunjangan makan & transport = tarif payroll_settings x hari HADIR.
--   A5: Potongan BPJS porsi pekerja dirinci (JHT 2%, JP 1% berbatas upah,
--       BPJS Kesehatan 1% berbatas upah) dari garment.payroll_settings.
--   A6: Potongan PPh21 dari kolom baru garment.employees.ptkp_status + tabel
--       baru garment.pph21_rates, dan otomatis mencatat 1 baris PPh21 di
--       garment.taxes (reference_type = 'PAYROLL', reference_no = 'PAY-YYYY-MM').
--   A7: Potongan lain (alpa) = (gaji pokok / hari kerja sebulan) x hari ALPA.
--   A9: Saat @mark_paid = 1, sp_process_payroll otomatis memposting jurnal
--       pembayaran gaji lewat garment.sp_post_journal (debit 5-2100, kredit
--       account_code rekening Kas/Bank, ref PAY-YYYY-MM).
--
-- CATATAN ASUMSI:
--   Angka tunjangan jabatan, tarif makan/transport, batas upah JP & BPJS Kes,
--   persentase BPJS Kes porsi pekerja, hari kerja sebulan, dan tabel tarif
--   efektif sederhana PPh21 di bawah ini adalah DATA CONTOH (ditandai
--   is_assumption = 1) karena data resmi PT Solaris belum tersedia.
-- =============================================================================
USE solaris_db;
GO

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =============================================================================
-- 1. PERUBAHAN KOLOM TABEL LAMA (A3, A5, A6)
-- =============================================================================

-- A3: Tunjangan jabatan per bulan pada garment.positions
IF COL_LENGTH('garment.positions', 'position_allowance') IS NULL
BEGIN
    ALTER TABLE garment.positions
        ADD position_allowance DECIMAL(16,2) NOT NULL
            CONSTRAINT df_positions_allowance DEFAULT 0
            CONSTRAINT ck_positions_allowance CHECK (position_allowance >= 0);

    -- Seed contoh (ASUMSI — sesuaikan dengan kebijakan PT Solaris)
    EXEC sys.sp_executesql N'
        UPDATE p
        SET    p.position_allowance = v.allowance
        FROM   garment.positions p
        JOIN  (VALUES
            (N''Direktur'',              3000000.00),
            (N''Supervisor'',             750000.00),
            (N''Staf Sistem Informasi'',  500000.00),
            (N''Staf IT'',                500000.00),
            (N''Staf Marketing'',         400000.00),
            (N''Staf PPIC'',              400000.00),
            (N''Staf QC'',                400000.00)
        ) AS v(position_name, allowance)
               ON v.position_name = p.position_name;
    ';
END
GO

-- A6: Status PTKP pada garment.employees
IF COL_LENGTH('garment.employees', 'ptkp_status') IS NULL
BEGIN
    ALTER TABLE garment.employees
        ADD ptkp_status VARCHAR(5) NOT NULL
            CONSTRAINT df_employees_ptkp DEFAULT 'TK/0'
            CONSTRAINT ck_employees_ptkp CHECK (
                ptkp_status IN ('TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3')
            );

    -- Contoh variasi PTKP untuk demo PPh21 (ASUMSI)
    EXEC sys.sp_executesql N'
        UPDATE garment.employees SET ptkp_status = ''K/1'' WHERE full_name = N''Direktur'';
        UPDATE garment.employees SET ptkp_status = ''K/0'' WHERE full_name = N''Supervisor Lini 1'';
    ';
END
GO

-- A5: Kolom rincian potongan BPJS porsi pekerja pada garment.payrolls
--     (bpjs_deduction tetap = JHT + JP + BPJS Kesehatan agar kompatibel ke belakang)
IF COL_LENGTH('garment.payrolls', 'bpjs_jht_deduction') IS NULL
BEGIN
    ALTER TABLE garment.payrolls
        ADD bpjs_jht_deduction DECIMAL(16,2) NOT NULL
            CONSTRAINT df_payrolls_bpjs_jht DEFAULT 0
            CONSTRAINT ck_payrolls_bpjs_jht CHECK (bpjs_jht_deduction >= 0);
END
GO

IF COL_LENGTH('garment.payrolls', 'bpjs_jp_deduction') IS NULL
BEGIN
    ALTER TABLE garment.payrolls
        ADD bpjs_jp_deduction DECIMAL(16,2) NOT NULL
            CONSTRAINT df_payrolls_bpjs_jp DEFAULT 0
            CONSTRAINT ck_payrolls_bpjs_jp CHECK (bpjs_jp_deduction >= 0);
END
GO

IF COL_LENGTH('garment.payrolls', 'bpjs_health_deduction') IS NULL
BEGIN
    ALTER TABLE garment.payrolls
        ADD bpjs_health_deduction DECIMAL(16,2) NOT NULL
            CONSTRAINT df_payrolls_bpjs_health DEFAULT 0
            CONSTRAINT ck_payrolls_bpjs_health CHECK (bpjs_health_deduction >= 0);
END
GO

-- =============================================================================
-- 2. TABEL BARU: garment.payroll_settings (A2, A4, A5, A7)
-- =============================================================================
IF OBJECT_ID('garment.payroll_settings', 'U') IS NULL
BEGIN
    CREATE TABLE garment.payroll_settings (
        id                          UNIQUEIDENTIFIER NOT NULL CONSTRAINT df_payroll_settings_id DEFAULT NEWSEQUENTIALID(),
        valid_from                  DATE             NOT NULL,
        hourly_divisor              DECIMAL(6,2)     NOT NULL,
        ot_first_hour_mult          DECIMAL(4,2)     NOT NULL,
        ot_next_hour_mult           DECIMAL(4,2)     NOT NULL,
        ot_max_hours_per_day        DECIMAL(4,1)     NOT NULL,
        meal_allowance_per_day      DECIMAL(16,2)    NOT NULL,
        transport_allowance_per_day DECIMAL(16,2)    NOT NULL,
        bpjs_jht_pct                DECIMAL(5,2)     NOT NULL,
        bpjs_jp_pct                 DECIMAL(5,2)     NOT NULL,
        bpjs_jp_wage_cap            DECIMAL(16,2)    NOT NULL,
        bpjs_health_pct             DECIMAL(5,2)     NOT NULL,
        bpjs_health_wage_cap        DECIMAL(16,2)    NOT NULL,
        working_days_per_month      TINYINT          NOT NULL,
        is_assumption               BIT              NOT NULL CONSTRAINT df_payroll_settings_assumption DEFAULT 1,
        notes                       NVARCHAR(250)    NULL,
        CONSTRAINT pk_payroll_settings PRIMARY KEY (id),
        CONSTRAINT uq_payroll_settings_valid_from UNIQUE (valid_from),
        CONSTRAINT ck_payroll_settings_divisor CHECK (hourly_divisor > 0),
        CONSTRAINT ck_payroll_settings_ot CHECK (ot_first_hour_mult >= 0 AND ot_next_hour_mult >= 0 AND ot_max_hours_per_day >= 0),
        CONSTRAINT ck_payroll_settings_allow CHECK (meal_allowance_per_day >= 0 AND transport_allowance_per_day >= 0),
        CONSTRAINT ck_payroll_settings_bpjs_pct CHECK (
            bpjs_jht_pct BETWEEN 0 AND 100
            AND bpjs_jp_pct BETWEEN 0 AND 100
            AND bpjs_health_pct BETWEEN 0 AND 100
        ),
        CONSTRAINT ck_payroll_settings_bpjs_cap CHECK (bpjs_jp_wage_cap >= 0 AND bpjs_health_wage_cap >= 0),
        CONSTRAINT ck_payroll_settings_workdays CHECK (working_days_per_month BETWEEN 1 AND 31)
    );
END
GO

-- Seed pengaturan penggajian (PP 35/2021 & BPJS Ketenagakerjaan + nilai ASUMSI)
IF NOT EXISTS (SELECT 1 FROM garment.payroll_settings WHERE valid_from = '2025-01-01')
BEGIN
    INSERT INTO garment.payroll_settings (
        valid_from,
        hourly_divisor,
        ot_first_hour_mult,
        ot_next_hour_mult,
        ot_max_hours_per_day,
        meal_allowance_per_day,
        transport_allowance_per_day,
        bpjs_jht_pct,
        bpjs_jp_pct,
        bpjs_jp_wage_cap,
        bpjs_health_pct,
        bpjs_health_wage_cap,
        working_days_per_month,
        is_assumption,
        notes
    )
    VALUES (
        '2025-01-01',
        173.00,      -- PP No. 35 Tahun 2021
        1.50,        -- PP No. 35 Tahun 2021 (jam pertama)
        2.00,        -- PP No. 35 Tahun 2021 (jam berikutnya)
        4.0,         -- PP No. 35 Tahun 2021 (batas lembur harian)
        25000.00,    -- ASUMSI: tarif makan per hari hadir
        20000.00,    -- ASUMSI: tarif transport per hari hadir
        2.00,        -- BPJS Ketenagakerjaan JHT porsi pekerja
        1.00,        -- BPJS Ketenagakerjaan JP porsi pekerja
        10042300.00, -- ASUMSI: batas upah JP (data contoh, perbarui sesuai regulasi berjalan)
        1.00,        -- ASUMSI: BPJS Kesehatan porsi pekerja
        12000000.00, -- ASUMSI: batas upah BPJS Kesehatan
        22,          -- ASUMSI: jumlah hari kerja per bulan
        1,
        N'PP 35/2021 (1/173, 1,5x/2x, maks 4 jam) & BPJS TK (JHT 2%, JP 1%). Makan, transport, batas upah BPJS, BPJS Kes, dan hari kerja masih ASUMSI contoh.'
    );
END
GO

-- =============================================================================
-- 3. TABEL BARU: garment.pph21_rates (A6)
-- =============================================================================
IF OBJECT_ID('garment.pph21_rates', 'U') IS NULL
BEGIN
    CREATE TABLE garment.pph21_rates (
        id            UNIQUEIDENTIFIER NOT NULL CONSTRAINT df_pph21_rates_id DEFAULT NEWSEQUENTIALID(),
        ptkp_group    VARCHAR(10)      NOT NULL,
        min_gross     DECIMAL(16,2)    NOT NULL,
        max_gross     DECIMAL(16,2)    NULL,
        rate_pct      DECIMAL(5,2)     NOT NULL,
        valid_from    DATE             NOT NULL,
        is_assumption BIT              NOT NULL CONSTRAINT df_pph21_rates_assumption DEFAULT 1,
        notes         NVARCHAR(200)    NULL,
        CONSTRAINT pk_pph21_rates PRIMARY KEY (id),
        CONSTRAINT uq_pph21_rates_band UNIQUE (ptkp_group, min_gross, valid_from),
        CONSTRAINT ck_pph21_rates_group CHECK (ptkp_group IN ('TER_A', 'TER_B', 'TER_C')),
        CONSTRAINT ck_pph21_rates_gross CHECK (min_gross >= 0 AND (max_gross IS NULL OR max_gross >= min_gross)),
        CONSTRAINT ck_pph21_rates_pct CHECK (rate_pct BETWEEN 0 AND 100)
    );
END
GO

-- Seed tarif PPh21 efektif sederhana per kategori PTKP (ASUMSI contoh untuk demo)
--   TER_A: TK/0, TK/1, K/0
--   TER_B: TK/2, TK/3, K/1, K/2
--   TER_C: K/3
INSERT INTO garment.pph21_rates (ptkp_group, min_gross, max_gross, rate_pct, valid_from, is_assumption, notes)
SELECT v.ptkp_group, v.min_gross, v.max_gross, v.rate_pct, '2025-01-01', 1, v.notes
FROM (VALUES
    ('TER_A',       0.00,  5400000.00,  0.00, N'ASUMSI: tarif efektif sederhana TER A'),
    ('TER_A', 5400000.01,  6500000.00,  1.00, N'ASUMSI: tarif efektif sederhana TER A'),
    ('TER_A', 6500000.01,  9500000.00,  2.00, N'ASUMSI: tarif efektif sederhana TER A'),
    ('TER_A', 9500000.01, 15000000.00,  5.00, N'ASUMSI: tarif efektif sederhana TER A'),
    ('TER_A',15000000.01, 25000000.00,  9.00, N'ASUMSI: tarif efektif sederhana TER A'),
    ('TER_A',25000000.01,        NULL, 12.00, N'ASUMSI: tarif efektif sederhana TER A'),

    ('TER_B',       0.00,  6200000.00,  0.00, N'ASUMSI: tarif efektif sederhana TER B'),
    ('TER_B', 6200000.01,  7500000.00,  1.00, N'ASUMSI: tarif efektif sederhana TER B'),
    ('TER_B', 7500000.01, 11000000.00,  2.00, N'ASUMSI: tarif efektif sederhana TER B'),
    ('TER_B',11000000.01, 16000000.00,  5.00, N'ASUMSI: tarif efektif sederhana TER B'),
    ('TER_B',16000000.01, 28000000.00,  9.00, N'ASUMSI: tarif efektif sederhana TER B'),
    ('TER_B',28000000.01,        NULL, 12.00, N'ASUMSI: tarif efektif sederhana TER B'),

    ('TER_C',       0.00,  6600000.00,  0.00, N'ASUMSI: tarif efektif sederhana TER C'),
    ('TER_C', 6600000.01,  8000000.00,  1.00, N'ASUMSI: tarif efektif sederhana TER C'),
    ('TER_C', 8000000.01, 12000000.00,  2.00, N'ASUMSI: tarif efektif sederhana TER C'),
    ('TER_C',12000000.01, 18000000.00,  5.00, N'ASUMSI: tarif efektif sederhana TER C'),
    ('TER_C',18000000.01, 30000000.00,  9.00, N'ASUMSI: tarif efektif sederhana TER C'),
    ('TER_C',30000000.01,        NULL, 12.00, N'ASUMSI: tarif efektif sederhana TER C')
) AS v(ptkp_group, min_gross, max_gross, rate_pct, notes)
WHERE NOT EXISTS (
    SELECT 1 FROM garment.pph21_rates r
    WHERE r.ptkp_group = v.ptkp_group
      AND r.min_gross  = v.min_gross
      AND r.valid_from = '2025-01-01'
);
GO

-- =============================================================================
-- 4. FUNCTION BARU: garment.fn_overtime_hours (A1)
-- =============================================================================
-- Menghitung jam lembur dari selisih clock_out - shifts.end_time (via employees.shift_id):
--   - hanya untuk status 'HADIR' dan clock_out tidak NULL
--   - dibulatkan ke bawah per 0,5 jam (30 menit)
--   - paling banyak sesuai payroll_settings.ot_max_hours_per_day (default 4,0 jam)
CREATE OR ALTER FUNCTION garment.fn_overtime_hours
(
    @employee_id       UNIQUEIDENTIFIER,
    @clock_out         TIME(0),
    @attendance_status VARCHAR(10),
    @work_date         DATE
)
RETURNS DECIMAL(4,1)
AS
BEGIN
    IF @attendance_status <> 'HADIR' OR @clock_out IS NULL
        RETURN 0.0;

    DECLARE @shift_end TIME(0);
    SELECT @shift_end = sh.end_time
    FROM   garment.employees e
    JOIN   garment.shifts sh ON sh.id = e.shift_id
    WHERE  e.id = @employee_id;

    IF @shift_end IS NULL
        RETURN 0.0;

    DECLARE @max_ot DECIMAL(4,1);
    SELECT TOP (1) @max_ot = ps.ot_max_hours_per_day
    FROM   garment.payroll_settings ps
    WHERE  ps.valid_from <= ISNULL(@work_date, CAST(SYSDATETIME() AS DATE))
    ORDER BY ps.valid_from DESC;

    IF @max_ot IS NULL
        SET @max_ot = 4.0;

    DECLARE @diff_minutes INT = DATEDIFF(MINUTE, @shift_end, @clock_out);
    IF @diff_minutes <= 0
        RETURN 0.0;

    DECLARE @ot_hours DECIMAL(6,1) = FLOOR(@diff_minutes / 30.0) * 0.5;
    IF @ot_hours > @max_ot
        SET @ot_hours = @max_ot;

    RETURN CAST(@ot_hours AS DECIMAL(4,1));
END
GO

-- =============================================================================
-- 5. TRIGGER BARU: garment.trg_attendances_overtime (A1)
-- =============================================================================
-- Wajib pakai trigger sesuai arahan dosen. Memanggil garment.fn_overtime_hours
-- setiap INSERT atau UPDATE pada garment.attendances.
CREATE OR ALTER TRIGGER garment.trg_attendances_overtime
ON garment.attendances
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF TRIGGER_NESTLEVEL(@@PROCID) > 1
        RETURN;

    UPDATE a
    SET    a.overtime_hours = garment.fn_overtime_hours(
               i.employee_id, i.clock_out, i.attendance_status, i.work_date
           )
    FROM   garment.attendances a
    JOIN   inserted i
           ON i.employee_id = a.employee_id
          AND i.work_date   = a.work_date
    WHERE  a.overtime_hours <> garment.fn_overtime_hours(
               i.employee_id, i.clock_out, i.attendance_status, i.work_date
           );
END
GO

-- Sinkronisasi ulang jam lembur pada data absensi yang sudah ada
UPDATE a
SET    a.overtime_hours = garment.fn_overtime_hours(
           a.employee_id, a.clock_out, a.attendance_status, a.work_date
       )
FROM   garment.attendances a
WHERE  a.overtime_hours <> garment.fn_overtime_hours(
           a.employee_id, a.clock_out, a.attendance_status, a.work_date
       );
GO

-- =============================================================================
-- 6. REVISI STORED PROCEDURE: garment.sp_process_payroll (A2–A7)
-- =============================================================================
-- Rumus yang seluruhnya berasal dari master data & transaksi absensi:
--   base_salary         = gaji pokok kontrak AKTIF terbaru
--   position_allowance  = positions.position_allowance (A3)
--   meal_allowance      = payroll_settings.meal_allowance_per_day x hari HADIR (A4)
--   transport_allowance = payroll_settings.transport_allowance_per_day x hari HADIR (A4)
--   overtime_pay        = SUM per hari kerja [(jam1 x 1,5 + jam_berikut x 2)
--                         x (base_salary + position_allowance) / 173] (A2)
--   bpjs_jht_deduction  = base_salary x bpjs_jht_pct% (A5)
--   bpjs_jp_deduction   = MIN(base_salary, bpjs_jp_wage_cap) x bpjs_jp_pct% (A5)
--   bpjs_health_deduction = MIN(base_salary, bpjs_health_wage_cap) x bpjs_health_pct% (A5)
--   bpjs_deduction      = JHT + JP + BPJS Kesehatan (A5)
--   pph21_deduction     = gross x rate_pct dari pph21_rates sesuai ptkp_status (A6)
--                         + 1 baris PPh21 di garment.taxes (reference_type='PAYROLL')
--   other_deduction     = (base_salary / working_days_per_month) x hari ALPA (A7)
--   @mark_paid = 1      = ubah DRAF->DIBAYAR dan otomatis posting jurnal via
--                         garment.sp_post_journal (debit 5-2100 Beban Gaji,
--                         kredit rekening Kas/Bank terkait, ref PAY-YYYY-MM) (A9)
CREATE OR ALTER PROCEDURE garment.sp_process_payroll
    @period_year      SMALLINT,
    @period_month     TINYINT,
    @factory_id       UNIQUEIDENTIFIER,
    @bank_account_id  UNIQUEIDENTIFIER,
    @mark_paid        BIT              = 0,
    @paid_date        DATE             = NULL,
    @rows_created     INT              = NULL OUTPUT,
    @created_by       UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @own_tran BIT = CASE WHEN @@TRANCOUNT = 0 THEN 1 ELSE 0 END;

    IF @period_month NOT BETWEEN 1 AND 12
        THROW 51030, 'ERR-PAY-01: bulan periode harus 1 sampai 12.', 1;

    IF NOT EXISTS (
        SELECT 1 FROM garment.company_bank_accounts
        WHERE id = @bank_account_id AND factory_id = @factory_id
    )
        THROW 51031, 'ERR-PAY-02: rekening tidak ditemukan atau bukan milik pabrik ini.', 1;

    DECLARE @period_end DATE = EOMONTH(DATEFROMPARTS(@period_year, @period_month, 1));

    DECLARE @hourly_divisor    DECIMAL(6,2),
            @ot_first_mult     DECIMAL(4,2),
            @ot_next_mult      DECIMAL(4,2),
            @meal_per_day      DECIMAL(16,2),
            @transport_per_day DECIMAL(16,2),
            @bpjs_jht_pct      DECIMAL(5,2),
            @bpjs_jp_pct       DECIMAL(5,2),
            @bpjs_jp_cap       DECIMAL(16,2),
            @bpjs_health_pct   DECIMAL(5,2),
            @bpjs_health_cap   DECIMAL(16,2),
            @working_days      TINYINT;

    SELECT TOP (1)
           @hourly_divisor    = ps.hourly_divisor,
           @ot_first_mult     = ps.ot_first_hour_mult,
           @ot_next_mult      = ps.ot_next_hour_mult,
           @meal_per_day      = ps.meal_allowance_per_day,
           @transport_per_day = ps.transport_allowance_per_day,
           @bpjs_jht_pct      = ps.bpjs_jht_pct,
           @bpjs_jp_pct       = ps.bpjs_jp_pct,
           @bpjs_jp_cap       = ps.bpjs_jp_wage_cap,
           @bpjs_health_pct   = ps.bpjs_health_pct,
           @bpjs_health_cap   = ps.bpjs_health_wage_cap,
           @working_days      = ps.working_days_per_month
    FROM   garment.payroll_settings ps
    WHERE  ps.valid_from <= @period_end
    ORDER BY ps.valid_from DESC;

    IF @hourly_divisor IS NULL
        THROW 51032, 'ERR-PAY-03: pengaturan penggajian (payroll_settings) belum tersedia untuk periode ini.', 1;

    IF @own_tran = 1 BEGIN TRANSACTION;

    ;WITH calc_base AS (
        SELECT
            e.id                                                                 AS employee_id,
            c.base_salary                                                        AS base_salary,
            ISNULL(pos.position_allowance, 0)                                    AS position_allowance,
            ROUND(ISNULL(att.hadir_days, 0) * @meal_per_day, 2)                  AS meal_allowance,
            ROUND(ISNULL(att.hadir_days, 0) * @transport_per_day, 2)             AS transport_allowance,
            ROUND(
                ISNULL(ot.weighted_hours, 0)
                * ((c.base_salary + ISNULL(pos.position_allowance, 0)) / @hourly_divisor),
                2
            )                                                                    AS overtime_pay,
            ROUND(c.base_salary * (@bpjs_jht_pct / 100.0), 2)                    AS bpjs_jht,
            ROUND(
                (CASE WHEN @bpjs_jp_cap > 0 AND c.base_salary > @bpjs_jp_cap
                      THEN @bpjs_jp_cap ELSE c.base_salary END)
                * (@bpjs_jp_pct / 100.0),
                2
            )                                                                    AS bpjs_jp,
            ROUND(
                (CASE WHEN @bpjs_health_cap > 0 AND c.base_salary > @bpjs_health_cap
                      THEN @bpjs_health_cap ELSE c.base_salary END)
                * (@bpjs_health_pct / 100.0),
                2
            )                                                                    AS bpjs_health,
            ROUND(
                (c.base_salary / CAST(@working_days AS DECIMAL(10,2)))
                * ISNULL(att.alpa_days, 0),
                2
            )                                                                    AS other_deduction,
            CASE
                WHEN e.ptkp_status IN ('TK/0', 'TK/1', 'K/0')         THEN 'TER_A'
                WHEN e.ptkp_status IN ('TK/2', 'TK/3', 'K/1', 'K/2')  THEN 'TER_B'
                ELSE 'TER_C'
            END                                                                  AS ptkp_group
        FROM garment.employees e
        JOIN garment.positions pos ON pos.id = e.position_id
        CROSS APPLY (
            SELECT TOP (1) ec.base_salary
            FROM   garment.employment_contracts ec
            WHERE  ec.employee_id = e.id AND ec.status = 'AKTIF'
            ORDER BY ec.contract_seq DESC
        ) c
        OUTER APPLY (
            SELECT
                SUM(CASE WHEN a.attendance_status = 'HADIR' THEN 1 ELSE 0 END) AS hadir_days,
                SUM(CASE WHEN a.attendance_status = 'ALPA'  THEN 1 ELSE 0 END) AS alpa_days
            FROM   garment.attendances a
            WHERE  a.employee_id = e.id
              AND  YEAR(a.work_date)  = @period_year
              AND  MONTH(a.work_date) = @period_month
        ) att
        OUTER APPLY (
            SELECT SUM(
                (CASE WHEN a.overtime_hours <= 1.0 THEN a.overtime_hours ELSE 1.0 END) * @ot_first_mult
                + (CASE WHEN a.overtime_hours > 1.0 THEN a.overtime_hours - 1.0 ELSE 0.0 END) * @ot_next_mult
            ) AS weighted_hours
            FROM   garment.attendances a
            WHERE  a.employee_id = e.id
              AND  a.attendance_status = 'HADIR'
              AND  a.overtime_hours > 0
              AND  YEAR(a.work_date)  = @period_year
              AND  MONTH(a.work_date) = @period_month
        ) ot
        WHERE e.factory_id = @factory_id
          AND e.is_active  = 1
          AND NOT EXISTS (
              SELECT 1 FROM garment.payrolls p
              WHERE  p.employee_id  = e.id
                AND  p.period_year  = @period_year
                AND  p.period_month = @period_month
          )
    ),
    calc_gross AS (
        SELECT
            b.*,
            (b.base_salary + b.position_allowance + b.meal_allowance + b.transport_allowance + b.overtime_pay) AS gross_income
        FROM calc_base b
    )
    INSERT INTO garment.payrolls (
        employee_id,
        period_year,
        period_month,
        bank_account_id,
        base_salary,
        position_allowance,
        meal_allowance,
        transport_allowance,
        overtime_pay,
        bpjs_jht_deduction,
        bpjs_jp_deduction,
        bpjs_health_deduction,
        bpjs_deduction,
        pph21_deduction,
        other_deduction,
        status
    )
    SELECT
        g.employee_id,
        @period_year,
        @period_month,
        @bank_account_id,
        g.base_salary,
        g.position_allowance,
        g.meal_allowance,
        g.transport_allowance,
        g.overtime_pay,
        g.bpjs_jht,
        g.bpjs_jp,
        g.bpjs_health,
        (g.bpjs_jht + g.bpjs_jp + g.bpjs_health),
        ROUND(g.gross_income * (ISNULL(tax.rate_pct, 0) / 100.0), 2),
        g.other_deduction,
        'DRAF'
    FROM calc_gross g
    OUTER APPLY (
        SELECT TOP (1) r.rate_pct
        FROM   garment.pph21_rates r
        WHERE  r.ptkp_group = g.ptkp_group
          AND  r.valid_from <= @period_end
          AND  r.min_gross  <= g.gross_income
          AND  (r.max_gross IS NULL OR g.gross_income <= r.max_gross)
        ORDER BY r.valid_from DESC, r.min_gross DESC
    ) tax;

    SET @rows_created = @@ROWCOUNT;

    -- A6: Catat/perbarui 1 baris PPh21 di garment.taxes untuk periode & pabrik ini
    DECLARE @pph21_tax_type_id UNIQUEIDENTIFIER;
    SELECT TOP (1) @pph21_tax_type_id = tt.id
    FROM   garment.tax_types tt
    WHERE  tt.tax_name   = N'PPh 21'
      AND  tt.valid_from <= @period_end
    ORDER BY tt.valid_from DESC;

    IF @pph21_tax_type_id IS NOT NULL
    BEGIN
        DECLARE @tax_ref_no VARCHAR(30) = CONCAT(
            'PAY-',
            CAST(@period_year AS VARCHAR(4)),
            '-',
            RIGHT('0' + CAST(@period_month AS VARCHAR(2)), 2)
        );

        DECLARE @total_gross_dpp DECIMAL(16,2) = ISNULL((
            SELECT SUM(p.base_salary + p.position_allowance + p.meal_allowance + p.transport_allowance + p.overtime_pay)
            FROM   garment.payrolls p
            JOIN   garment.employees e ON e.id = p.employee_id
            WHERE  e.factory_id   = @factory_id
              AND  p.period_year  = @period_year
              AND  p.period_month = @period_month
        ), 0);

        IF @total_gross_dpp > 0
        BEGIN
            IF EXISTS (
                SELECT 1 FROM garment.taxes
                WHERE  factory_id     = @factory_id
                  AND  reference_type = 'PAYROLL'
                  AND  reference_no   = @tax_ref_no
                  AND  tax_type_id    = @pph21_tax_type_id
            )
            BEGIN
                UPDATE garment.taxes
                SET    tax_base_amount = @total_gross_dpp
                WHERE  factory_id     = @factory_id
                  AND  reference_type = 'PAYROLL'
                  AND  reference_no   = @tax_ref_no
                  AND  tax_type_id    = @pph21_tax_type_id
                  AND  status         = 'TERUTANG';
            END
            ELSE
            BEGIN
                INSERT INTO garment.taxes (
                    tax_type_id, factory_id, tax_year, tax_month,
                    tax_base_amount, tax_invoice_no, reference_type, reference_no,
                    ntpn, status, deposit_date
                )
                VALUES (
                    @pph21_tax_type_id, @factory_id, @period_year, @period_month,
                    @total_gross_dpp, NULL, 'PAYROLL', @tax_ref_no,
                    NULL, 'TERUTANG', NULL
                );
            END
        END
    END

    IF @mark_paid = 1
    BEGIN
        DECLARE @eff_paid_date DATE = ISNULL(@paid_date, CAST(SYSDATETIME() AS DATE));
        DECLARE @newly_paid TABLE (net_pay DECIMAL(16,2) NOT NULL);

        UPDATE p
        SET    status    = 'DIBAYAR',
               paid_date = @eff_paid_date
        OUTPUT (
            inserted.base_salary
            + inserted.position_allowance
            + inserted.meal_allowance
            + inserted.transport_allowance
            + inserted.overtime_pay
            - inserted.bpjs_deduction
            - inserted.pph21_deduction
            - inserted.other_deduction
        ) INTO @newly_paid (net_pay)
        FROM   garment.payrolls p
        JOIN   garment.employees e ON e.id = p.employee_id
        WHERE  e.factory_id   = @factory_id
          AND  p.period_year  = @period_year
          AND  p.period_month = @period_month
          AND  p.status       = 'DRAF';

        -- A9: Posting jurnal pembayaran gaji otomatis lewat sp_post_journal
        DECLARE @total_net_pay DECIMAL(16,2) = ISNULL((SELECT SUM(net_pay) FROM @newly_paid), 0);
        IF @total_net_pay > 0
        BEGIN
            DECLARE @bank_gl_code VARCHAR(10);
            SELECT @bank_gl_code = b.account_code
            FROM   garment.company_bank_accounts b
            WHERE  b.id = @bank_account_id;

            DECLARE @journal_actor UNIQUEIDENTIFIER = @created_by;
            IF @journal_actor IS NULL
                SELECT TOP (1) @journal_actor = e.id
                FROM   garment.employees e
                WHERE  e.factory_id = @factory_id AND e.is_active = 1
                ORDER BY e.join_date ASC;

            IF @bank_gl_code IS NOT NULL AND @journal_actor IS NOT NULL
            BEGIN
                DECLARE @pay_ref_no VARCHAR(30) = CONCAT(
                    'PAY-',
                    CAST(@period_year AS VARCHAR(4)),
                    '-',
                    RIGHT('0' + CAST(@period_month AS VARCHAR(2)), 2)
                );
                DECLARE @pay_desc NVARCHAR(200) = CONCAT(
                    N'Pembayaran gaji periode ',
                    @pay_ref_no
                );
                DECLARE @net_str VARCHAR(30) = CONVERT(VARCHAR(30), @total_net_pay);
                DECLARE @pay_lines NVARCHAR(MAX) = CONCAT(
                    N'[{"account_code":"5-2100","debit":', @net_str, N',"credit":0},',
                    N'{"account_code":"', @bank_gl_code, N'","debit":0,"credit":', @net_str, N'}]'
                );
                DECLARE @j_id UNIQUEIDENTIFIER, @j_no CHAR(11);

                EXEC garment.sp_post_journal
                    @factory_id     = @factory_id,
                    @created_by     = @journal_actor,
                    @journal_date   = @eff_paid_date,
                    @description    = @pay_desc,
                    @lines          = @pay_lines,
                    @reference_type = 'PAYROLL',
                    @reference_no   = @pay_ref_no,
                    @journal_id     = @j_id OUTPUT,
                    @journal_no     = @j_no OUTPUT;
            END
        END
    END

    IF @own_tran = 1 COMMIT TRANSACTION;
END
GO

-- =============================================================================
-- 7. HAK AKSES OBJEK BARU (jika role/user sudah ada dari 10-security.sql)
-- =============================================================================
IF DATABASE_PRINCIPAL_ID(N'rl_hrd') IS NOT NULL
BEGIN
    GRANT SELECT ON garment.payroll_settings TO rl_hrd;
    GRANT SELECT ON garment.pph21_rates      TO rl_hrd;
    GRANT EXECUTE ON OBJECT::garment.fn_overtime_hours TO rl_hrd;
END
GO

IF DATABASE_PRINCIPAL_ID(N'app_smbd') IS NOT NULL
BEGIN
    GRANT SELECT, INSERT, UPDATE ON garment.payroll_settings TO app_smbd;
    GRANT SELECT, INSERT, UPDATE ON garment.pph21_rates      TO app_smbd;
    GRANT EXECUTE ON OBJECT::garment.fn_overtime_hours       TO app_smbd;
END
GO

PRINT N'=== 11-revisi-a.sql selesai dijalankan dengan sukses ===';
GO
