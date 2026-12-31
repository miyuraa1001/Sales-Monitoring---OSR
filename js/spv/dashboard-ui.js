/**
 * Portal SPV — Dashboard Tim (Landing Page Utama SPV)
 * Menampilkan KPI Tim (SPK Resmi, Realisasi DO, Outstanding Aktif + Carry-over, MSCP ACC),
 * Performa Anggota Tim, Prioritas Follow-Up & Aging, serta Komposisi Leasing Tim.
 */
(function (global) {
  'use strict';

  const App = (global.App = global.App || {});
  const { BUSINESS_RULES, MONTHS } = App.Config;
  const { $, node, icon, refreshIcons, textValue, upper, nameKey, fmt, pct, ratio } = App.Utils;
  const { teamMatches } = App.Auth || {};
  const { fieldValue, statusValue, shortDate } = App.SpvFields;

  const OFFICIAL_SPK_SET = new Set((BUSINESS_RULES && BUSINESS_RULES.spkIncludeStatus) || ['VALID', 'APPROVE', 'DO']);
  const OS_SET = new Set((BUSINESS_RULES && BUSINESS_RULES.outstandingStatuses) || ['PENDING', 'VALID', 'APPROVE']);
  const AGING_THRESHOLD = (BUSINESS_RULES && BUSINESS_RULES.agingThresholdDays) || 14;
  const MSCP_TARGET = (BUSINESS_RULES && BUSINESS_RULES.mscpTargetPct) || 60;

  function classifyLeasingSpv(row) {
    const metode = upper(fieldValue(row, 'metodeBayar'));
    const raw = upper(fieldValue(row, 'leasing'));
    const code = raw.replace(/[^A-Z0-9]/g, '');
    if (metode === 'CASH' || ['CASH', 'TUNAI', 'CASHTUNAI'].includes(code)) return 'cash';
    if (!code || ['NA', 'NONE', 'PENDING', 'NULL'].includes(code)) return 'unknown';
    if (code === 'ACC' || code === 'ACCFINANCE' || code.startsWith('ASTRACREDITCOMPANIES')) return 'acc';
    return 'nonacc';
  }

  function parseSpkDateUtc(row) {
    const tgl = textValue(fieldValue(row, 'tgl'));
    const yr = Number(textValue(fieldValue(row, 'tahun')) || new Date().getFullYear());
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(tgl);
    if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    const dmy = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(tgl);
    if (dmy) {
      let y = dmy[3] ? Number(dmy[3]) : yr;
      if (y > 0 && y < 100) y += 2000;
      return Date.UTC(y, Number(dmy[2]) - 1, Number(dmy[1]));
    }
    return null;
  }

  function isReadyToDo(row) {
    const st = statusValue(fieldValue(row, 'status'));
    const proses = upper(fieldValue(row, 'proses'));
    const unit = upper(fieldValue(row, 'statusUnit'));
    const approved = st === 'APPROVE' || /\bAPPROV|SIAP\s*DO|DISETUJUI/.test(proses);
    const ready = /\bREADY|\bMATCHING|\bALOKASI/.test(unit) && !/INDEN|KOSONG|BELUM/.test(unit);
    return (st === 'APPROVE' || (st === 'VALID' && approved)) && ready;
  }

  function createSpvDashboardUI(state, deps) {
    const { isSpvRestricted, openUpdateModal, switchTab } = deps;

    function computeTeamMetrics() {
      const monthFilter = upper($('dashMonth') ? $('dashMonth').value : '');
      const yearFilter = textValue($('dashYear') ? $('dashYear').value : '');
      const allRows = Array.isArray(state.allTeamRows) && state.allTeamRows.length ? state.allTeamRows : state.rows;

      const monthIdx = MONTHS.indexOf(monthFilter) + 1;
      const yearNum = Number(yearFilter || 0);
      const nowUtc = Date.now();

      const periodRows = allRows.filter(r => {
        const rm = upper(fieldValue(r, 'bulan'));
        const ry = textValue(fieldValue(r, 'tahun'));
        if (monthFilter && rm !== monthFilter) return false;
        if (yearFilter && ry && ry !== yearFilter) return false;
        return true;
      });

      const spkRows = periodRows.filter(r => OFFICIAL_SPK_SET.has(statusValue(fieldValue(r, 'status'))));
      const doRows = periodRows.filter(r => statusValue(fieldValue(r, 'status')) === 'DO');
      const cancelRows = periodRows.filter(r => statusValue(fieldValue(r, 'status')) === 'CANCEL');
      const pendingRows = periodRows.filter(r => statusValue(fieldValue(r, 'status')) === 'PENDING');

      // Outstanding Aktif = bulan berjalan + carry-over bulan sebelumnya
      const osItems = allRows
        .filter(r => {
          const st = statusValue(fieldValue(r, 'status'));
          if (!OS_SET.has(st)) return false;
          if (!yearNum || !monthIdx) return true;
          const ry = Number(textValue(fieldValue(r, 'tahun')) || 0);
          const rmIdx = MONTHS.indexOf(upper(fieldValue(r, 'bulan'))) + 1;
          if (!ry || !rmIdx) return true;
          return (ry * 12 + rmIdx) <= (yearNum * 12 + monthIdx);
        })
        .map(row => {
          const ry = Number(textValue(fieldValue(row, 'tahun')) || 0);
          const rmIdx = MONTHS.indexOf(upper(fieldValue(row, 'bulan'))) + 1;
          const isCarryOver = Boolean(yearNum && monthIdx && ry && rmIdx && ((ry * 12 + rmIdx) < (yearNum * 12 + monthIdx)));
          const dtUtc = parseSpkDateUtc(row);
          const agingDays = dtUtc ? Math.max(0, Math.floor((nowUtc - dtUtc) / 86400000)) : null;
          return {
            row,
            isCarryOver,
            agingDays,
            isAged: agingDays !== null && agingDays > AGING_THRESHOLD,
            readyToDo: isReadyToDo(row)
          };
        })
        .sort((a, b) => Number(b.readyToDo) - Number(a.readyToDo) || (b.agingDays ?? -1) - (a.agingDays ?? -1));

      // MSCP ACC (berbasis Leasing Final pada DO, CASH & kosong dikecualikan)
      const pricing = { acc: 0, nonacc: 0, cash: 0, unknown: 0 };
      doRows.forEach(r => { pricing[classifyLeasingSpv(r)]++; });
      pricing.credit = pricing.acc + pricing.nonacc;
      pricing.mscp = ratio(pricing.acc, pricing.credit);

      // Anggota tim dari Master_Data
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
          area: s.area,
          grade: s.grade,
          targetDo: Number(s.targetDo || 0),
          incomplete: bad(s.npk) || bad(s.tglMasuk) || !textValue(s.area) || !textValue(s.grade),
          spk: 0,
          do: 0,
          os: 0
        });
      });

      periodRows.forEach(r => {
        const nm = textValue(fieldValue(r, 'sales')) || 'Tanpa Nama';
        const k = nameKey(nm);
        if (!memberMap.has(k)) {
          memberMap.set(k, { nama: nm, team: textValue(fieldValue(r, 'sf')), area: '', grade: '', targetDo: 0, incomplete: false, spk: 0, do: 0, os: 0 });
        }
        const m = memberMap.get(k);
        const st = statusValue(fieldValue(r, 'status'));
        if (OFFICIAL_SPK_SET.has(st)) m.spk++;
        if (st === 'DO') m.do++;
      });
      osItems.forEach(o => {
        const k = nameKey(textValue(fieldValue(o.row, 'sales')));
        if (memberMap.has(k)) memberMap.get(k).os++;
      });

      const members = [...memberMap.values()].sort((a, b) => b.do - a.do || b.spk - a.spk || a.nama.localeCompare(b.nama, 'id'));
      const totalTargetDo = teamSales.reduce((acc, s) => acc + Number(s.targetDo || 0), 0);

      return {
        totalTx: periodRows.length,
        spk: spkRows.length,
        do: doRows.length,
        pending: pendingRows.length,
        cancel: cancelRows.length,
        osTotal: osItems.length,
        osCarryOver: osItems.filter(i => i.isCarryOver).length,
        readyToDoCount: osItems.filter(i => i.readyToDo).length,
        agedCount: osItems.filter(i => i.isAged).length,
        totalTargetDo: totalTargetDo > 0 ? totalTargetDo : null,
        pricing,
        members,
        priorityItems: osItems.slice(0, 6)
      };
    }

    function render() {
      const panel = $('panelDashboard');
      if (!panel) return;
      if (state.dashLoading) {
        if ($('spvDashSummary')) $('spvDashSummary').textContent = 'Memuat performa tim…';
        return;
      }

      const m = computeTeamMetrics();
      if ($('spvDashSummary')) {
        $('spvDashSummary').textContent =
          fmt(m.totalTx) + ' Transaksi · ' + fmt(m.spk) + ' SPK Resmi · ' + fmt(m.do) + ' DO · ' + fmt(m.cancel) + ' CANCEL';
      }

      if ($('spvKpiSpk')) $('spvKpiSpk').textContent = fmt(m.spk);
      if ($('spvKpiSpkSub')) $('spvKpiSpkSub').textContent = 'VALID + APPROVE + DO (non-Pending/Cancel)';

      if ($('spvKpiDo')) $('spvKpiDo').textContent = fmt(m.do);
      if ($('spvKpiDoSub')) {
        $('spvKpiDoSub').textContent = m.totalTargetDo
          ? 'Ref. target ' + fmt(m.totalTargetDo) + ' (' + pct(ratio(m.do, m.totalTargetDo)) + ')'
          : 'Konversi ' + pct(ratio(m.do, m.spk));
      }

      if ($('spvKpiOs')) $('spvKpiOs').textContent = fmt(m.osTotal);
      if ($('spvKpiOsSub')) {
        $('spvKpiOsSub').textContent = fmt(m.readyToDoCount) + ' Siap DO' +
          (m.osCarryOver > 0 ? ' · ' + fmt(m.osCarryOver) + ' bawaan' : '') +
          (m.agedCount > 0 ? ' · ' + fmt(m.agedCount) + ' >' + AGING_THRESHOLD + ' hr' : '');
      }

      if ($('spvKpiMscp')) $('spvKpiMscp').textContent = pct(m.pricing.mscp);
      if ($('spvKpiMscpSub')) {
        $('spvKpiMscpSub').textContent = fmt(m.pricing.acc) + ' ACC / ' + fmt(m.pricing.credit) + ' DO kredit (Target ' + MSCP_TARGET + '%)';
      }

      // Performa Anggota Tim
      const memberBody = $('spvDashMembersBody');
      if (memberBody) {
        if (!m.members.length) {
          const tr = node('tr');
          const td = node('td', 'table-empty', 'Belum ada anggota sales terdaftar di tim ini.');
          td.colSpan = 5;
          tr.append(td);
          memberBody.replaceChildren(tr);
        } else {
          memberBody.replaceChildren(...m.members.map(s => {
            const tr = node('tr');
            const tdName = node('td');
            tdName.append(node('div', 'cell-primary', s.nama));
            const subParts = [s.area || '—', s.grade || ''].filter(Boolean).join(' · ');
            const subDiv = node('div', 'cell-secondary', subParts);
            if (s.incomplete) {
              const badge = node('span', 'status-badge status-pending', 'Profil belum lengkap');
              badge.style.marginLeft = '6px';
              subDiv.append(badge);
            }
            tdName.append(subDiv);
            tr.append(
              tdName,
              node('td', 'th-right', fmt(s.spk)),
              node('td', 'th-right', fmt(s.do)),
              node('td', 'th-right', fmt(s.os)),
              node('td', 'th-right', pct(ratio(s.do, s.spk)))
            );
            return tr;
          }));
        }
      }

      // Prioritas Follow-Up & Aging
      const prioBody = $('spvDashPriorityBody');
      if (prioBody) {
        if (!m.priorityItems.length) {
          const tr = node('tr');
          const td = node('td', 'table-empty', 'Tidak ada transaksi outstanding aktif yang perlu tindak lanjut.');
          td.colSpan = 5;
          tr.append(td);
          prioBody.replaceChildren(tr);
        } else {
          prioBody.replaceChildren(...m.priorityItems.map(item => {
            const r = item.row;
            const tr = node('tr');
            const tdCust = node('td');
            tdCust.append(
              node('div', 'cell-primary', textValue(fieldValue(r, 'namaCustomer')) || '—'),
              node('div', 'cell-secondary', [textValue(fieldValue(r, 'sales')), shortDate(fieldValue(r, 'tgl')), item.isCarryOver ? 'Carry-over' : ''].filter(Boolean).join(' · '))
            );
            const tdUnit = node('td');
            tdUnit.append(
              node('div', 'cell-primary', textValue(fieldValue(r, 'tipe')) || '—'),
              node('div', 'cell-secondary', textValue(fieldValue(r, 'leasing')) || '—')
            );
            const tdSt = node('td');
            tdSt.append(node('span', 'status-badge ' + (item.readyToDo ? 'status-do' : 'status-pending'),
              item.readyToDo ? 'Siap DO' : statusValue(fieldValue(r, 'status'))));
            const tdAge = node('td', 'th-right', item.agingDays !== null ? fmt(item.agingDays) + ' hr' : '—');
            const tdAct = node('td', 'th-right');
            const btn = node('button', 'btn btn-secondary btn-sm');
            btn.type = 'button';
            btn.append(icon('pencil'), document.createTextNode('Update'));
            btn.addEventListener('click', () => {
              if (typeof openUpdateModal === 'function') openUpdateModal(r, btn);
            });
            tdAct.append(btn);
            tr.append(tdCust, tdUnit, tdSt, tdAge, tdAct);
            return tr;
          }));
        }
      }

      // Komposisi Leasing Tim
      const leasEl = $('spvDashLeasingSummary');
      if (leasEl) {
        leasEl.textContent =
          'DO ACC: ' + fmt(m.pricing.acc) +
          ' · Non-ACC Kredit: ' + fmt(m.pricing.nonacc) +
          ' · Cash: ' + fmt(m.pricing.cash) +
          (m.pricing.unknown ? ' · Belum diisi: ' + fmt(m.pricing.unknown) : '');
      }

      if ($('spvDashGoTeamBtn') && !$('spvDashGoTeamBtn').dataset.bound) {
        $('spvDashGoTeamBtn').dataset.bound = '1';
        $('spvDashGoTeamBtn').addEventListener('click', () => { if (typeof switchTab === 'function') switchTab('team'); });
      }
      if ($('spvDashGoProgressBtn') && !$('spvDashGoProgressBtn').dataset.bound) {
        $('spvDashGoProgressBtn').dataset.bound = '1';
        $('spvDashGoProgressBtn').addEventListener('click', () => { if (typeof switchTab === 'function') switchTab('progress'); });
      }
      refreshIcons();
    }

    return { render };
  }

  App.SpvDashboard = { create: createSpvDashboardUI };
})(window);
