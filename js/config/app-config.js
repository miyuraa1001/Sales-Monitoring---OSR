/**
 * Centralized application configuration, multi-branch definitions (D660 & D664),
 * constants, and demo seed data.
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
  const DEMO_MODE = Boolean(
    global.location && (
      global.location.protocol === 'file:' ||
      global.location.hostname === 'localhost' ||
      global.location.hostname === '127.0.0.1'
    )
  );

  const BRANCHES = {
    D660: {
      code: 'D660',
      shortLabel: 'D660 A. Yani',
      name: 'DSO Lampung A. Yani (D660)',
      areas: ['ALL', 'A.YANI', 'NATAR', 'KALIANDA', 'TANJUNG BINTANG']
    },
    D664: {
      code: 'D664',
      shortLabel: 'D664 Lampung Timur',
      name: 'DSO Lampung Timur (D664)',
      areas: ['ALL', 'LAMPUNG TIMUR', 'METRO', 'SUKADANA', 'WAY JEPARA']
    }
  };
  const BRANCH_ORDER = ['D660', 'D664'];
  const DEFAULT_BRANCH = 'D660';
  const BRANCH = BRANCHES[DEFAULT_BRANCH].name;

  const MONTHS = [
    'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
    'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'
  ];
  const YEARS = ['2025', '2026', '2027', '2028', '2029', '2030'];
  const AREAS = BRANCHES[DEFAULT_BRANCH].areas;
  const GRADES = ['C3', 'S3', 'S2', 'S1', 'S0'];
  const STATUSES = ['PENDING', 'VALID', 'APPROVE', 'DO', 'CANCEL'];

  // Aturan bisnis resmi D660 (sinkron dengan CONFIG di Code.gs)
  const BUSINESS_RULES = {
    spkIncludeStatus: ['VALID', 'APPROVE', 'DO'],
    spkExcludeStatus: ['PENDING', 'CANCEL'],
    outstandingStatuses: ['PENDING', 'VALID', 'APPROVE'],
    doStatus: 'DO',
    pricingBasisStatus: 'DO',
    mscpDenominator: 'CREDIT',
    mscpTargetPct: 60,
    agingThresholdDays: 14,
    enableMultiBranch: false // Sembunyikan switcher D664 sementara; set true saat DB D664 siap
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
    activeBranch: 'd660_active_branch_v1',
    authSession: 'd660_auth_session_v1',
    sidebarCollapsed: 'd660_sidebar_collapsed_v1',
    themeMode: 'd660_theme_mode_v1',
    adminDemoMaster: 'd660_admin_demo_master_v2',
    adminDemoLogs: 'd660_admin_demo_logs_v1',
    spvDemoSpk: 'd660_spv_demo_spk_v2'
  };

  // Data user contoh khusus Mode Demo (file:// offline) — PIN demo: 123456
  const DEMO_USERS = [
    { nama: 'BAKERAN', npk: '51171', pin: '123456', cabang: 'D660', branch: 'D660', role: 'ADMIN', teamSf: '', statusAktif: 'AKTIF' },
    { nama: 'MUNASIR STP', npk: '15728', pin: '123456', cabang: 'D660', branch: 'D660', role: 'SPV', teamSf: 'TEAM MUNASIR', statusAktif: 'AKTIF' },
    { nama: 'LIKO NOUR FAJAR', npk: '53053', pin: '123456', cabang: 'D660', branch: 'D660', role: 'SPV', teamSf: 'LIKO', statusAktif: 'AKTIF' },
    { nama: 'YOUSUF RAYYAN DWI SADEWO', npk: '54390', pin: '123456', cabang: 'D664', branch: 'D664', role: 'SPV', teamSf: 'TEAM LAMTIM 1', statusAktif: 'AKTIF' }
  ];

  const COMMON_LEASING = [
    'ACC', 'DFS', 'BCA', 'ADIRA', 'OTO', 'MUF', 'MPM', 'MTF', 'IMFI',
    'KPM', 'KKB BCA', 'BAF', 'BRI', 'MEGA', 'N.MOU', 'CASH', 'OTHER'
  ];
  const COMMON_SOURCES = [
    'DATABASE', 'FB ADS', 'GOOGLE ADS', 'REFERENSI',
    'RO', 'WALK IN', 'WEB', 'YT'
  ];

  const DEMO_DROPDOWNS = {
    tipe: STANDARD_CAR_TYPES.slice(),
    leasing: COMMON_LEASING.slice(),
    sumberProspek: COMMON_SOURCES.slice(),
    cabang: ['A.YANI', 'NATAR', 'KALIANDA', 'TANJUNG BINTANG'],
    sf: ['TEAM BM', 'TEAM MUNASIR', 'LIKO']
  };

  const DEMO_DROPDOWNS_D664 = {
    tipe: STANDARD_CAR_TYPES.slice(),
    leasing: COMMON_LEASING.slice(),
    sumberProspek: COMMON_SOURCES.slice(),
    cabang: ['LAMPUNG TIMUR', 'METRO', 'SUKADANA', 'WAY JEPARA'],
    sf: ['TEAM LAMTIM 1', 'TEAM METRO']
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

  const DEMO_SALES_D664 = [
    { nama: 'Bagus Kurniawan', team: 'TEAM LAMTIM 1', grade: 'C3', area: 'LAMPUNG TIMUR', npk: 'D664-001', tglMasuk: '2022-04-10', targetSpk: 5, targetDo: 4 },
    { nama: 'Lestari Handayani', team: 'TEAM LAMTIM 1', grade: 'S2', area: 'SUKADANA', npk: 'D664-002', tglMasuk: '2023-06-14', targetSpk: 4, targetDo: 3 },
    { nama: 'Rizky Mahendra', team: 'TEAM METRO', grade: 'S3', area: 'METRO', npk: 'D664-003', tglMasuk: '2023-09-01', targetSpk: 4, targetDo: 3 },
    { nama: 'Putri Wulandari', team: 'TEAM METRO', grade: 'S1', area: 'WAY JEPARA', npk: 'D664-004', tglMasuk: '2024-02-20', targetSpk: 3, targetDo: 2 }
  ];

  function buildDemoRows(branchCode, salesList, txList) {
    return txList.map((item, index) => {
      const sales = salesList[item[1]];
      return {
        idSpk: branchCode + '-DEMO-2026-' + String(index + 1).padStart(3, '0'),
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
        bulan: item[11] || 'DESEMBER',
        tahun: item[12] || '2026',
        tglDo: item[13] || '',
        warna: ['PUTIH', 'HITAM', 'SILVER'][index % 3],
        nik: '2026',
        dpDisetujui: item[4] === 'CASH' ? '' : '15000000'
      };
    });
  }

  const DEMO_ROWS = buildDemoRows('D660', DEMO_SALES, [
    // Bulan Desember 2026 (N)
    ['Budi Santoso', 0, 'SIGRA', '1.2 R MT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'WALK IN', 'Unit sudah diserahterimakan.', '02/12/2026', 'DESEMBER', '2026', '05/12/2026'],
    ['Hendra Saputra', 0, 'XENIA', '1.3 R CVT', 'CASH', 'DO', 'SELESAI', 'DELIVERED', 'REFERENSI', 'Pelunasan dan serah terima selesai.', '04/12/2026', 'DESEMBER', '2026', '08/12/2026'],
    ['Rahmat Hidayat', 2, 'GM PU', 'PU 1.5', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'DATABASE', 'Serah terima ke customer usaha.', '06/12/2026', 'DESEMBER', '2026', '10/12/2026'],
    ['Iwan Gunawan', 4, 'SIGRA', '1.2 R AT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'RO', 'BAST sudah ditandatangani.', '09/12/2026', 'DESEMBER', '2026', '14/12/2026'],
    ['Lina Marlina', 1, 'AYLA', '1.2 R CVT', 'ADIRA', 'DO', 'SELESAI', 'DELIVERED', 'FB ADS', 'Serah terima di showroom A. Yani.', '12/12/2026', 'DESEMBER', '2026', '16/12/2026'],
    ['Darmawan Putra', 3, 'TERIOS', 'R AT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'GOOGLE ADS', 'Unit telah dikirim.', '15/12/2026', 'DESEMBER', '2026', '19/12/2026'],
    ['Sari Puspita', 3, 'XENIA', '1.5 R CVT', 'ACC', 'APPROVE', 'APPROVE', 'READY STOCK', 'WEB', 'Unit siap kirim, konfirmasi jadwal BAST.', '10/12/2026', 'DESEMBER', '2026', ''],
    ['Agus Firmansyah', 1, 'SIGRA', '1.2 X MT', 'DFS', 'VALID', 'APPROVE', 'READY STOCK', 'WALK IN', 'PO terbit, unit ready di gudang.', '11/12/2026', 'DESEMBER', '2026', ''],
    ['Arif Nugroho', 5, 'GM MB', 'MB 1.3', 'CASH', 'VALID', 'SIAP DO', 'INDEN', 'DATABASE', 'Menunggu alokasi warna putih.', '14/12/2026', 'DESEMBER', '2026', ''],
    ['Ratna Wulandari', 0, 'TERIOS', 'R AT', 'ADIRA', 'PENDING', 'SURVEY', 'READY STOCK', 'FB ADS', 'Survey alamat rumah dijadwalkan ulang.', '08/12/2026', 'DESEMBER', '2026', ''],
    ['Dewi Anggraini', 1, 'AYLA', '1.2 R CVT', 'ACC', 'PENDING', 'PENGAJUAN', 'READY STOCK', 'WIRASWASTA', 'Melengkapi dokumen penghasilan.', '16/12/2026', 'DESEMBER', '2026', ''],
    ['Eko Prabowo', 3, 'TERIOS', 'X MT', 'CASH', 'CANCEL', 'BATAL', 'READY STOCK', 'WALK IN', 'Customer membatalkan pemesanan.', '13/12/2026', 'DESEMBER', '2026', ''],
    // Bulan November 2026 (N-1) termasuk 2 carry-over Outstanding
    ['Yuni Kartika', 2, 'ROCKY', '1.2 X CVT', 'ACC', 'PENDING', 'SURVEY', 'INDEN', 'FB ADS', 'Carry-over Nov: survey ulang & inden.', '18/11/2026', 'NOVEMBER', '2026', ''],
    ['Fitri Handayani', 4, 'AYLA', '1.0 X MT', 'OTO', 'VALID', 'APPROVE', 'READY STOCK', 'YT', 'Carry-over Nov: PO approve, tunggu pelunasan DP.', '22/11/2026', 'NOVEMBER', '2026', ''],
    ['Rudi Hartono', 0, 'SIGRA', '1.2 R MT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'WALK IN', 'Selesai November.', '05/11/2026', 'NOVEMBER', '2026', '10/11/2026'],
    ['Siti Aminah', 1, 'XENIA', '1.3 X MT', 'ADIRA', 'DO', 'SELESAI', 'DELIVERED', 'REFERENSI', 'Selesai November.', '12/11/2026', 'NOVEMBER', '2026', '18/11/2026'],
    ['Tono Wijaya', 2, 'GM PU', 'PU 1.5', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'DATABASE', 'Selesai November.', '19/11/2026', 'NOVEMBER', '2026', '24/11/2026'],
    // Bulan Oktober 2026 (N-2)
    ['Bambang S', 0, 'TERIOS', 'X MT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'WALK IN', 'Selesai Oktober.', '10/10/2026', 'OKTOBER', '2026', '15/10/2026'],
    ['Maya Sari', 3, 'SIGRA', '1.2 X AT', 'BCA', 'DO', 'SELESAI', 'DELIVERED', 'RO', 'Selesai Oktober.', '16/10/2026', 'OKTOBER', '2026', '22/10/2026']
  ]);

  const DEMO_ROWS_D664 = buildDemoRows('D664', DEMO_SALES_D664, [
    ['Slamet Riyadi', 0, 'GM PU', 'PU 1.5 AC PS', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'WALK IN', 'Serah terima unit niaga di Sukadana.', '04/01/2026'],
    ['Nurul Hidayah', 0, 'SIGRA', '1.2 R DLX MT', 'ACC', 'DO', 'SELESAI', 'DELIVERED', 'REFERENSI', 'Unit sudah dikirim ke customer.', '06/01/2026'],
    ['Dedi Kurnia', 1, 'XENIA', '1.3 X MT', 'ADIRA', 'PENDING', 'SURVEY', 'READY STOCK', 'FB ADS', 'Menunggu jadwal survey leasing.', '09/01/2026'],
    ['Sri Wahyuni', 1, 'AYLA', '1.2 R MT', 'ACC', 'VALID', 'APPROVE', 'READY STOCK', 'DATABASE', 'Pelunasan DP dijadwalkan minggu ini.', '11/01/2026'],
    ['Haryanto', 2, 'TERIOS', 'R MT', 'BCA', 'DO', 'SELESAI', 'DELIVERED', 'RO', 'BAST selesai di cabang Metro.', '13/01/2026'],
    ['Mega Puspita', 2, 'SIGRA', '1.2 X AT', 'ACC', 'PENDING', 'PENGAJUAN', 'INDEN', 'GOOGLE ADS', 'Menunggu alokasi warna silver.', '15/01/2026'],
    ['Supriyanto', 3, 'GM PU', 'PU 1.3', 'CASH', 'DO', 'SELESAI', 'DELIVERED', 'WALK IN', 'Pembayaran tunai lunas.', '19/01/2026']
  ]);

  const DEMO_BRANCH_DATA = {
    D660: { dropdowns: DEMO_DROPDOWNS, sales: DEMO_SALES, rows: DEMO_ROWS },
    D664: { dropdowns: DEMO_DROPDOWNS_D664, sales: DEMO_SALES_D664, rows: DEMO_ROWS_D664 }
  };

  function resolveBranchCode(raw) {
    const code = String(raw || '').trim().toUpperCase();
    return BRANCHES[code] ? code : DEFAULT_BRANCH;
  }

  function getActiveBranch() {
    try {
      const urlBranch = new URLSearchParams(global.location.search).get('branch');
      if (urlBranch && BRANCHES[urlBranch.trim().toUpperCase()]) {
        return urlBranch.trim().toUpperCase();
      }
    } catch (_) {
      // Abaikan jika URLSearchParams tidak tersedia
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.activeBranch);
      if (saved && BRANCHES[saved.trim().toUpperCase()]) {
        return saved.trim().toUpperCase();
      }
    } catch (_) {
      // Abaikan jika localStorage tidak tersedia
    }
    return DEFAULT_BRANCH;
  }

  function setActiveBranch(code) {
    const resolved = resolveBranchCode(code);
    try {
      localStorage.setItem(STORAGE_KEYS.activeBranch, resolved);
    } catch (_) {
      // Abaikan jika localStorage tidak tersedia
    }
    try {
      if (global.history && typeof global.history.replaceState === 'function' && global.location.protocol !== 'file:') {
        const url = new URL(global.location.href);
        url.searchParams.set('branch', resolved);
        global.history.replaceState(null, '', url.toString());
      }
    } catch (_) {
      // Abaikan
    }
    return resolved;
  }

  function getBranchInfo(code) {
    return BRANCHES[resolveBranchCode(code || getActiveBranch())];
  }

  function getDemoBranchData(code) {
    return DEMO_BRANCH_DATA[resolveBranchCode(code || getActiveBranch())];
  }

  function storageKeyFor(baseKey, branchCode) {
    return baseKey + '_' + resolveBranchCode(branchCode || getActiveBranch());
  }

  function getDefaultSpvMaster(branchCode) {
    const data = getDemoBranchData(branchCode);
    return {
      sf: data.dropdowns.sf.slice(),
      sales: data.sales.map(item => item.nama),
      bulan: MONTHS.slice(),
      status: STATUSES.slice(),
      tipe: data.dropdowns.tipe.slice(),
      leasing: data.dropdowns.leasing.slice(),
      proses: ['INPUT SPK', 'PENGAJUAN', 'SURVEY', 'ANALISA KREDIT', 'IN PROCESS', 'APPROVE', 'SIAP DO', 'SELESAI', 'BATAL'],
      statusUnit: ['INDEN', 'READY STOCK', 'ALOKASI', 'ON DELIVERY', 'DELIVERED'],
      sumberProspek: data.dropdowns.sumberProspek.slice(),
      cabang: data.dropdowns.cabang.slice()
    };
  }

  const DEFAULT_SPV_MASTER = getDefaultSpvMaster(DEFAULT_BRANCH);

  App.Config = {
    API_ENDPOINT,
    DEMO_MODE,
    BRANCH,
    BRANCHES,
    BRANCH_ORDER,
    DEFAULT_BRANCH,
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
    DEMO_USERS,
    DEMO_DROPDOWNS,
    DEMO_COMPETITORS,
    DEMO_SALES,
    DEMO_ROWS,
    DEMO_BRANCH_DATA,
    DEFAULT_SPV_MASTER,
    resolveBranchCode,
    getActiveBranch,
    setActiveBranch,
    getBranchInfo,
    getDemoBranchData,
    storageKeyFor,
    getDefaultSpvMaster
  };
})(window);
