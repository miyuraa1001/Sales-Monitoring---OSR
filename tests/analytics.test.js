/**
 * Unit Tests — Business Logic & Analytics Engine (D660)
 * Memverifikasi seluruh aturan bisnis wajib tanpa dependensi eksternal.
 * Jalankan: `node tests/analytics.test.js`
 */
'use strict';

const assert = require('assert');
const analytics = require('../js/admin/analytics.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  [PASS] ' + name);
    passed++;
  } catch (err) {
    console.error('  [FAIL] ' + name + '\n    -> ' + err.message);
    failed++;
  }
}

const SAMPLE_SALES = [
  { nama: 'ZAKIA', team: 'TEAM BM', area: 'A.YANI', grade: 'C3', statusAktif: 'AKTIF', targetSpk: 6, targetDo: 5 },
  { nama: 'JOHAN', team: 'TEAM BM', area: 'A.YANI', grade: 'S3', statusAktif: 'AKTIF', targetSpk: 5, targetDo: 4 },
  { nama: 'ANISA', team: 'TEAM MUNASIR', area: 'NATAR', grade: 'S3', statusAktif: 'AKTIF', targetSpk: 5, targetDo: 4 },
  { nama: 'RICKY', team: 'TEAM MUNASIR', area: 'KALIANDA', grade: 'S3', statusAktif: 'AKTIF', targetSpk: 4, targetDo: 3 }
];

const SAMPLE_ROWS = [
  // Desember 2026 (N)
  { idSpk: '1', namaCustomer: 'Cust DO ACC', sales: 'ZAKIA', sf: 'TEAM BM', area: 'A.YANI', tipe: 'SIGRA', leasing: 'ACC', status: 'DO', proses: 'SELESAI', statusUnit: 'DELIVERED', sumberProspek: 'WALK IN', tgl: '02/12/2026', tglDo: '05/12/2026', bulan: 'DESEMBER', tahun: '2026' },
  { idSpk: '2', namaCustomer: 'Cust DO NonACC', sales: 'JOHAN', sf: 'TEAM BM', area: 'A.YANI', tipe: 'XENIA', leasing: 'ADIRA', status: 'DO', proses: 'SELESAI', statusUnit: 'DELIVERED', sumberProspek: 'FB ADS', tgl: '04/12/2026', tglDo: '09/12/2026', bulan: 'DESEMBER', tahun: '2026' },
  { idSpk: '3', namaCustomer: 'Cust DO Cash', sales: 'ANISA', sf: 'TEAM MUNASIR', area: 'NATAR', tipe: 'GM PU', leasing: 'CASH', status: 'DO', proses: 'SELESAI', statusUnit: 'DELIVERED', sumberProspek: 'DATABASE', tgl: '06/12/2026', tglDo: '10/12/2026', bulan: 'DESEMBER', tahun: '2026' },
  { idSpk: '4', namaCustomer: 'Cust Ready DO (STATUS APPROVE)', sales: 'ZAKIA', sf: 'TEAM BM', area: 'A.YANI', tipe: 'TERIOS', leasing: 'ACC', status: 'APPROVE', proses: '', statusUnit: 'READY', sumberProspek: 'WEB', tgl: '08/12/2026', bulan: 'DESEMBER', tahun: '2026' },
  { idSpk: '5', namaCustomer: 'Cust Pending Survey', sales: 'ANISA', sf: 'TEAM MUNASIR', area: 'NATAR', tipe: 'AYLA', leasing: 'ADIRA', status: 'PENDING', proses: 'SURVEY', statusUnit: 'READY STOCK', sumberProspek: 'WIRASWASTA', tgl: '10/12/2026', bulan: 'DESEMBER', tahun: '2026' },
  { idSpk: '6', namaCustomer: 'Cust Cancel', sales: 'RICKY', sf: 'TEAM MUNASIR', area: 'KALIANDA', tipe: 'ROCKY', leasing: 'ACC', status: 'CANCEL', proses: 'BATAL', statusUnit: 'READY STOCK', sumberProspek: 'RO', tgl: '12/12/2026', bulan: 'DESEMBER', tahun: '2026' },
  { idSpk: '7', namaCustomer: 'Cust Sumber NonStandar', sales: 'RICKY', sf: 'TEAM MUNASIR', area: 'KALIANDA', tipe: 'SIGRA', leasing: 'ACC', status: 'VALID', proses: 'SIAP DO', statusUnit: 'INDEN', sumberProspek: 'PNS', tgl: '14/12/2026', bulan: 'DESEMBER', tahun: '2026' },

  // November 2026 (N-1) — termasuk 1 carry-over PENDING & 1 DO
  { idSpk: '8', namaCustomer: 'Cust CarryOver Nov', sales: 'JOHAN', sf: 'TEAM BM', area: 'A.YANI', tipe: 'TERIOS', leasing: 'ACC', status: 'PENDING', proses: 'PENGAJUAN', statusUnit: 'READY STOCK', sumberProspek: 'DATABASE', tgl: '15/11/2026', bulan: 'NOVEMBER', tahun: '2026' },
  { idSpk: '9', namaCustomer: 'Cust Nov DO', sales: 'ZAKIA', sf: 'TEAM BM', area: 'A.YANI', tipe: 'SIGRA', leasing: 'ACC', status: 'DO', proses: 'SELESAI', statusUnit: 'DELIVERED', sumberProspek: 'WALK IN', tgl: '10/11/2026', tglDo: '15/11/2026', bulan: 'NOVEMBER', tahun: '2026' },

  // Lintas Tahun (Desember 2025) — carry-over VALID yang belum DO
  { idSpk: '10', namaCustomer: 'Cust CrossYear 2025', sales: 'ANISA', sf: 'TEAM MUNASIR', area: 'NATAR', tipe: 'LUXIO', leasing: 'BCA', status: 'VALID', proses: 'APPROVE', statusUnit: 'READY STOCK', sumberProspek: 'REFERENSI', tgl: '20/12/2025', bulan: 'DESEMBER', tahun: '2025' },

  // Tahun tidak terverifikasi (harus ditandai & TIDAK diam-diam masuk Desember 2026)
  { idSpk: '11', namaCustomer: 'Cust No Year', sales: 'ZAKIA', sf: 'TEAM BM', area: 'A.YANI', tipe: 'AYLA', leasing: 'ACC', status: 'DO', proses: 'SELESAI', statusUnit: 'DELIVERED', sumberProspek: 'WALK IN', tgl: '05/12', bulan: 'DESEMBER', tahun: '' }
];

