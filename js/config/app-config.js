/**
 * Centralized application configuration, constants, and demo seed data.
 *
 * Backend connection uses the Vercel Serverless Proxy at `/api/gas`.
 * GAS_URL and API_SECRET are stored ONLY in Vercel Environment Variables
 * (never in frontend code or this repository).
 * When opened locally via file://, the app automatically runs in Demo Mode.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});

  const API_ENDPOINT = '/api/gas';
  const DEMO_MODE = Boolean(global.location && global.location.protocol === 'file:');

  const BRANCH = 'DSO Lampung A. Yani (D660)';
  const MONTHS = [
    'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
    'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'
  ];
  const YEARS = ['2025', '2026', '2027', '2028', '2029', '2030'];
  const AREAS = ['ALL', 'A.YANI', 'NATAR', 'KALIANDA', 'TANJUNG BINTANG'];
  const GRADES = ['C3', 'S3', 'S2', 'S1', 'S0'];
  const STATUSES = ['PENDING', 'VALID', 'DO', 'CANCEL'];

  // Aturan bisnis default (sinkron dengan CONFIG di Code.gs)
  const BUSINESS_RULES = {
    spkExcludeStatus: ['CANCEL'],
    doStatus: 'DO',
    pricingBasisStatus: 'DO',
    mscpDenominator: 'CREDIT'
  };

  // 10 tipe mobil standar + baris khusus untuk Log_Market
  const STANDARD_CAR_TYPES = [
    'XENIA', 'TERIOS', 'GM PU', 'GM MB', 'SIRION',
    'LUXIO', 'AYLA', 'SIGRA', 'ROCKY', 'B MPV'
  ];
  const MARKET_SPECIAL_TYPES = ['NON-DAIHATSU', 'TOTAL_ALL'];

  const DROPDOWN_GROUPS = [
    { key: 'tipe', label: 'Tipe Mobil' },
    { key: 'leasing', label: 'Leasing' },
    { key: 'sumberProspek', label: 'Sumber Prospek' },
    { key: 'cabang', label: 'Area / SSP' },
    { key: 'sf', label: 'Team / SF' }
  ];

  const STORAGE_KEYS = {
    adminDemoMaster: 'd660_admin_demo_master_v2',
    adminDemoLogs: 'd660_admin_demo_logs_v1',
    spvDemoSpk: 'd660_spv_demo_spk_v2'
  };

  const DEMO_DROPDOWNS = {
    tipe: STANDARD_CAR_TYPES.slice(),
    leasing: [
      'ACC', 'DFS', 'BCA', 'ADIRA', 'OTO', 'MUF', 'MPM', 'MTF', 'IMFI',
      'KPM', 'KKB BCA', 'BAF', 'BRI', 'MEGA', 'N.MOU', 'CASH', 'OTHER'
    ],
    sumberProspek: [
      'DATABASE', 'FB ADS', 'GOOGLE ADS', 'REFERENSI',
      'RO', 'WALK IN', 'WEB', 'YT'
    ],
    cabang: ['A.YANI', 'NATAR', 'KALIANDA', 'TANJUNG BINTANG'],
    sf: ['TEAM BM', 'TEAM MUNASIR', 'LIKO']
  };

  const DEMO_COMPETITORS = [
    { BRAND: 'TOYOTA', CABANG: 'AUTO2000 RADEN INTAN' },
    { BRAND: 'TOYOTA', CABANG: 'AUTO2000 RAJABASA' },
    { BRAND: 'HONDA', CABANG: 'ARISTA' },
    { BRAND: 'HONDA', CABANG: 'LAMPUNG RAYA' },
    { BRAND: 'MITSUBISHI', CABANG: 'BUDI BERLIAN' },
    { BRAND: 'SUZUKI', CABANG: 'PERSADA LAMPUNG' },
    { BRAND: 'WULING', CABANG: 'ARISTA' }
  ];

  const DEMO_SALES = [
    { nama: 'Andi Pratama', team: 'TEAM BM', grade: 'C3', area: 'A.YANI', npk: 'DEMO-001', tglMasuk: '2022-08-12', targetSpk: 5, targetDo: 4 },
    { nama: 'Rina Maharani', team: 'TEAM BM', grade: 'S3', area: 'A.YANI', npk: 'DEMO-002', tglMasuk: '2023-03-20', targetSpk: 4, targetDo: 3 },
    { nama: 'Dimas Setiawan', team: 'TEAM MUNASIR', grade: 'S2', area: 'NATAR', npk: 'DEMO-003', tglMasuk: '2023-07-03', targetSpk: 4, targetDo: 3 },
    { nama: 'Nadia Putri', team: 'TEAM MUNASIR', grade: 'S1', area: 'NATAR', npk: 'DEMO-004', tglMasuk: '2024-01-15', targetSpk: 4, targetDo: 3 },
    { nama: 'Fajar Ramadhan', team: 'LIKO', grade: 'S2', area: 'KALIANDA', npk: 'DEMO-005', tglMasuk: '2024-05-06', targetSpk: 4, targetDo: 3 },
    { nama: 'Sinta Lestari', team: 'LIKO', grade: 'S0', area: 'TANJUNG BINTANG', npk: 'DEMO-006', tglMasuk: '2025-08-18', targetSpk: 3, targetDo: 2 }
  ];

  const DEMO_TRANSACTION_DATA = [
    ['Budi Santoso', 0, 'SIGRA', '1.2 R MT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'WALK IN', 'Unit sudah diserahterimakan.', '03/01/2026'],
    ['Ratna Wulandari', 0, 'TERIOS', 'R AT', 'ADIRA', 'PENDING', 'SURVEY', 'READY STOCK', 'FB ADS', 'Survey alamat rumah dijadwalkan ulang.', '04/01/2026'],
    ['Hendra Saputra', 0, 'XENIA', '1.3 R CVT', 'CASH', 'DO', 'SELESAI', 'DELIVERED', 'REFERENSI', 'Pelunasan dan serah terima selesai.', '05/01/2026'],
    ['Dewi Anggraini', 1, 'AYLA', '1.2 R CVT', 'ACC', 'PENDING', 'PENGAJUAN', 'READY STOCK', 'GOOGLE ADS', 'Melengkapi dokumen penghasilan.', '06/01/2026'],
    ['Agus Firmansyah', 1, 'SIGRA', '1.2 X MT', 'DFS', 'VALID', 'APPROVE', 'INDEN', 'WALK IN', 'Menunggu alokasi warna putih.', '08/01/2026'],
    ['Rahmat Hidayat', 2, 'GM PU', 'PU 1.5', 'BCA', 'DO', 'SELESAI', 'DELIVERED', 'DATABASE', 'Serah terima ke customer usaha.', '09/01/2026'],
    ['Yuni Kartika', 2, 'ROCKY', '1.2 X CVT', 'ACC', 'PENDING', 'SURVEY', 'INDEN', 'FB ADS', 'Survey ulang dan menunggu alokasi unit.', '11/01/2026'],
    ['Sari Puspita', 3, 'XENIA', '1.5 R CVT', 'ADIRA', 'VALID', 'APPROVE', 'READY STOCK', 'WEB', 'Konfirmasi jadwal pelunasan DP.', '12/01/2026'],
    ['Eko Prabowo', 3, 'TERIOS', 'X MT', 'CASH', 'CANCEL', 'BATAL', 'READY STOCK', 'WALK IN', 'Customer membatalkan pemesanan.', '14/01/2026'],
    ['Iwan Gunawan', 4, 'SIGRA', '1.2 R AT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'RO', 'BAST sudah ditandatangani.', '16/01/2026'],
    ['Fitri Handayani', 4, 'AYLA', '1.0 X MT', 'OTO', 'PENDING', 'ANALISA KREDIT', 'READY STOCK', 'YT', 'Menunggu keputusan kredit.', '18/01/2026'],
    ['Arif Nugroho', 5, 'GM MB', 'MB 1.3', 'CASH', 'VALID', 'SIAP DO', 'INDEN', 'DATABASE', 'Unit inden, estimasi alokasi akhir bulan.', '21/01/2026']
  ];

  const DEMO_ROWS = DEMO_TRANSACTION_DATA.map((item, index) => {
    const sales = DEMO_SALES[item[1]];
    return {
      idSpk: 'D660-DEMO-202601-' + String(index + 1).padStart(3, '0'),
      namaCustomer: item[0],
      sales: sales.nama,
      sf: sales.team,
      area: sales.area,
      cabang: sales.area,
      tipe: item[2],
      varian: item[3],
      leasing: item[4],
      status: item[5],
      proses: item[6],
      statusUnit: item[7],
      sumberProspek: item[8],
      infoTerakhir: item[9],
      tgl: item[10],
      bulan: 'JANUARI',
      tahun: '2026',
      warna: ['PUTIH', 'HITAM', 'SILVER'][index % 3],
      nik: '2026',
      dpDisetujui: item[4] === 'CASH' ? '' : '15000000'
    };
  });

  const DEFAULT_SPV_MASTER = {
    sf: DEMO_DROPDOWNS.sf.slice(),
    sales: DEMO_SALES.map(item => item.nama),
    bulan: MONTHS.slice(),
    status: STATUSES.slice(),
    tipe: DEMO_DROPDOWNS.tipe.slice(),
    leasing: DEMO_DROPDOWNS.leasing.slice(),
    proses: ['INPUT SPK', 'PENGAJUAN', 'SURVEY', 'ANALISA KREDIT', 'IN PROCESS', 'APPROVE', 'SIAP DO', 'SELESAI', 'BATAL'],
    statusUnit: ['INDEN', 'READY STOCK', 'ALOKASI', 'ON DELIVERY', 'DELIVERED'],
    sumberProspek: DEMO_DROPDOWNS.sumberProspek.slice(),
    cabang: DEMO_DROPDOWNS.cabang.slice()
  };

  App.Config = {
    API_ENDPOINT,
    DEMO_MODE,
    BRANCH,
    MONTHS,
    YEARS,
    AREAS,
    GRADES,
    STATUSES,
    BUSINESS_RULES,
    STANDARD_CAR_TYPES,
    MARKET_SPECIAL_TYPES,
    DROPDOWN_GROUPS,
    STORAGE_KEYS,
    DEMO_DROPDOWNS,
    DEMO_COMPETITORS,
    DEMO_SALES,
    DEMO_ROWS,
    DEFAULT_SPV_MASTER
  };
})(window);
