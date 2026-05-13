const API = 'http://127.0.0.1:5000/api';

// ─── Toast ──────────────────────────────────────────────────────────────────
const toastContainer = document.createElement('div');
toastContainer.className = 'toast-container';
document.body.appendChild(toastContainer);

function toast(msg, type = 'info', duration = 3500) {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  t.innerHTML = `<span>${icons[type] || 'ℹ'}</span><span>${msg}</span>`;
  toastContainer.appendChild(t);
  setTimeout(() => t.remove(), duration);
}

// ─── Check yt-dlp ───────────────────────────────────────────────────────────
async function checkYtDlp() {
  try {
    const res = await fetch(`${API}/check-yt-dlp`);
    const data = await res.json();
    const badge = document.getElementById('ytdlpBadge');
    const dot = badge.querySelector('.badge-dot');
    const status = document.getElementById('ytdlpStatus');
    const ver = document.getElementById('ytdlpVersion');
    if (data.installed) {
      dot.classList.add('online');
      status.textContent = `yt-dlp ${data.version}`;
      if (ver) ver.textContent = `yt-dlp v${data.version}`;
    } else {
      dot.classList.add('error');
      status.textContent = 'yt-dlp not found';
      toast('yt-dlp is not installed. Run: pip install yt-dlp', 'error', 7000);
    }
  } catch (e) {
    const dot = document.querySelector('.badge-dot');
    dot.classList.add('error');
    document.getElementById('ytdlpStatus').textContent = 'Server offline';
    toast('Backend server not running. Start app.py first!', 'error', 7000);
  }
}

// ─── Paste Button ───────────────────────────────────────────────────────────
document.getElementById('pasteBtn').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    document.getElementById('urlInput').value = text;
    toast('Pasted from clipboard!', 'success');
  } catch {
    toast('Clipboard access denied. Please paste manually.', 'error');
  }
});

// ─── File Drop Zone ─────────────────────────────────────────────────────────
const dropZone = document.getElementById('dropZone');
const cookiesFile = document.getElementById('cookiesFile');
let cookiesFilePath = null;
let cookiesFileBlob = null;

dropZone.addEventListener('click', () => cookiesFile.click());
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) handleCookiesFile(file);
});
cookiesFile.addEventListener('change', () => {
  if (cookiesFile.files[0]) handleCookiesFile(cookiesFile.files[0]);
});

function handleCookiesFile(file) {
  cookiesFileBlob = file;
  dropZone.classList.add('has-file');
  document.getElementById('dropText').innerHTML = `✓ <strong>${file.name}</strong> (${formatBytes(file.size)}) — <span class="link-style">Change</span>`;
  toast('Cookies file loaded!', 'success');
}

// ─── Active Jobs ─────────────────────────────────────────────────────────────
const activeJobs = new Map();
let pollInterval = null;

function startPolling() {
  if (pollInterval) return;
  pollInterval = setInterval(pollJobs, 1200);
}

function stopPolling() {
  clearInterval(pollInterval);
  pollInterval = null;
}

async function pollJobs() {
  if (activeJobs.size === 0) { stopPolling(); return; }
  for (const [jobId] of activeJobs) {
    try {
      const res = await fetch(`${API}/status/${jobId}`);
      const data = await res.json();
      updateJobCard(jobId, data);
      if (data.status === 'done' || data.status === 'error' || data.status === 'cancelled') {
        activeJobs.delete(jobId);
        if (data.status === 'done') {
          toast('Download complete! 🎉', 'success');
          loadFiles();
        } else if (data.status === 'error') {
          toast(`Download failed: ${data.error || 'Unknown error'}`, 'error');
        }
      }
    } catch (e) {}
  }
  if (activeJobs.size === 0) stopPolling();
}

function createJobCard(jobId, url) {
  const el = document.createElement('div');
  el.className = 'job-card';
  el.id = `job-${jobId}`;
  el.innerHTML = `
    <div class="job-header">
      <div class="job-url">${url}</div>
      <span class="job-status-badge status-queued" id="badge-${jobId}">Queued</span>
    </div>
    <div class="progress-wrap">
      <div class="progress-label">
        <span id="progText-${jobId}">Initializing...</span>
        <span id="progPct-${jobId}">0%</span>
      </div>
      <div class="progress-bar"><div class="progress-fill" id="fill-${jobId}" style="width:0%"></div></div>
    </div>
    <div class="log-output" id="log-${jobId}">Waiting for output...</div>
    <button class="cancel-btn" id="cancel-${jobId}" onclick="cancelJob('${jobId}')">✕ Cancel</button>
  `;
  document.getElementById('jobsList').prepend(el);
  document.getElementById('jobsSection').style.display = 'block';
}