console.log('\n=== Menjalankan Unit Tests Business Logic D660 ===');

test('1. Total SPK Resmi HANYA menghitung VALID + APPROVE + DO (PENDING & CANCEL dikecualikan)', () => {
  const res = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    undefined,
    { referenceDate: '2026-12-30' }
  );
  // Des 2026 terverifikasi: 3 DO + 1 APPROVE + 1 VALID = 5 SPK resmi (1 PENDING, 1 CANCEL tidak masuk; 1 No-Year dikecualikan)
  assert.strictEqual(res.totals.spk, 5);
  assert.strictEqual(res.totals.do, 3);
  assert.strictEqual(res.totals.approve, 1);
  assert.strictEqual(res.totals.valid, 1);
  assert.strictEqual(res.totals.pending, 1);
  assert.strictEqual(res.totals.cancel, 1);
});

test('2. Baris bertahun tidak terverifikasi ditandai terpisah & TIDAK masuk total periode terpilih', () => {
  const res = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    undefined,
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(res.unverifiedYearRows.length, 1);
  assert.strictEqual(res.unverifiedYearRows[0].idSpk, '11');
});

test('3. Outstanding Aktif mencakup PENDING + VALID + APPROVE bulan berjalan & carry-over lintas tahun', () => {
  const res = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    undefined,
    { referenceDate: '2026-12-30' }
  );
  // Des 2026: id 4 (APPROVE), 5 (PENDING), 7 (VALID) = 3; Nov 2026: id 8 (PENDING) = 1; Des 2025: id 10 (VALID) = 1 => Total 5
  assert.strictEqual(res.totals.os, 5);
  assert.strictEqual(res.radar.carryOver, 2);
  assert.strictEqual(res.radar.currentMonth, 3);
  assert.strictEqual(res.radar.approve, 1);
  assert.strictEqual(res.radar.valid, 2);
  assert.strictEqual(res.radar.pending, 2);
});

test('4. MSCP ACC = DO ACC / Total DO Kredit x 100% (CASH dikecualikan) & target dapat dikonfigurasi', () => {
  const res = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    { mscpTargetPct: 65 },
    { referenceDate: '2026-12-30' }
  );
  // Des 2026 DO: 1 ACC + 1 ADIRA (non-ACC kredit) + 1 CASH => MSCP = 1 / 2 = 50%
  assert.strictEqual(res.pricing.acc, 1);
  assert.strictEqual(res.pricing.nonacc, 1);
  assert.strictEqual(res.pricing.cash, 1);
  assert.strictEqual(res.pricing.credit, 2);
  assert.strictEqual(res.pricing.mscp, 50);
  assert.strictEqual(res.pricing.targetPct, 65);
});

test('5. Target 0 / belum ditetapkan => null ("unset"); target terisi sebagian => "partial"', () => {
  const unsetSales = SAMPLE_SALES.map(s => ({ ...s, targetSpk: 0, targetDo: 0 }));
  const resUnset = analytics.calculateDashboard(SAMPLE_ROWS, unsetSales, { month: 'DESEMBER', year: '2026', area: 'ALL' }, undefined, { referenceDate: '2026-12-30' });
  assert.strictEqual(resUnset.totals.targetSpk, null);
  assert.strictEqual(resUnset.totals.targetDo, null);
  assert.strictEqual(resUnset.totals.targetDoStatus, 'unset');
  assert.strictEqual(resUnset.totals.gapDo, null);
  assert.strictEqual(resUnset.totals.hariKerja, null);

  const partialSales = SAMPLE_SALES.map((s, idx) => ({ ...s, targetDo: idx < 2 ? 5 : 0 }));
  const resPartial = analytics.calculateDashboard(SAMPLE_ROWS, partialSales, { month: 'DESEMBER', year: '2026', area: 'ALL' }, undefined, { referenceDate: '2026-12-30', logPeriode: { HARI_KERJA: 25 } });
  assert.strictEqual(resPartial.totals.targetDo, 10);
  assert.strictEqual(resPartial.totals.targetDoStatus, 'partial');
  assert.strictEqual(resPartial.totals.targetDoConfigured, 2);
  assert.strictEqual(resPartial.totals.hariKerja, 25);
  assert.strictEqual(resPartial.totals.elapsedWorkDays, 24);
  assert.strictEqual(resPartial.totals.productivityPerDay, 3 / 24);
});

test('6. SUMBER PROSPEK non-standar (pekerjaan) masuk "PERLU VERIFIKASI" tanpa mengubah data mentah', () => {
  const res = analytics.calculateDashboard(SAMPLE_ROWS, SAMPLE_SALES, { month: 'DESEMBER', year: '2026', area: 'ALL' }, undefined, { referenceDate: '2026-12-30' });
  // Id 7 (VALID, sumberProspek: 'PNS') masuk spkRows & unverifiedSourceRows
  assert.strictEqual(res.unverifiedSourceRows.length, 1);
  assert.strictEqual(res.unverifiedSourceRows[0].sumberProspek, 'PNS'); // data mentah tidak berubah!
  const unvBucket = res.sources.find(s => s.label === 'PERLU VERIFIKASI');
  assert.ok(unvBucket && unvBucket.spk === 1);
});

test('7. Prioritas (STATUS=APPROVE || PROSES=APPROVE) && READY, Aging > 14 hari, dan 4 kategori kendala resmi', () => {
  const res = analytics.calculateDashboard(SAMPLE_ROWS, SAMPLE_SALES, { month: 'DESEMBER', year: '2026', area: 'ALL' }, undefined, { referenceDate: '2026-12-30' });
  // Ready-to-DO: id 4 (STATUS=APPROVE + READY) & id 10 (STATUS=VALID + PROSES=APPROVE + READY STOCK) = 2
  assert.strictEqual(res.radar.readyToDo, 2);
  // Aging > 14 hari pada 30 Des 2026: id 4 (22h), id 5 (20h), id 7 (16h), id 8 (45h), id 10 (375h) = 5
  assert.strictEqual(res.radar.aged, 5);
  assert.strictEqual(res.radar.leasing, 2); // id 5 & id 8
  assert.strictEqual(res.radar.stock, 1);   // id 7
});

