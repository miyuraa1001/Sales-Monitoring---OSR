/**
 * Portal SPV — Beranda (Accessible Dashboard SPV)
 * Desain Accessibility-First, Mobile-First, dan Minimalist Corporate Astra Daihatsu.
 * Menyediakan helper terpusat (SPK Resmi, Realisasi DO, SPK Belum DO / Bawaan,
 * Siap DO, Aging > threshold, MSCP ACC) yang juga dipakai oleh Update SPK agar
 * angka KPI dan daftar transaksi 100% sinkron.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { BUSINESS_RULES, MONTHS } = App.Config;
  const { $, node, icon, refreshIcons, textValue, upper, nameKey, fmt, pct, ratio } = App.Utils;
  const { teamMatches } = App.Auth || {};
  const { fieldValue, statusValue } = App.SpvFields;

  const OFFICIAL_SPK_SET = new Set((BUSINESS_RULES && BUSINESS_RULES.spkIncludeStatus) || ['VALID', 'APPROVE', 'DO']);
  const OS_SET = new Set((BUSINESS_RULES && BUSINESS_RULES.outstandingStatuses) || ['PENDING', 'VALID', 'APPROVE']);
  const AGING_THRESHOLD = Number((BUSINESS_RULES && BUSINESS_RULES.agingThresholdDays) || 14);
  const MSCP_TARGET = Number((BUSINESS_RULES && BUSINESS_RULES.mscpTargetPct) || 60);

  function getJakartaGreeting() {
    const hourStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hour12: false
    }).format(new Date());
    const h = Number(hourStr);
    if (h >= 4 && h < 11) return 'Selamat pagi';
    if (h >= 11 && h < 15) return 'Selamat siang';
    if (h >= 15 && h < 18) return 'Selamat sore';
    return 'Selamat malam';
  }

  function prettyMonthName(monthUpper) {
    const s = textValue(monthUpper);
    return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
  }

  function parsePeriodValue(val) {
    const parts = textValue(val).split('|');
    const month = upper(parts[0] || '');
    const year = textValue(parts[1] || '');
    const monthIdx = MONTHS.indexOf(month) + 1;
    const yearNum = Number(year || 0);
    return { month, year, monthIdx, yearNum };
  }

  function rowPeriod(row) {
    const month = upper(fieldValue(row, 'bulan'));
    const monthIdx = MONTHS.indexOf(month) + 1;
    const explicitYear = textValue(fieldValue(row, 'tahun'));
    const tgl = textValue(fieldValue(row, 'tgl'));
    const yMatch = /(?:^|\D)(20\d{2})(?:\D|$)/.exec(explicitYear || tgl);
    const yearNum = yMatch ? Number(yMatch[1]) : 0;
    return { month, monthIdx, yearNum, year: yearNum ? String(yearNum) : '' };
  }

  /**
   * Tanggal realisasi DO eksplisit (TGL_DO) jika tersedia;
   * tidak pernah mengasumsikan TGL SPK sebagai TGL_DO.
   */
  function parseDoPeriod(row) {
    const raw = textValue(fieldValue(row, 'tglDo'));
    if (!raw) return null;
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
    if (iso) {
      const y = Number(iso[1]);
      const m = Number(iso[2]);
      if (m >= 1 && m <= 12) return { yearNum: y, monthIdx: m, month: MONTHS[m - 1] };
    }
    const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(raw);
    if (dmy) {
      let y = Number(dmy[3]);
      if (y < 100) y += 2000;
      const m = Number(dmy[2]);
      if (m >= 1 && m <= 12) return { yearNum: y, monthIdx: m, month: MONTHS[m - 1] };
    }
    return null;
  }

  function parseSpkDateUtc(row) {
    const tgl = textValue(fieldValue(row, 'tgl'));
    const rp = rowPeriod(row);
    const fallbackYr = rp.yearNum || new Date().getFullYear();
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(tgl);
    if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    const dmy = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(tgl);
    if (dmy) {
      let y = dmy[3] ? Number(dmy[3]) : fallbackYr;
      if (y > 0 && y < 100) y += 2000;
      return Date.UTC(y, Number(dmy[2]) - 1, Number(dmy[1]));
    }
    return null;
  }

  function normalizeUnitStatus(rawUnit) {
    const u = upper(rawUnit);
    if (!u) return '';
    if (/INDEN|KOSONG|BELUM\s*(?:READY|ALOKASI|TERSEDIA)|NOT\s*READY|WAITING/.test(u)) return 'INDEN';
    if (u === 'READY STOCK' || u === 'READY' || /\bREADY(?:\s*STOCK)?\b/.test(u)) return 'READY';
    return u;
  }

  /**
   * Aturan resmi Siap DO:
   * (STATUS === 'APPROVE' || PROSES === 'APPROVE') && normalized(STATUS_UNIT) === 'READY'
   * Hanya berlaku untuk transaksi yang belum DO / CANCEL.
   */
  function isReadyToDo(row) {
    const st = statusValue(fieldValue(row, 'status'));
    if (!OS_SET.has(st)) return false;
    const proses = upper(fieldValue(row, 'proses'));
    const unit = normalizeUnitStatus(fieldValue(row, 'statusUnit'));
    return (st === 'APPROVE' || proses === 'APPROVE') && unit === 'READY';
  }

  function isActiveOutstanding(row, period) {
    const st = statusValue(fieldValue(row, 'status'));
    if (!OS_SET.has(st)) return false;
    if (!period || !period.yearNum || !period.monthIdx) return true;
    const rp = rowPeriod(row);
    if (!rp.yearNum || !rp.monthIdx) return true;
    return (rp.yearNum * 12 + rp.monthIdx) <= (period.yearNum * 12 + period.monthIdx);
  }

  function isCarryOverRow(row, period) {
    if (!isActiveOutstanding(row, period)) return false;
    if (!period || !period.yearNum || !period.monthIdx) return false;
    const rp = rowPeriod(row);
    if (!rp.yearNum || !rp.monthIdx) return false;
    return (rp.yearNum * 12 + rp.monthIdx) < (period.yearNum * 12 + period.monthIdx);
  }

  function computeAgingDays(row, refUtc) {
    const dt = parseSpkDateUtc(row);
    if (dt === null) return null;
    const diff = Math.floor((refUtc - dt) / 86400000);
    return diff >= 0 ? diff : 0;
  }

  function isAgedOutstanding(row, period, refUtc = Date.now()) {
    if (!isActiveOutstanding(row, period)) return false;
    const days = computeAgingDays(row, refUtc);
    return days !== null && days > AGING_THRESHOLD;
  }

  function classifyLeasingSpv(row) {
    const metode = upper(fieldValue(row, 'metodeBayar'));
    const raw = upper(fieldValue(row, 'leasing'));
    const code = raw.replace(/[^A-Z0-9]/g, '');
    if (metode === 'CASH' || ['CASH', 'TUNAI', 'CASHTUNAI'].includes(code)) return 'cash';
    if (!code || ['NA', 'NONE', 'PENDING', 'NULL'].includes(code)) return 'unknown';
    if (code === 'ACC' || code === 'ACCFINANCE' || code.startsWith('ASTRACREDITCOMPANIES')) return 'acc';
    return 'nonacc';
  }

  function createSpvDashboardUI(state, deps) {
    const { isSpvRestricted, switchTab, openFilteredProgress } = deps;
    let showAllMobileSales = false;

    function getSelectedPeriod() {
      const sel = $('dashPeriod');
      if (sel && sel.value) return parsePeriodValue(sel.value);
      return { month: '', year: '', monthIdx: 0, yearNum: 0 };
    }

    function computeTeamMetrics() {
      const period = getSelectedPeriod();
      const allRows = Array.isArray(state.allTeamRows) ? state.allTeamRows : [];
      const nowUtc = Date.now();

      // Transaksi yang dibuat pada periode terpilih
      const periodRows = allRows.filter(r => {
        const rp = rowPeriod(r);
        if (period.month && rp.month !== period.month) return false;
        if (period.year && rp.year && rp.year !== period.year) return false;
        return true;
      });

      const spkRows = periodRows.filter(r => OFFICIAL_SPK_SET.has(statusValue(fieldValue(r, 'status'))));

      // Realisasi DO: pakai TGL_DO eksplisit jika ada; jika historis kosong, transparan pakai periode SPK
      const doRows = allRows.filter(r => {
        if (statusValue(fieldValue(r, 'status')) !== 'DO') return false;
        const doP = parseDoPeriod(r);
        if (doP) {
          if (period.monthIdx && doP.monthIdx !== period.monthIdx) return false;
          if (period.yearNum && doP.yearNum !== period.yearNum) return false;
          return true;
        }
        const rp = rowPeriod(r);
        if (period.month && rp.month !== period.month) return false;
        if (period.year && rp.year && rp.year !== period.year) return false;
        return true;
      });

      const cancelRows = periodRows.filter(r => statusValue(fieldValue(r, 'status')) === 'CANCEL');

      // SPK Belum DO (Outstanding Aktif termasuk SPK bawaan bulan sebelumnya)
      const osRows = allRows.filter(r => isActiveOutstanding(r, period));
      const carryOverCount = osRows.filter(r => isCarryOverRow(r, period)).length;
      const readyToDoCount = osRows.filter(r => isReadyToDo(r)).length;
      const agedCount = osRows.filter(r => isAgedOutstanding(r, period, nowUtc)).length;

      // MSCP ACC = DO ACC / Total DO Kredit x 100% (CASH & kosong dikecualikan)
      const pricing = { acc: 0, nonacc: 0, cash: 0, unknown: 0 };
      doRows.forEach(r => { pricing[classifyLeasingSpv(r)]++; });
      pricing.credit = pricing.acc + pricing.nonacc;
      pricing.mscp = ratio(pricing.acc, pricing.credit);

      // Anggota sales tim sesuai TEAM_SF
      const teamSales = (state.salesList || []).filter(s => {
        if (isSpvRestricted()) return teamMatches(s.team, state.spvTeam);
        return true;
      });
      const memberMap = new Map();
      teamSales.forEach(s => {
        const bad = v => !textValue(v) || /^(?:[-—]+|\(kosong\)|\(konfirmasi\))$/i.test(textValue(v));
        memberMap.set(nameKey(s.nama), {
          nama: s.nama,
          team: s.team,
          area: s.area || '—',
          grade: s.grade || '',
          targetDo: Number(s.targetDo || 0) > 0 ? Number(s.targetDo) : null,
          incomplete: bad(s.npk) || bad(s.tglMasuk) || !textValue(s.area) || !textValue(s.grade),
          spk: 0,
          do: 0,
          os: 0
        });
      });

      spkRows.forEach(r => {
        const nm = textValue(fieldValue(r, 'sales'));
        if (!nm) return;
        const k = nameKey(nm);
        if (!memberMap.has(k)) {
          memberMap.set(k, { nama: nm, team: textValue(fieldValue(r, 'sf')), area: textValue(fieldValue(r, 'cabang')) || '—', grade: '', targetDo: null, incomplete: false, spk: 0, do: 0, os: 0 });
        }
        memberMap.get(k).spk++;
      });
      doRows.forEach(r => {
        const nm = textValue(fieldValue(r, 'sales'));
        if (!nm) return;
        const k = nameKey(nm);
        if (memberMap.has(k)) memberMap.get(k).do++;
      });
      osRows.forEach(r => {
        const nm = textValue(fieldValue(r, 'sales'));
        if (!nm) return;
        const k = nameKey(nm);
        if (memberMap.has(k)) memberMap.get(k).os++;
      });

      const members = [...memberMap.values()].sort((a, b) =>
        b.do - a.do || b.spk - a.spk || b.os - a.os || a.nama.localeCompare(b.nama, 'id')
      );

      const configuredDoTargets = teamSales.map(s => Number(s.targetDo || 0)).filter(v => v > 0);
      const totalTargetDo = configuredDoTargets.length ? configuredDoTargets.reduce((a, b) => a + b, 0) : null;

      return {
        period,
        totalTx: periodRows.length,
        spk: spkRows.length,
        do: doRows.length,
        cancel: cancelRows.length,
        osTotal: osRows.length,
        carryOverCount,
        readyToDoCount,
        agedCount,
        totalTargetDo,
        pricing,
        members
      };
    }

    function renderGreeting() {
      const user = state.user;
      const greet = getJakartaGreeting();
      const nama = user && user.nama ? user.nama : '';
      if ($('spvGreetingTitle')) {
        $('spvGreetingTitle').textContent = nama ? (greet + ', ' + nama + '!') : (greet + '!');
      }
      if ($('spvGreetingIdentity')) {
        const teamLabel = state.spvTeam || (user && user.role === 'ADMIN' ? 'SEMUA TIM' : '—');
        const branchCode = state.branch || (user && user.branch) || 'D660';
        $('spvGreetingIdentity').textContent = teamLabel + ' · ' + branchCode;
      }
    }

    function render() {
      const panel = $('panelDashboard');
      if (!panel) return;
      renderGreeting();

      const loading = Boolean(state.dashLoading || state.masterLoading);
      if ($('spvDashSkeleton')) $('spvDashSkeleton').hidden = !loading;
      if ($('spvDashContent')) $('spvDashContent').hidden = loading;
      if (loading) return;

      const m = computeTeamMetrics();

      if ($('spvDashSummary')) {
        $('spvDashSummary').textContent = m.cancel > 0
          ? fmt(m.totalTx) + ' transaksi bulan ini · ' + fmt(m.cancel) + ' batal'
          : fmt(m.totalTx) + ' transaksi bulan ini';
      }

      // 4 KPI Cards
      if ($('spvKpiSpk')) $('spvKpiSpk').textContent = fmt(m.spk);
      if ($('spvKpiSpkSub')) $('spvKpiSpkSub').textContent = 'VALID, APPROVE & DO';

      if ($('spvKpiDo')) $('spvKpiDo').textContent = fmt(m.do);
      if ($('spvKpiDoSub')) {
        $('spvKpiDoSub').textContent = m.totalTargetDo !== null
          ? 'Target ' + fmt(m.totalTargetDo) + ' (' + pct(ratio(m.do, m.totalTargetDo)) + ')'
          : (m.spk > 0 ? 'Konversi ' + pct(ratio(m.do, m.spk)) : 'Target belum ditetapkan');
      }

      if ($('spvKpiOs')) $('spvKpiOs').textContent = fmt(m.osTotal);
      if ($('spvKpiOsSub')) {
        $('spvKpiOsSub').textContent = m.carryOverCount > 0
          ? fmt(m.carryOverCount) + ' SPK bawaan bulan lalu'
          : 'Tidak ada SPK bawaan';
      }

      if ($('spvKpiMscp')) $('spvKpiMscp').textContent = m.pricing.mscp !== null ? pct(m.pricing.mscp) : '—';
      if ($('spvKpiMscpSub')) {
        $('spvKpiMscpSub').textContent = m.pricing.credit > 0
          ? fmt(m.pricing.acc) + '/' + fmt(m.pricing.credit) + ' DO kredit · Target ' + MSCP_TARGET + '%'
          : 'Target ' + MSCP_TARGET + '%';
      }

      // 2 Priority Attention Cards
      if ($('prioReadyTitle')) {
        $('prioReadyTitle').textContent = fmt(m.readyToDoCount) + ' SPK Siap DO';
      }
      if ($('prioAgedTitle')) {
        $('prioAgedTitle').textContent = fmt(m.agedCount) + ' SPK Lebih dari ' + AGING_THRESHOLD + ' Hari';
      }

      // Performa Sales Saya — Desktop Table
      const desktopBody = $('spvDashMembersBody');
      if (desktopBody) {
        if (!m.members.length) {
          const tr = node('tr');
          const td = node('td', 'table-empty', 'Belum ada anggota sales terdaftar di tim ini.');
          td.colSpan = 5;
          tr.append(td);
          desktopBody.replaceChildren(tr);
        } else {
          desktopBody.replaceChildren(...m.members.map(s => {
            const tr = node('tr', 'spv-sales-row');
            tr.tabIndex = 0;
            tr.setAttribute('role', 'button');
            tr.setAttribute('aria-label', 'Lihat transaksi ' + s.nama);
            const openSales = () => {
              if (typeof openFilteredProgress === 'function') {
                openFilteredProgress({ scope: 'all', sales: s.nama });
              }
            };
            tr.addEventListener('click', openSales);
            tr.addEventListener('keydown', e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSales(); }
            });

            const tdName = node('td');
            const nameWrap = node('div', 'spv-sales-name-wrap');
            nameWrap.append(node('span', 'cell-primary', s.nama));
            if (s.incomplete) {
              nameWrap.append(node('span', 'status-badge status-pending', 'Profil belum lengkap'));
            }
            tdName.append(nameWrap);

            tr.append(
              tdName,
              node('td', 'spv-sales-area', s.area),
              node('td', 'th-right spv-num', fmt(s.spk)),
              node('td', 'th-right spv-num', fmt(s.do)),
              node('td', 'th-right spv-num spv-num-os', fmt(s.os))
            );
            return tr;
          }));
        }
      }

      // Performa Sales Saya — Mobile Vertical Card List
      const mobileList = $('spvSalesMobileList');
      const toggleBtn = $('spvToggleAllSalesBtn');
      if (mobileList) {
        if (!m.members.length) {
          mobileList.replaceChildren(node('div', 'card table-empty', 'Belum ada anggota sales terdaftar di tim ini.'));
          if (toggleBtn) toggleBtn.hidden = true;
        } else {
          const visible = showAllMobileSales ? m.members : m.members.slice(0, 3);
          mobileList.replaceChildren(...visible.map(s => {
            const btn = node('button', 'card spv-sales-card');
            btn.type = 'button';
            const left = node('span', 'spv-sales-card-icon');
            left.append(icon('user-round'));
            const mid = node('span', 'spv-sales-card-copy');
            mid.append(
              node('strong', 'spv-sales-card-title', s.nama + ' · ' + s.area),
              node('span', 'spv-sales-card-metrics', 'SPK ' + fmt(s.spk) + ' · DO ' + fmt(s.do) + ' · Belum DO ' + fmt(s.os))
            );
            if (s.incomplete) {
              mid.append(node('span', 'status-badge status-pending', 'Profil belum lengkap'));
            }
            const right = node('span', 'spv-sales-card-chevron');
            right.append(icon('chevron-right'));
            btn.append(left, mid, right);
            btn.addEventListener('click', () => {
              if (typeof openFilteredProgress === 'function') {
                openFilteredProgress({ scope: 'all', sales: s.nama });
              }
            });
            return btn;
          }));

          if (toggleBtn) {
            toggleBtn.hidden = m.members.length <= 3;
            toggleBtn.textContent = showAllMobileSales
              ? 'Ringkas daftar sales'
              : 'Lihat semua sales (' + fmt(m.members.length) + ') →';
          }
        }
      }

      refreshIcons();
    }

    function bindEvents() {
      if ($('qaInputSpkBtn')) {
        $('qaInputSpkBtn').addEventListener('click', () => { if (typeof switchTab === 'function') switchTab('input'); });
      }
      if ($('qaUpdateSpkBtn')) {
        $('qaUpdateSpkBtn').addEventListener('click', () => {
          if (typeof openFilteredProgress === 'function') openFilteredProgress({ scope: 'all', sales: '' });
        });
      }
      if ($('prioReadyCard')) {
        $('prioReadyCard').addEventListener('click', () => {
          if (typeof openFilteredProgress === 'function') openFilteredProgress({ scope: 'siap_do', sales: '' });
        });
      }
      if ($('prioAgedCard')) {
        $('prioAgedCard').addEventListener('click', () => {
          if (typeof openFilteredProgress === 'function') openFilteredProgress({ scope: 'aged', sales: '' });
        });
      }
      if ($('spvDashGoTeamBtn')) {
        $('spvDashGoTeamBtn').addEventListener('click', () => { if (typeof switchTab === 'function') switchTab('team'); });
      }
      if ($('spvToggleAllSalesBtn')) {
        $('spvToggleAllSalesBtn').addEventListener('click', () => {
          showAllMobileSales = !showAllMobileSales;
          render();
        });
      }
      if ($('dashPeriod')) {
        $('dashPeriod').addEventListener('change', () => render());
      }
    }

    return { render, bindEvents, getSelectedPeriod };
  }

  App.SpvDashboard = {
    create: createSpvDashboardUI,
    getJakartaGreeting,
    prettyMonthName,
    parsePeriodValue,
    rowPeriod,
    parseDoPeriod,
    normalizeUnitStatus,
    isReadyToDo,
    isActiveOutstanding,
    isCarryOverRow,
    computeAgingDays,
    isAgedOutstanding,
    classifyLeasingSpv,
    AGING_THRESHOLD
  };
})(window);
