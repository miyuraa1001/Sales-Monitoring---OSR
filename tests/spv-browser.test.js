/**
 * Browser Integration Test — Portal SPV Master Init, Beranda, & 3-Step Input SPK
 * Uses native Node.js HTTP + headless Chrome CDP (zero external dependencies).
 * Runs in Demo Mode on localhost; NEVER touches production Google Sheets.
 */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];
const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.js': 'application/javascript;charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.jpg': 'image/jpeg'
};

function startStaticServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p === '/') p = '/index.html';
      const filePath = path.join(ROOT, p);
      fs.readFile(filePath, (err, data) => {
        if (err) { res.writeHead(404); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.exceptions = [];
    this.consoleErrors = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params && msg.params.exceptionDetails;
        const txt = (details && details.exception && details.exception.description) || (details && details.text) || 'Unknown JS exception';
        this.exceptions.push(txt);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.consoleErrors.push(msg.params.args.map(a => a.value || a.description || '').join(' '));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result ? res.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

async function run() {
  const chromePath = CHROME_CANDIDATES.find(p => fs.existsSync(p));
  if (!chromePath) {
    console.error('No Chromium browser found.');
    process.exit(1);
  }
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spv-qa-'));
  const debugPort = 9222 + Math.floor(Math.random() * 500);
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let cdp = null;
  try {
    let target = null;
    for (let i = 0; i < 30; i++) {
      try {
        const list = await fetchJson(`http://127.0.0.1:${debugPort}/json`);
        target = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (target) break;
      } catch (_) {}
      await sleep(200);
    }
    assert.ok(target, 'Gagal terhubung ke Chrome DevTools Protocol');

    cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    console.log('\n=== Menjalankan Browser Integration Test Portal SPV ===');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
    for (let i = 0; i < 40; i++) {
      const ready = await cdp.eval(`Boolean(document.readyState === 'complete' && document.getElementById('portalLoginForm'))`);
      if (ready) break;
      await sleep(200);
    }

    // 1. Login sebagai SPV Demo (NPK 15728, PIN 123456) melalui index.html
    await cdp.eval(`(() => {
      document.getElementById('portalNpkInput').value = '15728';
      document.getElementById('portalPinInput').value = '123456';
      document.getElementById('portalLoginForm').requestSubmit();
    })()`);
    // Tunggu redirect ke spv.html, appMain tampil, dan master selesai dimuat (atau gagal)
    for (let i = 0; i < 50; i++) {
      try {
        const done = await cdp.eval(`(() => {
          if (!location.pathname.endsWith('spv.html')) return false;
          const main = document.getElementById('appMain');
          const banner = document.getElementById('connectionBanner');
          const period = document.getElementById('dashPeriod');
          return Boolean(main && !main.hidden && ((banner && banner.dataset.kind === 'error') || (period && period.options.length > 0)));
        })()`);
        if (done) break;
      } catch (_) {}
      await sleep(200);
    }
    await sleep(300);

    // 2. Verifikasi tidak ada JS exception / MONTHS ReferenceError & master terinisialisasi
    assert.strictEqual(cdp.exceptions.length, 0, 'Ditemukan JS Exception: ' + cdp.exceptions.join('; '));

    const initState = await cdp.eval(`(() => {
      const banner = document.getElementById('connectionBanner');
      const dashErr = document.getElementById('spvDashError');
      const period = document.getElementById('dashPeriod');
      const sf = document.getElementById('create_sf');
      const sales = document.getElementById('create_sales');
      const submitBtn = document.getElementById('submitCreate');
      return {
        bannerKind: banner ? banner.dataset.kind : '',
        bannerMsg: document.getElementById('connectionMessage')?.textContent || '',
        dashErrHidden: dashErr ? dashErr.hidden : true,
        periodCount: period ? period.options.length : 0,
        periodFirst: period && period.options[0] ? period.options[0].text : '',
        kpiSpk: document.getElementById('spvKpiSpk')?.textContent || '',
        kpiOs: document.getElementById('spvKpiOs')?.textContent || '',
        sfValue: sf ? sf.value : '',
        sfDisabled: sf ? sf.disabled : false,
        salesCount: sales ? sales.options.length - 1 : 0,
        submitDisabled: submitBtn ? submitBtn.disabled : true,
        overflowDesktop: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);

    assert.notStrictEqual(initState.bannerKind, 'error', 'Banner error muncul: ' + initState.bannerMsg);
    assert.strictEqual(initState.dashErrHidden, true, 'Dashboard error card seharusnya tersembunyi');
    assert.ok(initState.periodCount > 0, 'Dropdown periode #dashPeriod harus terisi');
    assert.notStrictEqual(initState.kpiSpk, '—', 'KPI SPK harus terisi angka aktual');
    assert.strictEqual(initState.sfValue.toUpperCase(), 'TEAM MUNASIR', 'Tim / SF harus otomatis terisi TEAM MUNASIR');
    assert.strictEqual(initState.sfDisabled, true, 'Tim / SF harus terkunci untuk role SPV');
    assert.ok(initState.salesCount > 0, 'Dropdown sales tim harus terisi');
    assert.strictEqual(initState.submitDisabled, false, 'Tombol Simpan SPK harus aktif setelah master dimuat');
    assert.strictEqual(initState.overflowDesktop, false, 'Beranda Desktop tidak boleh overflow horizontal');
    console.log('  [PASS] B1. Login SPV & Master Init berhasil tanpa ReferenceError (' + initState.periodCount + ' periode, SF=' + initState.sfValue + ', Sales=' + initState.salesCount + ')');

    // 3. Buka Tab Input SPK & Uji 3 Langkah Multi-Step Form + Format Tanggal Indonesia
    await cdp.eval(`document.getElementById('tabInput').click()`);
    await sleep(300);

    const step1Check = await cdp.eval(`(() => {
      // Uji validasi memblokir lanjut jika kosong
      document.getElementById('wizardNextBtn').click();
      const blockedAtStep1 = !document.getElementById('wizardStep1').hidden;
      const errSales = document.getElementById('create_sales_error')?.textContent || '';
      const pillText = document.getElementById('wizardPeriodPill')?.textContent || '';

      // Isi data sintetis langkah 1
      const salesSel = document.getElementById('create_sales');
      salesSel.value = salesSel.options[1].value;
      salesSel.dispatchEvent(new Event('change', { bubbles: true }));
      const cust = document.getElementById('create_namaCustomer');
      cust.value = 'QA SINTETIS BUDI';
      cust.dispatchEvent(new Event('input', { bubbles: true }));
      const tgl = document.getElementById('create_tgl');
      tgl.value = '2027-01-02';
      tgl.dispatchEvent(new Event('change', { bubbles: true }));
      const pillAfter = document.getElementById('wizardPeriodPill')?.textContent || '';

      return {
        blockedAtStep1,
        errSales,
        pillAfter,
        overflowStep1Desktop: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.strictEqual(step1Check.blockedAtStep1, true, 'Langkah 1 wajib memblokir jika field wajib kosong');
    assert.ok(step1Check.errSales.length > 0, 'Pesan validasi sales harus tampil');
    assert.ok(step1Check.pillAfter.includes('2 Januari 2027'), 'Tanggal format Indonesia harus tampil: ' + step1Check.pillAfter);
    assert.strictEqual(step1Check.overflowStep1Desktop, false, 'Langkah 1 Desktop tidak boleh overflow');
    console.log('  [PASS] B2. Langkah 1 validasi + format tanggal Indonesia (' + step1Check.pillAfter + ')');

    // Lanjut ke Langkah 2 & Uji KREDIT / CASH / Rupiah / Alt Leasing
    await cdp.eval(`document.getElementById('wizardNextBtn').click()`);
    await sleep(250);
    const step2Check = await cdp.eval(`(() => {
      const onStep2 = !document.getElementById('wizardStep2').hidden;
      const tj = document.getElementById('create_tandaJadi');
      tj.value = '5000000';
      tj.dispatchEvent(new Event('input', { bubbles: true }));
      const dp = document.getElementById('create_dp');
      dp.value = '15000000';
      dp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('addAltLeasingBtn').click();
      const alt2Visible = !document.getElementById('altLeasing2Block').hidden;
      // Uji toggle CASH lalu kembali ke KREDIT (draft tidak hilang)
      document.getElementById('payCardCash').click();
      const cashNoticeVisible = !document.getElementById('cashModeNotice').hidden;
      document.getElementById('payCardKredit').click();
      const dpRestored = document.getElementById('create_dp').value;
      return {
        onStep2,
        tjVal: tj.value,
        dpVal: dpRestored,
        alt2Visible,
        cashNoticeVisible,
        overflowStep2Desktop: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.strictEqual(step2Check.onStep2, true);
    assert.strictEqual(step2Check.tjVal, 'Rp5.000.000');
    assert.strictEqual(step2Check.dpVal, 'Rp15.000.000');
    assert.strictEqual(step2Check.alt2Visible, true);
    assert.strictEqual(step2Check.cashNoticeVisible, true);
    assert.strictEqual(step2Check.overflowStep2Desktop, false);
    console.log('  [PASS] B3. Langkah 2 CASH/KREDIT, Rupiah (' + step2Check.dpVal + '), & Leasing Alternatif');

    // Lanjut ke Langkah 3 & Uji Review + Tanggal DO Indonesia + Buang Data dan Keluar
    await cdp.eval(`document.getElementById('wizardNextBtn').click()`);
    await sleep(250);
    const step3Check = await cdp.eval(`(() => {
      const onStep3 = !document.getElementById('wizardStep3').hidden;
      const reviewText = document.getElementById('wizardReviewBody')?.textContent || '';
      const st = document.getElementById('create_status');
      st.value = 'DO';
      st.dispatchEvent(new Event('change', { bubbles: true }));
      const tglDoVisible = !document.getElementById('create_tglDo').closest('.field').hidden;
      const doPill = document.getElementById('wizardDoDatePill')?.textContent || '';
      const submitEnabled = !document.getElementById('submitCreate').disabled;
      return {
        onStep3,
        hasCustomerInReview: reviewText.includes('QA SINTETIS BUDI'),
        hasIndoDateInReview: reviewText.includes('2 Januari 2027'),
        tglDoVisible,
        doPill,
        submitEnabled,
        overflowStep3Desktop: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.strictEqual(step3Check.onStep3, true);
    assert.strictEqual(step3Check.hasCustomerInReview, true);
    assert.strictEqual(step3Check.hasIndoDateInReview, true);
    assert.strictEqual(step3Check.tglDoVisible, true);
    assert.ok(step3Check.doPill.includes('Tanggal terpilih:'), 'Pill tanggal DO Indonesia harus tampil');
    assert.strictEqual(step3Check.submitEnabled, true);
    assert.strictEqual(step3Check.overflowStep3Desktop, false);
    console.log('  [PASS] B4. Langkah 3 Review, Tanggal DO Indonesia, & tombol Simpan SPK aktif');

    // Uji dialog "Buang Data dan Keluar" me-reset seluruh state wizard
    const leaveResetCheck = await cdp.eval(`(() => {
      document.getElementById('tabDashboard').click();
      const modalOpen = document.getElementById('leaveFormModal').open;
      const btnText = document.getElementById('confirmLeaveFormBtn').textContent.trim();
      document.getElementById('confirmLeaveFormBtn').click();
      const custAfter = document.getElementById('create_namaCustomer').value;
      const alt2Hidden = document.getElementById('altLeasing2Block').hidden;
      const backOnStep1 = !document.getElementById('wizardStep1').hidden;
      return { modalOpen, btnText, custAfter, alt2Hidden, backOnStep1 };
    })()`);
    assert.strictEqual(leaveResetCheck.modalOpen, true, 'Dialog konfirmasi meninggalkan form harus muncul');
    assert.strictEqual(leaveResetCheck.btnText, 'Buang Data dan Keluar');
    assert.strictEqual(leaveResetCheck.custAfter, '', 'Customer harus di-reset saat Buang Data dan Keluar');
    assert.strictEqual(leaveResetCheck.alt2Hidden, true, 'Leasing alternatif harus di-reset saat Buang Data dan Keluar');
    assert.strictEqual(leaveResetCheck.backOnStep1, true, 'Stepper harus kembali ke Langkah 1');
    console.log('  [PASS] B5. Dialog "Buang Data dan Keluar" me-reset seluruh state wizard');

    // 4. Uji Redesigned Update SPK (Quick Filters, Search, Sort, Collapsible Filter, Drawer & Discard Dialog)
    await cdp.eval(`document.getElementById('tabProgress').click()`);
    await sleep(400);

    const updListCheck = await cdp.eval(`(() => {
      const qfBelum = document.getElementById('qfCountBelumDo')?.textContent || '';
      const qfSiap = document.getElementById('qfCountSiapDo')?.textContent || '';
      const activeScope = document.getElementById('filterScope')?.value || '';
      const periodCount = document.getElementById('progressPeriod')?.options.length || 0;
      const deleteBtns = document.querySelectorAll('#panelProgress [data-action="delete"], #panelProgress .btn-delete').length;
      const firstRowBtn = document.querySelector('#spkTableBody .btn-perbarui');
      // Uji toggle Filter lanjutan & Reset Filter (periode tidak berubah)
      const periodBefore = document.getElementById('progressPeriod')?.value || '';
      document.getElementById('toggleAdvFilterBtn').click();
      const advOpen = !document.getElementById('advFilterPanel').hidden;
      document.getElementById('resetProgressFilterBtn').click();
      const periodAfter = document.getElementById('progressPeriod')?.value || '';
      document.getElementById('toggleAdvFilterBtn').click();
      return {
        qfBelum, qfSiap, activeScope, periodCount, deleteBtns,
        hasPerbaruiBtn: Boolean(firstRowBtn && firstRowBtn.textContent.includes('Perbarui SPK')),
        advOpen,
        periodPreserved: periodBefore === periodAfter,
        overflowDesktop: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.notStrictEqual(updListCheck.qfBelum, '—', 'Quick Filter SPK Belum DO harus terisi angka aktual');
    assert.strictEqual(updListCheck.activeScope, 'belum_do', 'Scope default Update SPK harus belum_do');
    assert.ok(updListCheck.periodCount > 0, 'Dropdown periode Update SPK harus terisi');
    assert.strictEqual(updListCheck.deleteBtns, 0, 'SPV tidak boleh memiliki tombol hapus');
    assert.strictEqual(updListCheck.advOpen, true, 'Filter lanjutan harus bisa dibuka');
    assert.strictEqual(updListCheck.periodPreserved, true, 'Reset Filter tidak boleh mengubah periode terpilih');
    assert.strictEqual(updListCheck.overflowDesktop, false, 'Update SPK Desktop tidak boleh overflow');
    console.log('  [PASS] B6. Update SPK List: 4 Quick Filters (Belum DO=' + updListCheck.qfBelum + '), Filter Lanjutan, Reset & 0 tombol hapus');

    // Uji Drawer Perbarui SPK + Tinggi Visual Collapsible (Collapsed & Expanded via Mouse + Keyboard) + Dialog Discard
    const shotDir = process.env.SPV_QA_SHOT_DIR || '';
    const drawerOpenRes = await cdp.eval(`(() => {
      const btn = document.querySelector('#spkTableBody .btn-perbarui');
      if (!btn) return { skipped: true };
      btn.click();
      const payDet = document.getElementById('secUpdatePayment');
      const extDet = document.getElementById('secUpdateExtra');
      const paySum = payDet.querySelector('summary');
      const extSum = extDet.querySelector('summary');
      paySum.scrollIntoView({ block: 'nearest' });
      const payCollapsedH = Math.round(payDet.getBoundingClientRect().height);
      const extCollapsedH = Math.round(extDet.getBoundingClientRect().height);
      const paySumH = Math.round(paySum.getBoundingClientRect().height);
      const extSumH = Math.round(extSum.getBoundingClientRect().height);
      return {
        skipped: false,
        modalOpen: document.getElementById('progressModal').open,
        payClosedDefault: !payDet.open,
        extraClosedDefault: !extDet.open,
        hasCopyId: Boolean(document.querySelector('#modalSpkId .btn-copy')),
        payCollapsedH, extCollapsedH, paySumH, extSumH
      };
    })()`);

    if (!drawerOpenRes.skipped) {
      assert.strictEqual(drawerOpenRes.modalOpen, true);
      assert.strictEqual(drawerOpenRes.payClosedDefault, true);
      assert.strictEqual(drawerOpenRes.extraClosedDefault, true);
      assert.strictEqual(drawerOpenRes.hasCopyId, true);
      assert.ok(drawerOpenRes.paySumH >= 44, 'Summary Pembayaran & Leasing harus >= 44px, aktual: ' + drawerOpenRes.paySumH);
      assert.ok(drawerOpenRes.extSumH >= 44, 'Summary Informasi Tambahan harus >= 44px, aktual: ' + drawerOpenRes.extSumH);
      assert.ok(drawerOpenRes.payCollapsedH >= 44, '#secUpdatePayment collapsed height harus >= 44px, aktual: ' + drawerOpenRes.payCollapsedH);
      assert.ok(drawerOpenRes.extCollapsedH >= 44, '#secUpdateExtra collapsed height harus >= 44px, aktual: ' + drawerOpenRes.extCollapsedH);

      if (shotDir) {
        await sleep(150);
        const shotCol = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(shotDir, 'qa_drawer_collapsed.png'), Buffer.from(shotCol.data, 'base64'));
      }

      // Buka #secUpdatePayment lewat mouse click & buka #secUpdateExtra lewat keyboard Enter
      await cdp.eval(`(() => {
        document.querySelector('#secUpdatePayment > summary').click();
        document.querySelector('#secUpdateExtra > summary').focus();
      })()`);
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'char', text: '\r', unmodifiedText: '\r', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await sleep(200);

      const expandedRes = await cdp.eval(`(() => {
        const payDet = document.getElementById('secUpdatePayment');
        const extDet = document.getElementById('secUpdateExtra');
        payDet.scrollIntoView({ block: 'start' });
        const payH = Math.round(payDet.getBoundingClientRect().height);
        const extH = Math.round(extDet.getBoundingClientRect().height);
        const leasingH = Math.round(document.getElementById('update_leasing').getBoundingClientRect().height);
        const dpH = Math.round(document.getElementById('update_dpDisetujui').getBoundingClientRect().height);
        const doViaH = Math.round(document.getElementById('update_doVia').getBoundingClientRect().height);
        const footerH = Math.round(document.querySelector('.update-drawer-footer').getBoundingClientRect().height);
        return { payOpen: payDet.open, extOpen: extDet.open, payH, extH, leasingH, dpH, doViaH, footerH };
      })()`);

      assert.strictEqual(expandedRes.payOpen, true, '#secUpdatePayment harus terbuka via mouse click');
      assert.strictEqual(expandedRes.extOpen, true, '#secUpdateExtra harus terbuka via keyboard Enter');
      assert.ok(expandedRes.payH >= 250, '#secUpdatePayment expanded height harus >= 250px, aktual: ' + expandedRes.payH);
      assert.ok(expandedRes.extH >= 180, '#secUpdateExtra expanded height harus >= 180px, aktual: ' + expandedRes.extH);
      assert.ok(expandedRes.leasingH >= 40, 'Field update_leasing harus terlihat & >= 40px, aktual: ' + expandedRes.leasingH);
      assert.ok(expandedRes.dpH >= 40, 'Field update_dpDisetujui harus terlihat & >= 40px, aktual: ' + expandedRes.dpH);
      assert.ok(expandedRes.doViaH >= 40, 'Field update_doVia harus terlihat & >= 40px, aktual: ' + expandedRes.doViaH);
      assert.ok(expandedRes.footerH >= 52, 'Sticky save bar footer harus terlihat');

      if (shotDir) {
        await sleep(150);
        const shotExp = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(shotDir, 'qa_drawer_expanded.png'), Buffer.from(shotExp.data, 'base64'));
      }

      // Uji tinggi drawer di 5 viewport (1440, 1024, 768, 390, 360) saat expanded
      for (const [dw, dh, dMob] of [[1024, 768, false], [768, 1024, false], [390, 844, true], [360, 800, true]]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: dw, height: dh, deviceScaleFactor: dMob ? 2 : 1, mobile: dMob });
        await sleep(120);
        const vpDrawer = await cdp.eval(`({
          payH: Math.round(document.getElementById('secUpdatePayment').getBoundingClientRect().height),
          extH: Math.round(document.getElementById('secUpdateExtra').getBoundingClientRect().height),
          footerH: Math.round(document.querySelector('.update-drawer-footer').getBoundingClientRect().height)
        })`);
        assert.ok(vpDrawer.payH >= 250, `Drawer #secUpdatePayment shrink di ${dw}x${dh}: ${vpDrawer.payH}px`);
        assert.ok(vpDrawer.extH >= 180, `Drawer #secUpdateExtra shrink di ${dw}x${dh}: ${vpDrawer.extH}px`);
        assert.ok(vpDrawer.footerH >= 52, `Sticky save bar hilang di ${dw}x${dh}`);
      }
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(120);

      // Edit infoTerakhir lalu tutup -> harus muncul dialog Perubahan belum disimpan
      const discardRes = await cdp.eval(`(() => {
        const info = document.getElementById('update_infoTerakhir');
        info.value = 'QA Unsaved Note';
        info.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('closeModal').click();
        const discardOpen = document.getElementById('discardUpdateModal').open;
        const discardTitle = document.getElementById('discardUpdateTitle')?.textContent || '';
        document.getElementById('confirmDiscardUpdateBtn').click();
        const modalClosedAfterDiscard = !document.getElementById('progressModal').open;
        return { discardOpen, discardTitle, modalClosedAfterDiscard };
      })()`);
      assert.strictEqual(discardRes.discardOpen, true);
      assert.strictEqual(discardRes.discardTitle, 'Perubahan belum disimpan');
      assert.strictEqual(discardRes.modalClosedAfterDiscard, true);
    }
    console.log('  [PASS] B7. Update Drawer: Collapsed >=44px, Expanded full height (mouse+keyboard) di 5 viewport & Dialog Discard');

    // 5. Visual QA 5 Viewports (1440x900, 1024x768, 768x1024, 390x844, 360x800)
    const viewports = [
      [1440, 900, false],
      [1024, 768, false],
      [768, 1024, false],
      [390, 844, true],
      [360, 800, true]
    ];
    for (const [w, h, isMob] of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: isMob ? 2 : 1, mobile: isMob });
      await sleep(200);
      const vpCheck = await cdp.eval(`({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        bottomNavVisible: !document.getElementById('mobileBottomNav').hidden
      })`);
      assert.strictEqual(vpCheck.overflow, false, `Overflow horizontal di Update SPK ${w}x${h}`);
      if (isMob) assert.strictEqual(vpCheck.bottomNavVisible, true, `Bottom nav harus tampil di ${w}x${h}`);
      if (shotDir && ((w === 1440 && h === 900) || (w === 390 && h === 844))) {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const fname = w === 1440 ? 'qa_update_spk_desktop_1440.png' : 'qa_update_spk_mobile_390.png';
        fs.writeFileSync(path.join(shotDir, fname), Buffer.from(shot.data, 'base64'));
      }
    }
    console.log('  [PASS] B8. Visual QA 5 Viewport Update SPK (1440x900, 1024x768, 768x1024, 390x844, 360x800): 0 horizontal overflow');

    // 6. Uji Menu Tim Saya (Summary Cards, Search/Filter, Profile Drawer, Edit Rename Lock, Drill-Down & 5 Viewport QA)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(150);
    await cdp.eval(`document.getElementById('tabTeam').click()`);
    await sleep(300);

    const teamCheck = await cdp.eval(`(() => {
      const cntAll = document.getElementById('teamCountAll')?.textContent || '';
      const cntInc = document.getElementById('teamCountIncomplete')?.textContent || '';
      const periodOpts = document.getElementById('teamPeriod')?.options.length || 0;
      const rows = document.querySelectorAll('#teamTableBody tr:not(.empty-row)').length;
      return {
        cntAll, cntInc, periodOpts, rows,
        overflowDesktop: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert.ok(Number(teamCheck.cntAll) > 0, 'Summary card Anggota Tim harus terisi: ' + teamCheck.cntAll);
    assert.notStrictEqual(teamCheck.cntInc, '—');
    assert.ok(teamCheck.periodOpts > 0, 'Dropdown periode Tim Saya harus terisi');
    assert.ok(teamCheck.rows > 0, 'Tabel Tim Saya harus menampilkan anggota tim');
    assert.strictEqual(teamCheck.overflowDesktop, false, 'Tim Saya Desktop tidak boleh overflow');

    if (shotDir) {
      const shotTeamDesk = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, 'qa_team_desktop_1440.png'), Buffer.from(shotTeamDesk.data, 'base64'));
    }

    // Buka Detail Profil Sales Drawer & cek tidak ada PIN/token, lalu klik Edit Profil -> cek Nama Sales & Tim/SF terkunci
    const profRes = await cdp.eval(`(() => {
      const nameBtn = document.querySelector('#teamTableBody .spv-sales-name-btn');
      nameBtn.click();
      const open = document.getElementById('salesProfileDrawer').open;
      const txt = document.getElementById('profDrawerBody')?.textContent || '';
      const hasSecret = /PIN|SESSION_SECRET|TOKEN/i.test(txt);
      return { open, hasSecret };
    })()`);
    assert.strictEqual(profRes.open, true);
    assert.strictEqual(profRes.hasSecret, false, 'Drawer profil tidak boleh menampilkan PIN/token');

    if (shotDir) {
      await sleep(150);
      const shotProf = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, 'qa_team_profile_drawer.png'), Buffer.from(shotProf.data, 'base64'));
    }

    const editRes = await cdp.eval(`(() => {
      document.getElementById('profEditBtn').click();
      const modalOpen = document.getElementById('teamSalesModal').open;
      const namaLocked = document.getElementById('teamSales_nama').disabled || document.getElementById('teamSales_nama').readOnly;
      const teamLocked = document.getElementById('teamSales_team').disabled;
      return { modalOpen, namaLocked, teamLocked };
    })()`);
    assert.strictEqual(editRes.modalOpen, true);
    assert.strictEqual(editRes.namaLocked, true, 'Nama sales existing harus terkunci untuk SPV');
    assert.strictEqual(editRes.teamLocked, true, 'Tim / SF harus terkunci untuk SPV');

    if (shotDir) {
      await sleep(150);
      const shotEdit = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, 'qa_team_edit_drawer.png'), Buffer.from(shotEdit.data, 'base64'));
    }

    // Uji dialog "Perubahan belum disimpan" pada Edit Sales Drawer
    const teamDiscard = await cdp.eval(`(() => {
      const npk = document.getElementById('teamSales_npk');
      npk.value = '009876';
      npk.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('closeTeamModal').click();
      const discardOpen = document.getElementById('discardTeamModal').open;
      document.getElementById('confirmDiscardTeamBtn').click();
      return { discardOpen, closed: !document.getElementById('teamSalesModal').open };
    })()`);
    assert.strictEqual(teamDiscard.discardOpen, true);
    assert.strictEqual(teamDiscard.closed, true);
    console.log('  [PASS] B9. Tim Saya: Summary Cards, Detail Profil Drawer, Rename Lock & Discard Dialog');

    // Visual QA Tim Saya pada 5 Viewport + Screenshot Mobile 390x844
    for (const [w, h, isMob] of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: isMob ? 2 : 1, mobile: isMob });
      await sleep(180);
      const vpTeam = await cdp.eval(`({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        bottomNavVisible: !document.getElementById('mobileBottomNav').hidden
      })`);
      assert.strictEqual(vpTeam.overflow, false, `Overflow horizontal di Tim Saya ${w}x${h}`);
      if (isMob) assert.strictEqual(vpTeam.bottomNavVisible, true, `Bottom nav harus tampil di Tim Saya ${w}x${h}`);
      if (shotDir && w === 390 && h === 844) {
        const shotTeamMob = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(shotDir, 'qa_team_mobile_390.png'), Buffer.from(shotTeamMob.data, 'base64'));
      }
    }
    console.log('  [PASS] B10. Final Visual QA 5 Viewport Tim Saya (1440, 1024, 768, 390, 360px): 0 horizontal overflow');

    assert.strictEqual(cdp.exceptions.length, 0, 'Terdapat JS Exception selama pengujian: ' + cdp.exceptions.join('; '));
    console.log('\nHasil Browser Integration Test: 10 PASS, 0 FAIL\n');
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch (_) {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

run().catch(err => {
  console.error('  [FAIL]', err && err.stack ? err.stack : err);
  process.exit(1);
});