test('8. Kurva Kumulatif DO tidak mengasumsikan TGL_DO = TGL SPK', () => {
  const rowsWithoutTglDo = SAMPLE_ROWS.map(r => ({ ...r, tglDo: '' }));
  const resNoDoDate = analytics.calculateDashboard(rowsWithoutTglDo, SAMPLE_SALES, { month: 'DESEMBER', year: '2026', area: 'ALL' }, undefined, { referenceDate: '2026-12-30' });
  assert.strictEqual(resNoDoDate.cumulative.hasValidDoDates, false);
  assert.strictEqual(resNoDoDate.cumulative.do, null);
  assert.ok(resNoDoDate.cumulative.doDateNote.includes('TGL_DO'));

  const resWithDoDate = analytics.calculateDashboard(SAMPLE_ROWS, SAMPLE_SALES, { month: 'DESEMBER', year: '2026', area: 'ALL' }, undefined, { referenceDate: '2026-12-30' });
  assert.strictEqual(resWithDoDate.cumulative.hasValidDoDates, true);
  assert.strictEqual(resWithDoDate.cumulative.do[30], 3);
});

test('9. Perbandingan N-2, N-1, N & Agregasi Tim SPV', () => {
  const res = analytics.calculateDashboard(SAMPLE_ROWS, SAMPLE_SALES, { month: 'DESEMBER', year: '2026', area: 'ALL' }, undefined, { referenceDate: '2026-12-30' });
  assert.strictEqual(res.comparison.periods.length, 3);
  assert.strictEqual(res.comparison.periods[1].label, 'Nov 2026');
  assert.strictEqual(res.comparison.periods[1].do, 1);
  assert.strictEqual(res.comparison.periods[2].do, 3);
  assert.strictEqual(res.teams.length, 2);
  const bm = res.teams.find(t => t.team === 'TEAM BM');
  assert.ok(bm && bm.do === 2 && bm.targetDo === 9);
});

test('10. Smart Insight menghitung transaksi UNIK (ID_SPK) & Market Polreg anti double-counting TOTAL_ALL', () => {
  const res = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    undefined,
    {
      referenceDate: '2026-12-30',
      logs: {
        market: [
          { TIPE_MOBIL: 'SIGRA', TOTAL_MARKET: 200, MARKET_DAIHATSU: 60, RANK: 1 },
          { TIPE_MOBIL: 'XENIA', TOTAL_MARKET: 100, MARKET_DAIHATSU: 30, RANK: 2 },
          { TIPE_MOBIL: 'TOTAL_ALL', TOTAL_MARKET: 1000, MARKET_DAIHATSU: 250, RANK: 2 }
        ]
      }
    }
  );
  // 5 outstanding items (id 4, 5, 7, 8, 10) semuanya unik meski masuk >1 kategori (mis. Ready + Aged)
  assert.strictEqual(res.radar.uniquePriorityCount, 5);
  // Market total HARUS 1000 (dari TOTAL_ALL), BUKAN 1300 (double count)
  assert.strictEqual(res.marketSummary.totalMarket, 1000);
  assert.strictEqual(res.marketSummary.marketDaihatsu, 250);
  assert.strictEqual(res.marketSummary.marketShare, 25);
  assert.strictEqual(res.marketSummary.detailRows.length, 2);
});

test('11. Filter periode Semua Bulan, Semester 1/2, Q1–Q4, dan Semua Tahun berjalan akurat', () => {
  // Q4 2026 = Okt + Nov + Des 2026 -> Des (5 SPK, 3 DO) + Nov (1 DO) = 6 SPK Resmi, 4 DO
  const resQ4 = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'Q4', year: '2026', area: 'ALL' },
    undefined,
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(resQ4.totals.spk, 6);
  assert.strictEqual(resQ4.totals.do, 4);
  assert.strictEqual(resQ4.cumulative.mode, 'monthly');
  assert.strictEqual(resQ4.cumulative.days.length, 3);

  // Semester 1 2026 (Jan-Jun) -> 0 transaksi pada data sampel
  const resSem1 = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'SEM1', year: '2026', area: 'ALL' },
    undefined,
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(resSem1.totals.spk, 0);

  // Semua Bulan + Semua Tahun -> mencakup 2025 (id 10 VALID) + 2026 (6 SPK) = 7 SPK Resmi (id 11 tanpa tahun tetap dikecualikan!)
  const resAll = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'ALL', year: 'ALL', area: 'ALL' },
    undefined,
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(resAll.totals.spk, 7);
  assert.strictEqual(resAll.totals.do, 4);
  assert.strictEqual(resAll.unverifiedYearRows.length, 1);
  assert.strictEqual(resAll.cumulative.mode, 'yearly');
});

test('12. Executive Intelligence: 4 Area D660, Grade, Aging Buckets, Skenario MSCP ACC & Rekomendasi', () => {
  const res = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    { mscpTargetPct: 60 },
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(res.areas.length, 4);
  const ayani = res.areas.find(a => a.area === 'A.YANI');
  assert.ok(ayani && ayani.do === 2);
  assert.ok(res.grades.length >= 2);
  assert.ok(res.statusDistribution.some(s => s.key === 'DO' && s.count === 3));
  const b = res.radar.agingBuckets;
  assert.strictEqual(b.d0_7 + b.d8_14 + b.d15_30 + b.d31_plus + b.unknown, res.radar.total);
  assert.strictEqual(res.pricing.neededAccDo, 1);
  assert.ok(res.pricing.byTeam.length >= 1);
  assert.ok(res.pricing.byArea.length >= 1);
  assert.ok(Array.isArray(res.recommendations) && res.recommendations.length >= 1);
});

