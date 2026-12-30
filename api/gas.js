/**
 * Vercel Serverless Proxy: /api/gas
 *
 * Meneruskan request frontend ke Google Apps Script Web App secara aman
 * menggunakan Vercel Environment Variables (tanpa mengekspos GAS_URL atau API_SECRET ke browser).
 *
 * Environment Variables wajib di Vercel (Project Settings -> Environment Variables):
 *   - GAS_URL    : URL Web App Google Apps Script (https://script.google.com/macros/s/.../exec)
 *   - API_SECRET : Secret key acak yang sama dengan Script Property `API_SECRET` di Apps Script
 */

const ALLOWED_GET_ACTIONS = new Set(['getMaster', 'getSpk', 'getDashboard', 'getLogs', 'exportExcel']);
const ALLOWED_POST_ACTIONS = new Set(['createSpk', 'updateSpk', 'saveMaster', 'saveLog', 'initNewPeriod']);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const gasUrl = (process.env.GAS_URL || '').trim();
  const apiSecret = (process.env.API_SECRET || '').trim();

  if (!gasUrl || !apiSecret) {
    return res.status(503).json({
      ok: false,
      code: 'NOT_CONFIGURED',
      error: 'Backend belum dikonfigurasi. Atur environment variable GAS_URL dan API_SECRET di dashboard Vercel.'
    });
  }

  let targetUrl;
  try {
    targetUrl = new URL(gasUrl);
    if (!['https:', 'http:'].includes(targetUrl.protocol)) {
      throw new Error('Invalid protocol');
    }
  } catch (_) {
    return res.status(500).json({
      ok: false,
      error: 'Konfigurasi GAS_URL di server tidak valid.'
    });
  }

  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method tidak diizinkan.' });
  }

  const controller = new AbortController();
  let timeoutId;

  try {
    let fetchInit;
    let timeoutMs = 28000;

    if (method === 'GET') {
      const query = req.query || {};
      const action = String(query.action || '').trim();
      if (!ALLOWED_GET_ACTIONS.has(action)) {
        return res.status(400).json({ ok: false, error: 'Action GET tidak valid.' });
      }
      if (action === 'exportExcel') timeoutMs = 55000;

      Object.entries(query).forEach(([key, value]) => {
        if (key === 'secret') return; // Abaikan jika ada upaya inject secret dari client
        if (Array.isArray(value)) {
          if (value.length > 0) targetUrl.searchParams.set(key, String(value[0]));
        } else if (value !== undefined && value !== null) {
          targetUrl.searchParams.set(key, String(value));
        }
      });
      targetUrl.searchParams.set('secret', apiSecret);

      fetchInit = {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal
      };
    } else {
      let body = req.body;
      if (typeof body === 'string') {
        try {
          body = JSON.parse(body);
        } catch (_) {
          return res.status(400).json({ ok: false, error: 'Body POST bukan JSON yang valid.' });
        }
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ ok: false, error: 'Body POST tidak valid.' });
      }

      const action = String(body.action || '').trim();
      if (!ALLOWED_POST_ACTIONS.has(action)) {
        return res.status(400).json({ ok: false, error: 'Action POST tidak valid.' });
      }

      const forwardBody = { ...body, secret: apiSecret };
      fetchInit = {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(forwardBody),
        redirect: 'follow',
        signal: controller.signal
      };
    }

    timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const upstream = await fetch(targetUrl.toString(), fetchInit);
    const rawText = await upstream.text();

    let data;
    try {
      data = JSON.parse(rawText);
    } catch (_) {
      return res.status(502).json({
        ok: false,
        error: 'Respons dari Google Apps Script bukan JSON valid. Periksa izin deployment Web App.'
      });
    }

    return res.status(upstream.ok ? 200 : 502).json(data);
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return res.status(504).json({
        ok: false,
        error: 'Waktu koneksi ke Google Apps Script habis. Silakan coba lagi.'
      });
    }
    return res.status(502).json({
      ok: false,
      error: 'Gagal menghubungi backend Google Apps Script.'
    });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};