function updateJobCard(jobId, data) {
  const badge = document.getElementById(`badge-${jobId}`);
  const fill = document.getElementById(`fill-${jobId}`);
  const pct = document.getElementById(`progPct-${jobId}`);
  const progText = document.getElementById(`progText-${jobId}`);
  const logEl = document.getElementById(`log-${jobId}`);
  const cancelBtn = document.getElementById(`cancel-${jobId}`);

  if (!badge) return;

  // Status badge
  badge.className = `job-status-badge status-${data.status}`;
  badge.textContent = data.status.charAt(0).toUpperCase() + data.status.slice(1);

  // Progress
  if (fill) fill.style.width = `${data.progress}%`;
  if (pct) pct.textContent = `${Math.round(data.progress)}%`;
  if (progText) progText.textContent = data.current_title || getStatusText(data.status);

  // Logs
  if (logEl && data.logs && data.logs.length > 0) {
    logEl.innerHTML = data.logs.map(line => {
      let cls = '';
      if (line.includes('[download]')) cls = 'info';
      else if (line.includes('ERROR') || line.includes('error')) cls = 'error';
      else if (line.includes('Merging') || line.includes('Destination')) cls = 'success';
      return `<span class="log-line ${cls}">${escapeHtml(line)}</span>`;
    }).join('\n');
    logEl.scrollTop = logEl.scrollHeight;
  }

  if (data.status !== 'running' && data.status !== 'queued') {
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (data.status === 'done') {
      fill.style.background = 'linear-gradient(90deg, #00e5a0, #00C6FF)';
    }
  }
}

function getStatusText(status) {
  const map = { queued: 'Queued, starting soon...', running: 'Downloading...', done: 'Completed!', error: 'Failed', cancelled: 'Cancelled' };
  return map[status] || status;
}

async function cancelJob(jobId) {
  await fetch(`${API}/cancel/${jobId}`, { method: 'POST' });
  activeJobs.delete(jobId);
  updateJobCard(jobId, { status: 'cancelled', progress: 0, logs: [] });
  toast('Download cancelled.', 'info');
}

// ─── Start Download ──────────────────────────────────────────────────────────
document.getElementById('downloadBtn').addEventListener('click', startDownload);
document.getElementById('urlInput').addEventListener('keydown', e => { if (e.key === 'Enter') startDownload(); });

async function startDownload() {
  const url = document.getElementById('urlInput').value.trim();
  if (!url) { toast('Please enter a Skillshare URL!', 'error'); return; }
  if (!url.includes('skillshare.com')) {
    toast('URL should be from skillshare.com', 'error'); return;
  }

  const browser = document.getElementById('browserSelect').value;
  const format = document.getElementById('formatSelect').value;

  const btn = document.getElementById('downloadBtn');
  btn.disabled = true;
  document.getElementById('downloadBtnText').textContent = 'Starting...';
  btn.querySelector('svg').outerHTML = '<span class="spinner"></span>';

  try {
    let body = { url, browser, format };

    // If cookies file was uploaded, we need to send it
    if (cookiesFileBlob) {
      // Read file content and send as base64 or text
      const text = await cookiesFileBlob.text();
      body.cookies_content = text;
    }

    const res = await fetch(`${API}/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();

    if (data.error) {
      toast(data.error, 'error');
    } else {
      activeJobs.set(data.job_id, true);
      createJobCard(data.job_id, url);
      startPolling();
      toast('Download started! 🚀', 'success');
      document.getElementById('urlInput').value = '';
    }
  } catch (e) {
    toast('Failed to connect to server. Is app.py running?', 'error');
  }

  btn.disabled = false;
  btn.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
      <polyline points="7 10 12 15 17 10"/>
      <line x1="12" y1="15" x2="12" y2="3"/>
    </svg>
    <span id="downloadBtnText">Start Download</span>
  `;
}

// ─── File List ───────────────────────────────────────────────────────────────
async function loadFiles() {
  try {
    const res = await fetch(`${API}/downloads`);
    const files = await res.json();
    const el = document.getElementById('filesList');
    if (files.length === 0) {
      el.innerHTML = `<div class="empty-state">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
        </svg>
        <p>No downloads yet</p></div>`;
      return;
    }
    const extIcons = { mp4: '🎬', mkv: '🎬', webm: '🎬', mp3: '🎵', m4a: '🎵' };
    el.innerHTML = files.map(f => {
      const ext = f.name.split('.').pop().toLowerCase();
      const icon = extIcons[ext] || '📄';
      return `<div class="file-item">
        <div class="file-icon">${icon}</div>
        <div class="file-info">
          <div class="file-name" title="${f.path}">${f.name}</div>
          <div class="file-meta">${f.path.includes('/') ? f.path.split('/')[0] + ' · ' : ''}${formatBytes(f.size)} · ${timeAgo(f.modified)}</div>
        </div>
      </div>`;
    }).join('');
  } catch (e) {}
}

document.getElementById('refreshFiles').addEventListener('click', () => {
  loadFiles();
  toast('Refreshed!', 'info');
});

// ─── Helpers ─────────────────────────────────────────────────────────────────
function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function timeAgo(ts) {
  const diff = Date.now() / 1000 - ts;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  return `${Math.round(diff / 86400)}d ago`;
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ─── Init ─────────────────────────────────────────────────────────────────────
checkYtDlp();
loadFiles();