test('13. Edge Cases: Carry-over bukan SPK baru, MSCP numerator+denominator, & isolasi filter area', () => {
  const decAll = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    { mscpTargetPct: 60 },
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(decAll.totals.spk, 5);
  assert.strictEqual(decAll.totals.osCarryOver, 2);

  const decNatar = analytics.calculateDashboard(
    SAMPLE_ROWS,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'NATAR' },
    { mscpTargetPct: 60 },
    { referenceDate: '2026-12-30' }
  );
  assert.ok(decNatar.totals.spk < decAll.totals.spk);
  assert.strictEqual(decAll.totals.spk, 5);

  const mscpRows = [
    { idSpk: 'M1', namaCustomer: 'A', sales: 'Andi', status: 'DO', leasing: 'ACC', tgl: '01/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'M2', namaCustomer: 'B', sales: 'Andi', status: 'DO', leasing: 'ACC', tgl: '02/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'M3', namaCustomer: 'C', sales: 'Andi', status: 'DO', leasing: 'ADIRA', tgl: '03/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'M4', namaCustomer: 'D', sales: 'Andi', status: 'DO', leasing: 'BCA', tgl: '04/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'M5', namaCustomer: 'E', sales: 'Andi', status: 'DO', leasing: 'DFS', tgl: '05/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'M6', namaCustomer: 'F', sales: 'Andi', status: 'DO', leasing: 'OTO', tgl: '06/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'M7', namaCustomer: 'G', sales: 'Andi', status: 'DO', leasing: 'CASH', tgl: '07/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'M8', namaCustomer: 'H', sales: 'Andi', status: 'DO', leasing: '', tgl: '08/12/2026', bulan: 'DESEMBER', tahun: '2026' }
  ];
  const mscpRes = analytics.calculateDashboard(
    mscpRows,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    { mscpTargetPct: 60 },
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(mscpRes.pricing.credit, 6);
  assert.strictEqual(mscpRes.pricing.neededAccDo, 4);
  const x = mscpRes.pricing.neededAccDo;
  assert.ok((mscpRes.pricing.acc + x) / (mscpRes.pricing.credit + x) >= 0.6);
  assert.ok((mscpRes.pricing.acc + x - 1) / (mscpRes.pricing.credit + x - 1) < 0.6);

  const emptyRes = analytics.calculateDashboard([], [], { month: 'DESEMBER', year: '2026', area: 'ALL' }, { mscpTargetPct: 60 });
  assert.strictEqual(emptyRes.totals.targetDo, null);
  assert.strictEqual(emptyRes.totals.hariKerja, null);
  assert.strictEqual(emptyRes.marketSummary.totalMarket, null);
  assert.strictEqual(emptyRes.pricing.mscp, null);
});

test('14. Dynamic Payment (CASH/KREDIT), Leasing Final berbeda dari Leasing 1, OTHER & Multi-Branch D660/D664', () => {
  const paymentRows = [
    { idSpk: 'P1', namaCustomer: 'Cash A', sales: 'Andi', sf: 'TEAM BM', area: 'A.YANI', status: 'DO', metodeBayar: 'CASH', leasing: 'CASH', tandaJadi: '5000000', dp: '', dpDisetujui: '', tgl: '02/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'P2', namaCustomer: 'Acc B', sales: 'Andi', sf: 'TEAM BM', area: 'A.YANI', status: 'DO', metodeBayar: 'KREDIT', leasing: 'ACC', leasing1Awal: 'ACC', tgl: '03/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'P3', namaCustomer: 'Switch C', sales: 'Dimas', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'DO', metodeBayar: 'KREDIT', leasing: 'ADIRA', leasing1Awal: 'ACC', leasing2: 'ADIRA', statusLeasing1: 'REJECT', statusLeasing2: 'APPROVE', tgl: '04/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'P4', namaCustomer: 'Other D', sales: 'Dimas', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'DO', metodeBayar: 'KREDIT', leasing: 'BFI FINANCE', leasing2: 'OTO', leasing3: 'MUF', tgl: '05/12/2026', bulan: 'DESEMBER', tahun: '2026' }
  ];

  const res = analytics.calculateDashboard(
    paymentRows,
    SAMPLE_SALES,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    { mscpTargetPct: 60 },
    { referenceDate: '2026-12-30' }
  );

  assert.strictEqual(res.totals.do, 4);
  assert.strictEqual(res.pricing.cash, 1);
  assert.strictEqual(res.pricing.credit, 3);
  assert.strictEqual(res.pricing.acc, 1);
  assert.strictEqual(res.pricing.nonacc, 2);
  assert.ok(Math.abs(res.pricing.mscp - (100 / 3)) < 0.01);

  const d664Sales = [{ nama: 'Bagus', team: 'TEAM LAMTIM 1', grade: 'C3', area: 'METRO', targetSpk: 5, targetDo: 4 }];
  const d664Rows = [
    { idSpk: 'D664-1', namaCustomer: 'Slamet', sales: 'Bagus', sf: 'TEAM LAMTIM 1', area: 'METRO', status: 'DO', metodeBayar: 'KREDIT', leasing: 'ACC', tgl: '10/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'D664-2', namaCustomer: 'Dedi', sales: 'Bagus', sf: 'TEAM LAMTIM 1', area: 'METRO', status: 'DO', metodeBayar: 'CASH', leasing: 'CASH', tgl: '11/12/2026', bulan: 'DESEMBER', tahun: '2026' }
  ];
  const resD664 = analytics.calculateDashboard(
    d664Rows,
    d664Sales,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    { mscpTargetPct: 60 },
    { referenceDate: '2026-12-30' }
  );
  assert.strictEqual(resD664.totals.do, 2);
  assert.strictEqual(resD664.pricing.cash, 1);
  assert.strictEqual(resD664.pricing.credit, 1);
  assert.strictEqual(resD664.pricing.mscp, 100);
});

test('15. SPV Beranda & Update SPK Sync: READY STOCK alias, Carry-over Januari 2027 & Aging > 14 hari', () => {
  // Simulasi kasus audit: Januari 2027 belum ada SPK baru (0 SPK Resmi, 0 DO),
  // tetapi ada carry-over Desember 2026 (READY STOCK + APPROVE -> Siap DO, dan aging > 14 hari)
  const janRows = [
    { idSpk: 'J1', namaCustomer: 'Cust Ready', sales: 'Andi', sf: 'TEAM BM', area: 'A.YANI', status: 'APPROVE', proses: 'APPROVE', statusUnit: 'READY STOCK', leasing: 'ACC', tgl: '10/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'J2', namaCustomer: 'Cust Valid Ready', sales: 'Andi', sf: 'TEAM BM', area: 'A.YANI', status: 'VALID', proses: 'APPROVE', statusUnit: 'READY', leasing: 'ADIRA', tgl: '12/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'J3', namaCustomer: 'Cust Pending', sales: 'Dimas', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'PENDING', proses: 'SURVEY', statusUnit: 'INDEN', leasing: 'ACC', tgl: '28/12/2026', bulan: 'DESEMBER', tahun: '2026' }
  ];
  const resJan = analytics.calculateDashboard(
    janRows,
    SAMPLE_SALES,
    { month: 'JANUARI', year: '2027', area: 'ALL' },
    { mscpTargetPct: 60, agingThresholdDays: 14 },
    { referenceDate: '2027-01-02' }
  );
  assert.strictEqual(resJan.totals.spk, 0);
  assert.strictEqual(resJan.totals.do, 0);
  assert.strictEqual(resJan.totals.os, 3);
  assert.strictEqual(resJan.totals.osCarryOver, 3);
  assert.strictEqual(resJan.radar.readyToDo, 2); // Baik READY STOCK maupun READY terdeteksi!
  assert.strictEqual(resJan.radar.aged, 2); // 10/12 & 12/12 -> > 14 hari per 02/01/2027; 28/12 -> 5 hari
  assert.strictEqual(resJan.pricing.mscp, null); // Belum ada DO kredit -> null ("—")
});

test('16. Regression Audit TEAM MUNASIR Jan 2027 (Sintetis): 15 Belum DO, 4 Siap DO, 13 Aging >14 hr, Andre 3 O/S', () => {
  const munasirSales = [
    { nama: 'Andre', team: 'TEAM MUNASIR', grade: 'S2', area: 'NATAR', targetSpk: 4, targetDo: 3 },
    { nama: 'Anisa', team: 'TEAM MUNASIR', grade: 'S2', area: 'NATAR', targetSpk: 4, targetDo: 3 },
    { nama: 'Irul', team: 'TEAM MUNASIR', grade: 'S1', area: 'NATAR', targetSpk: 3, targetDo: 2 },
    { nama: 'Joko', team: 'TEAM MUNASIR', grade: 'S1', area: 'KALIANDA', targetSpk: 3, targetDo: 2 }
  ];
  const synthRows = [
    // 3 O/S milik Andre (1 PENDING + APPROVE + READY STOCK, 1 APPROVE + READY, 1 VALID + SURVEY; semua >14 hari)
    { idSpk: 'S1', namaCustomer: 'C1', sales: 'Andre', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'PENDING', proses: 'APPROVE', statusUnit: 'READY STOCK', leasing: 'ACC', tgl: '05/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'S2', namaCustomer: 'C2', sales: 'Andre', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'APPROVE', proses: 'APPROVE', statusUnit: 'READY', leasing: 'ADIRA', tgl: '07/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'S3', namaCustomer: 'C3', sales: 'Andre', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'VALID', proses: 'SURVEY', statusUnit: 'INDEN', leasing: 'ACC', tgl: '10/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    // 2 Siap DO lagi (total 4 Siap DO)
    { idSpk: 'S4', namaCustomer: 'C4', sales: 'Anisa', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'VALID', proses: 'APPROVE', statusUnit: 'READY STOCK', leasing: 'ACC', tgl: '08/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'S5', namaCustomer: 'C5', sales: 'Irul', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'APPROVE', proses: 'APPROVE', statusUnit: 'READY', leasing: 'BCA', tgl: '11/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    // 8 O/S lainnya (>14 hari -> total 13 aged)
    ...Array.from({ length: 8 }, (_, idx) => ({
      idSpk: 'SA' + idx, namaCustomer: 'Aged ' + idx, sales: idx % 2 === 0 ? 'Irul' : 'Joko',
      sf: 'TEAM MUNASIR', area: idx % 2 === 0 ? 'NATAR' : 'KALIANDA',
      status: 'VALID', proses: 'SURVEY', statusUnit: 'INDEN', leasing: 'ACC',
      tgl: '12/12/2026', bulan: 'DESEMBER', tahun: '2026'
    })),
    // 2 O/S baru (<=14 hari -> total 15 Belum DO)
    { idSpk: 'SN1', namaCustomer: 'New 1', sales: 'Anisa', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'VALID', proses: 'SURVEY', statusUnit: 'INDEN', leasing: 'ACC', tgl: '26/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    { idSpk: 'SN2', namaCustomer: 'New 2', sales: 'Joko', sf: 'TEAM MUNASIR', area: 'KALIANDA', status: 'PENDING', proses: 'PENGAJUAN', statusUnit: 'INDEN', leasing: 'ADIRA', tgl: '28/12/2026', bulan: 'DESEMBER', tahun: '2026' },
    // 2 DO Desember tanpa TGL_DO eksplisit & 1 CANCEL (tidak masuk Jan 2027)
    { idSpk: 'SD1', namaCustomer: 'Do Dec', sales: 'Andre', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'DO', leasing: 'ACC', tgl: '15/12/2026', bulan: 'DESEMBER', tahun: '2026', tglDo: '' },
    { idSpk: 'SC1', namaCustomer: 'Cancel Dec', sales: 'Andre', sf: 'TEAM MUNASIR', area: 'NATAR', status: 'CANCEL', leasing: 'ACC', tgl: '16/12/2026', bulan: 'DESEMBER', tahun: '2026' }
  ];

  const jan = analytics.calculateDashboard(
    synthRows,
    munasirSales,
    { month: 'JANUARI', year: '2027', area: 'ALL' },
    { mscpTargetPct: 60, agingThresholdDays: 14 },
    { referenceDate: '2027-01-02' }
  );
  assert.strictEqual(jan.totals.spk, 0);
  assert.strictEqual(jan.totals.do, 0);
  assert.strictEqual(jan.totals.os, 15);
  assert.strictEqual(jan.totals.osCarryOver, 15);
  assert.strictEqual(jan.radar.aged, 13);
  assert.strictEqual(jan.pricing.mscp, null);
  const andre = jan.people.find(p => p.nama === 'Andre');
  assert.ok(andre && andre.os === 3 && andre.spk === 0 && andre.do === 0);

  // Pergantian periode ke Desember 2026: DO tanpa TGL_DO terhitung di Desember, CANCEL dikecualikan dari SPK Resmi
  const dec = analytics.calculateDashboard(
    synthRows,
    munasirSales,
    { month: 'DESEMBER', year: '2026', area: 'ALL' },
    { mscpTargetPct: 60, agingThresholdDays: 14 },
    { referenceDate: '2027-01-02' }
  );
  assert.strictEqual(dec.totals.do, 1);
  assert.strictEqual(dec.totals.cancel, 1);
  assert.strictEqual(dec.totals.spk, 14); // 13 VALID/APPROVE + 1 DO (2 PENDING & 1 CANCEL dikecualikan)
});

const wizard = require('../js/spv/input-wizard.js');

test('17. Multi-Step Input SPK: Validasi Langkah 1-3, CASH/KREDIT, OTHER, Leasing 2/3 & Tanggal DO', () => {
  // Step 1: sales & customer wajib, tanggal lintas tahun valid, NIK 4 digit
  const s1Bad = wizard.validateStepData(1, { sales: '', namaCustomer: '', tgl: '', nik: '26' });
  assert.strictEqual(s1Bad.ok, false);
  assert.ok(s1Bad.errors.sales && s1Bad.errors.namaCustomer && s1Bad.errors.tgl && s1Bad.errors.nik);

  const s1Ok = wizard.validateStepData(1, { sales: 'Andre', namaCustomer: 'Budi Santoso', tgl: '2026-12-31', nik: '2026' });
  assert.strictEqual(s1Ok.ok, true);
  assert.strictEqual(wizard.isValidDateString('2027-01-02'), true);

  // Step 2: KREDIT OTHER wajib isi nama aktual, cegah duplikasi & larang CASH di Leasing 2/3
  const s2OtherEmpty = wizard.validateStepData(2, { metodeBayar: 'KREDIT', leasing: 'OTHER', leasingOther: '' });
  assert.strictEqual(s2OtherEmpty.ok, false);
  assert.ok(s2OtherEmpty.errors.leasingOther);

  const s2Dup = wizard.validateStepData(2, { metodeBayar: 'KREDIT', leasing: 'ACC', leasing2: 'ACC' });
  assert.strictEqual(s2Dup.ok, false);
  assert.ok(s2Dup.errors.leasing2);

  const s2CashAlt = wizard.validateStepData(2, { metodeBayar: 'KREDIT', leasing: 'ACC', leasing2: 'CASH' });
  assert.strictEqual(s2CashAlt.ok, false);
  assert.ok(s2CashAlt.errors.leasing2);

  const s2ValidAlt = wizard.validateStepData(2, {
    metodeBayar: 'KREDIT',
    leasing: 'ACC',
    leasing2: 'OTHER',
    leasing2Other: '  clipan finance ',
    leasing3: 'BCA'
  });
  assert.strictEqual(s2ValidAlt.ok, true);

  // Step 3: DO wajib Tanggal DO eksplisit; non-DO boleh tanpa Tanggal DO
  const s3DoMissing = wizard.validateStepData(3, { status: 'DO', tglDo: '' });
  assert.strictEqual(s3DoMissing.ok, false);
  assert.ok(s3DoMissing.errors.tglDo);

  const s3DoOk = wizard.validateStepData(3, { status: 'DO', tglDo: '2027-01-02' });
  assert.strictEqual(s3DoOk.ok, true);

  const s3PendingOk = wizard.validateStepData(3, { status: 'PENDING', tglDo: '' });
  assert.strictEqual(s3PendingOk.ok, true);
});

test('18. Multi-Step Input SPK: Format Rupiah, Serialisasi CASH vs KREDIT & Isolasi Tim SPV', () => {
  assert.strictEqual(wizard.formatRupiah('15000000'), 'Rp15.000.000');
  assert.strictEqual(wizard.formatRupiah(''), '');
  assert.strictEqual(wizard.stripRupiah('Rp15.000.000'), '15000000');
  assert.strictEqual(wizard.stripRupiah('Rp 0'), '0');

  // CASH: bersihkan field kredit lama, pertahankan tandaJadi aktual, kunci SF tim SPV
  const cashPayload = wizard.serializeWizardPayload({
    sf: 'TEAM LAIN',
    metodeBayar: 'CASH',
    tandaJadi: 'Rp5.000.000',
    leasing: 'ACC',
    inAcc: '02/01',
    leasing2: 'BCA',
    leasing3: 'ADIRA',
    dp: 'Rp20.000.000',
    dpDisetujui: 'Rp20.000.000'
  }, { lockedTeamSf: 'TEAM MUNASIR' });
  assert.strictEqual(cashPayload.sf, 'TEAM MUNASIR');
  assert.strictEqual(cashPayload.metodeBayar, 'CASH');
  assert.strictEqual(cashPayload.leasing, 'CASH');
  assert.strictEqual(cashPayload.tandaJadi, '5000000');
  assert.strictEqual(cashPayload.dp, '');
  assert.strictEqual(cashPayload.dpDisetujui, '');
  assert.strictEqual(cashPayload.inAcc, '');
  assert.strictEqual(cashPayload.leasing2, '');
  assert.strictEqual(cashPayload.leasing3, '');

  // KREDIT: resolve OTHER & strip Rupiah formatting
  const kreditPayload = wizard.serializeWizardPayload({
    sf: 'TEAM MUNASIR',
    metodeBayar: 'KREDIT',
    tandaJadi: 'Rp3.500.000',
    leasing: 'OTHER',
    leasingOther: '  clipan   finance ',
    leasing2: 'BCA',
    dp: 'Rp15.000.000',
    dpDisetujui: ''
  }, { lockedTeamSf: 'TEAM MUNASIR' });
  assert.strictEqual(kreditPayload.leasing, 'CLIPAN FINANCE');
  assert.strictEqual(kreditPayload.leasing2, 'BCA');
  assert.strictEqual(kreditPayload.tandaJadi, '3500000');
  assert.strictEqual(kreditPayload.dp, '15000000');
  assert.strictEqual(kreditPayload.dpDisetujui, '');
});

const updHelpers = require('../js/spv/update-helpers.js');

test('19. Update SPK Helpers: Quick Filter Counts, Umur SPK (DO/CANCEL=null), Legacy Detection & Stable Sort', () => {
  const nowUtc = Date.UTC(2027, 0, 2); // 2 Jan 2027
  const dashStub = {
    parseSpkDateUtc: r => {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(r.tgl || '');
      return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
    },
    isReadyToDo: r => ['PENDING', 'VALID', 'APPROVE'].includes(r.status) && (r.status === 'APPROVE' || r.proses === 'APPROVE') && /READY/i.test(r.statusUnit || ''),
    isActiveOutstanding: r => ['PENDING', 'VALID', 'APPROVE'].includes(r.status),
    isCarryOverRow: r => ['PENDING', 'VALID', 'APPROVE'].includes(r.status) && r.bulan !== 'JANUARI',
    isAgedOutstanding: (r, _p, now) => {
      const days = updHelpers.getAgingDays(r, now, dashStub);
      return days !== null && days > 14;
    },
    hasStatusProcessMismatch: r => r.status === 'PENDING' && r.proses === 'APPROVE'
  };

  const rows = [
    { idSpk: 'U1', namaCustomer: 'Zaki', status: 'VALID', proses: 'PROSES', statusUnit: 'INDEN', tgl: '10/12/2026', bulan: 'DESEMBER', leasing: 'ACC', leasing2: 'ACC', dpDisetujui: '30B, 3THN' },
    { idSpk: 'U2', namaCustomer: 'Andi', status: 'PENDING', proses: 'APPROVE', statusUnit: 'READY STOCK', tgl: '28/12/2026', bulan: 'DESEMBER', leasing: 'BCA' },
    { idSpk: 'U3', namaCustomer: 'Citra', status: 'DO', proses: 'DO', statusUnit: 'READY', tgl: '05/12/2026', bulan: 'DESEMBER', leasing: 'ACC' },
    { idSpk: 'U4', namaCustomer: 'Dedi', status: 'CANCEL', proses: 'BATAL', statusUnit: '', tgl: '01/12/2026', bulan: 'DESEMBER', leasing: 'CASH' }
  ];

  // Umur SPK: hanya outstanding aktif; DO & CANCEL wajib null
  assert.strictEqual(updHelpers.getAgingDays(rows[0], nowUtc, dashStub), 23);
  assert.strictEqual(updHelpers.getAgingDays(rows[2], nowUtc, dashStub), null);
  assert.strictEqual(updHelpers.getAgingDays(rows[3], nowUtc, dashStub), null);

  // Quick filter counts (tumpang tindih, konsisten)
  const counts = updHelpers.computeQuickFilterCounts(rows, { month: 'JANUARI', year: '2027' }, nowUtc, dashStub);
  assert.strictEqual(counts.belum_do, 2);
  assert.strictEqual(counts.siap_do, 1);
  assert.strictEqual(counts.aged, 1);
  assert.strictEqual(counts.bawaan, 2);

  // Legacy issue detection (duplicate leasing, non-numeric DP, PENDING+APPROVE)
  const leg1 = updHelpers.detectLegacyIssues(rows[0], dashStub);
  assert.strictEqual(leg1.duplicateLegacyLeasing, true);
  assert.strictEqual(leg1.nonNumericDp, true);
  assert.strictEqual(leg1.needsVerification, true);
  const leg2 = updHelpers.detectLegacyIssues(rows[1], dashStub);
  assert.strictEqual(leg2.statusProcessMismatch, true);
  assert.strictEqual(leg2.needsVerification, true);

  // Stable non-mutating sorting: priority puts Siap DO (U2) before non-ready aged (U1)
  const sortedPrio = updHelpers.sortSpkRows(rows, 'priority', {}, nowUtc, dashStub);
  assert.strictEqual(sortedPrio[0].idSpk, 'U2');
  assert.strictEqual(sortedPrio[1].idSpk, 'U1');
  assert.strictEqual(rows[0].idSpk, 'U1'); // source array tidak termutasi

  const sortedAlpha = updHelpers.sortSpkRows(rows, 'name_asc', {}, nowUtc, dashStub);
  assert.strictEqual(sortedAlpha[0].namaCustomer, 'Andi');
  assert.strictEqual(sortedAlpha[3].namaCustomer, 'Zaki');
});

test('20. Update SPK Dirty-Field Preservation: Data Legacy Aman & Validasi Konflik Leasing Baru', () => {
  const legacyOrig = {
    status: 'VALID',
    proses: 'PROSES',
    statusUnit: 'INDEN',
    tglApprove: '',
    planDo: '',
    tglDo: '',
    infoTerakhir: 'Menunggu unit',
    metodeBayar: 'KREDIT',
    leasing: 'ACC',
    leasing2: 'ACC', // legacy duplicate
    dpDisetujui: '30B, 3THN' // legacy non-numeric
  };

  // Edit HANYA infoTerakhir -> field legacy (dpDisetujui & duplicate leasing) tidak ikut tersentuh dan lolos validasi!
  const patchOnlyInfo = updHelpers.buildDirtyUpdatePayload(legacyOrig, {
    ...legacyOrig,
    infoTerakhir: 'Customer konfirmasi siap pelunasan'
  });
  assert.strictEqual(patchOnlyInfo.ok, true);
  assert.deepStrictEqual(patchOnlyInfo.dirtyKeys, ['infoTerakhir']);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(patchOnlyInfo.payload, 'dpDisetujui'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(patchOnlyInfo.payload, 'leasing2'), false);

  // Edit leasing2 baru menjadi duplikat -> ditolak dengan error jelas
  const dupNew = updHelpers.buildDirtyUpdatePayload({ ...legacyOrig, leasing2: '' }, {
    ...legacyOrig,
    leasing2: 'ACC'
  });
  assert.strictEqual(dupNew.ok, false);
  assert.ok(dupNew.errors.leasing2);

  // Switch KREDIT -> CASH -> flag creditToCashSwitch & bersihkan kolom kredit
  const toCash = updHelpers.buildDirtyUpdatePayload(legacyOrig, {
    ...legacyOrig,
    metodeBayar: 'CASH'
  });
  assert.strictEqual(toCash.ok, true);
  assert.strictEqual(toCash.creditToCashSwitch, true);
  assert.strictEqual(toCash.payload.leasing, 'CASH');
  assert.strictEqual(toCash.payload.dpDisetujui, '');
  assert.strictEqual(toCash.payload.leasing2, '');
});

const teamHelpers = require('../js/spv/team-helpers.js');

test('21. Tim Saya Helpers: Kelengkapan Profil (Target Kosong ≠ Tidak Lengkap), Masa Kerja, KPI & Sorting', () => {
  const fullSales = { nama: 'Andre', team: 'TEAM MUNASIR', grade: 'S2', area: 'NATAR', npk: '001234', tglMasuk: '2023-10-01', targetSpk: 0, targetDo: '' };
  const incSales = { nama: 'Yeyen', team: 'TEAM MUNASIR', grade: 'S1', area: '', npk: '(kosong)', tglMasuk: '', targetSpk: 10, targetDo: 8 };

  const pFull = teamHelpers.evaluateProfileCompleteness(fullSales);
  assert.strictEqual(pFull.complete, true); // Target 0/kosong TIDAK membuat profil tidak lengkap
  assert.strictEqual(pFull.missing.length, 0);

  const pInc = teamHelpers.evaluateProfileCompleteness(incSales);
  assert.strictEqual(pInc.complete, false);
  assert.deepStrictEqual(pInc.missing, ['Area / SSP', 'NPK', 'Tanggal Masuk']);

  assert.strictEqual(teamHelpers.formatTenure('2023-10-01', new Date(Date.UTC(2027, 0, 2))), '3 tahun 3 bulan');
  assert.strictEqual(teamHelpers.normalizeTarget(0), null);
  assert.strictEqual(teamHelpers.normalizeTarget(''), null);
  assert.strictEqual(teamHelpers.normalizeTarget(12), 12);

  // Sinkronisasi KPI individual + periode historis tidak mengasumsikan target master terkini
  const dashStub = {
    isOfficialSpkInPeriod: r => ['VALID', 'APPROVE', 'DO'].includes(r.status) && r.bulan === 'JANUARI',
    isDoInPeriod: r => r.status === 'DO' && r.bulan === 'JANUARI',
    isActiveOutstanding: r => ['PENDING', 'VALID', 'APPROVE'].includes(r.status)
  };
  const rows = [
    { sales: 'Andre', status: 'VALID', bulan: 'DESEMBER' }, // carry-over O/S
    { sales: 'Andre', status: 'APPROVE', bulan: 'DESEMBER' }, // carry-over O/S
    { sales: 'Yeyen', status: 'DO', bulan: 'JANUARI' }
  ];
  const histMetrics = teamHelpers.computeSalesMetrics([fullSales, incSales], rows, { month: 'DESEMBER', year: '2026' }, dashStub, { isCurrentPeriod: false });
  assert.strictEqual(histMetrics[1].targetSpk, null); // tidak pakai target master untuk periode historis
  assert.strictEqual(histMetrics[1].targetIsHistoricalMissing, true);

  const curMetrics = teamHelpers.computeSalesMetrics([fullSales, incSales], rows, { month: 'JANUARI', year: '2027' }, dashStub, { isCurrentPeriod: true });
  assert.strictEqual(curMetrics[0].os, 2);
  assert.strictEqual(curMetrics[1].spk, 1);
  assert.strictEqual(curMetrics[1].doCount, 1);

  const byOs = teamHelpers.sortTeamSales(curMetrics, 'os_desc');
  assert.strictEqual(byOs[0].sales.nama, 'Andre');
  const byInc = teamHelpers.sortTeamSales(curMetrics, 'incomplete_first');
  assert.strictEqual(byInc[0].sales.nama, 'Yeyen');
});

test('22. Tim Saya Validation: Leading-Zero NPK, Anti Duplikasi, Rename Lock & Isolasi Tim SPV', () => {
  const existing = [
    { nama: 'Andre', team: 'TEAM MUNASIR', grade: 'S2', area: 'NATAR', npk: '001234', tglMasuk: '2023-10-01' }
  ];

  // Duplikasi nama beda kapitalisasi/spasi ditolak
  const dupN = teamHelpers.validateTeamSalesInput(
    { nama: '  ANDRE ', team: 'TEAM MUNASIR', grade: 'S2', area: 'NATAR', npk: '009999', tglMasuk: '' },
    existing,
    { lockedTeamSf: 'TEAM MUNASIR' }
  );
  assert.strictEqual(dupN.ok, false);

  // Duplikasi NPK ditolak
  const dupNpk = teamHelpers.validateTeamSalesInput(
    { nama: 'Budi Baru', team: 'TEAM MUNASIR', grade: 'S1', area: 'A.YANI', npk: '001234', tglMasuk: '' },
    existing,
    { lockedTeamSf: 'TEAM MUNASIR' }
  );
  assert.strictEqual(dupNpk.ok, false);

  // Rename sales existing ditolak untuk SPV (relational key protection)
  const renameBlocked = teamHelpers.validateTeamSalesInput(
    { nama: 'Andre Renamed', team: 'TEAM MUNASIR', grade: 'S2', area: 'NATAR', npk: '001234', tglMasuk: '2023-10-01' },
    existing,
    { originalNama: 'Andre', lockedTeamSf: 'TEAM MUNASIR', lockRename: true }
  );
  assert.strictEqual(renameBlocked.ok, false);

  // Tambah sales baru mempertahankan leading zero NPK & mengunci TEAM_SF SPV
  const validNew = teamHelpers.validateTeamSalesInput(
    { nama: 'Rina Baru', team: 'TEAM LAIN', grade: 'S1', area: 'KALIANDA', npk: '005678', tglMasuk: '2026-10-01' },
    existing,
    { lockedTeamSf: 'TEAM MUNASIR' }
  );
  assert.strictEqual(validNew.ok, true);
  assert.strictEqual(validNew.payload.team, 'TEAM MUNASIR');
  assert.strictEqual(validNew.payload.npk, '005678');
});

console.log('\nHasil: ' + passed + ' PASS, ' + failed + ' FAIL\n');
if (failed > 0) process.exit(1);
