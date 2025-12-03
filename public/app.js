// Frontend JS (same UX + AI integration)
const api = (path, opts) => fetch(path, opts).then(r => {
  if (!r.ok) return r.json().then(e=>{ throw e; });
  return r.json();
});

const reportsEl = document.getElementById('reports');
const reportForm = document.getElementById('reportForm');
const aiSuggestBtn = document.getElementById('aiSuggestBtn');
const aiArea = document.getElementById('aiArea');
const modal = document.getElementById('modal');
const modalContent = document.getElementById('modalContent');
const closeModal = document.getElementById('closeModal');

async function loadReports() {
  reportsEl.innerHTML = 'Loading...';
  try {
    const reports = await api('/api/reports');
    reportsEl.innerHTML = '';
    if (reports.length === 0) reportsEl.innerHTML = '<i>No reports yet — be the first.</i>';
    reports.forEach(r => {
      const card = document.createElement('article');
      card.className = 'report-card';
      card.innerHTML = `<h3>${escapeHtml(r.title)}</h3><div class="meta">${escapeHtml(r.reporter)} • ${escapeHtml(r.location||'unknown')} • ${new Date(r.createdAt).toLocaleString()}</div><p>${escapeHtml(shorten(r.description,140))}</p><div style="margin-top:8px"><button class="btn" data-id="${r.id}">View & Suggest</button></div>`;
      card.querySelector('button').addEventListener('click', ()=>openReport(r.id));
      reportsEl.appendChild(card);
    });
  } catch (e) {
    reportsEl.innerHTML = '<span style="color:#c00">Failed to load reports</span>';
  }
}

reportForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('title').value.trim();
  const description = document.getElementById('description').value.trim();
  const location = document.getElementById('location').value.trim();
  const reporter = document.getElementById('reporter').value.trim();
  const anonymous = document.getElementById('anonymous').checked;
  if (!title || !description) return alert('Title and description are required');
  const body = { title, description, location, reporter: anonymous ? 'anonymous' : (reporter || 'anonymous') };
  try {
    await api('/api/reports', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) });
    reportForm.reset();
    aiArea.classList.add('hidden');
    loadReports();
  } catch (err) {
    alert(err.error || 'Failed to submit');
  }
});

aiSuggestBtn.addEventListener('click', async () => {
  const title = document.getElementById('title').value.trim();
  const description = document.getElementById('description').value.trim();
  if (!description) return alert('Provide description for AI suggestions');
  aiArea.classList.remove('hidden');
  aiArea.innerHTML = '<em>Generating suggestions…</em>';
  try {
    const res = await api('/api/ai-suggest', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ title, description }) });
    aiArea.innerHTML = '<h4>AI suggestions</h4>';
    res.suggestions.forEach(s => {
      const d = document.createElement('div');
      d.className = 'sug';
      d.innerHTML = `<div><strong>${escapeHtml(s.text)}</strong></div><div style="font-size:12px;color:#666;margin-top:6px">${escapeHtml(s.rationale)}</div><div style="margin-top:8px"><button class="btn" data-action="use">Use this suggestion</button></div>`;
      d.querySelector('button').addEventListener('click', ()=>useSuggestion(s.text));
      aiArea.appendChild(d);
    });
  } catch (err) {
    aiArea.innerHTML = '<span style="color:#c00">Failed to generate suggestions</span>';
  }
});

function useSuggestion(text){
  if (currentReportId) {
    const author = prompt('Your name (optional)');
    api('/api/reports/' + currentReportId + '/suggestions', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text, author }) })
      .then(()=>openReport(currentReportId))
      .catch(e=>alert(e.error || 'Failed to save suggestion'));
  } else {
    alert('Open a report first to add a suggestion.');
  }
}

let currentReportId = null;

async function openReport(id) {
  modal.classList.remove('hidden');
  modalContent.innerHTML = '<em>Loading report…</em>';
  try {
    const data = await api('/api/reports/' + id);
    currentReportId = data.id;
    renderModal(data);
  } catch (e) {
    modalContent.innerHTML = '<div style="color:#c00">Failed to load report</div>';
  }
}

function renderModal(data){
  modalContent.innerHTML = '';
  const title = document.createElement('h2');
  title.id = 'modalTitle';
  title.innerText = data.title;
  const meta = document.createElement('div'); meta.className='meta'; meta.innerText = `${data.reporter} • ${data.location || 'unknown'} • ${new Date(data.createdAt).toLocaleString()}`;
  const desc = document.createElement('p'); desc.innerText = data.description;
  modalContent.appendChild(title); modalContent.appendChild(meta); modalContent.appendChild(desc);

  const sugForm = document.createElement('form');
  sugForm.innerHTML = '<h3>Suggest a solution</h3><textarea id="sugText" placeholder="Describe a practical solution" required></textarea><input id="sugAuthor" placeholder="Your name (optional)"/><div style="margin-top:8px"><button class="btn primary" type="submit">Submit suggestion</button> <button id="aiForReport" class="btn ghost" type="button">AI suggest</button></div>';
  sugForm.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const text = sugForm.querySelector('#sugText').value.trim();
    const author = sugForm.querySelector('#sugAuthor').value.trim();
    if (!text) return alert('Suggestion required');
    await api('/api/reports/' + data.id + '/suggestions', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text, author }) });
    const d = await api('/api/reports/' + data.id);
    renderModal(d);
  });
  modalContent.appendChild(sugForm);

  const aiBtn = sugForm.querySelector('#aiForReport');
  aiBtn.addEventListener('click', async ()=>{
    aiBtn.disabled = true; aiBtn.innerText = 'Generating…';
    try {
      const res = await api('/api/ai-suggest', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ title: data.title, description: data.description }) });
      if (res.suggestions && res.suggestions.length>0) {
        sugForm.querySelector('#sugText').value = res.suggestions[0].text;
      } else {
        alert('No suggestions generated');
      }
    } catch (e) {
      alert(e.error || 'AI failed');
    }
    aiBtn.disabled = false; aiBtn.innerText = 'AI suggest';
  });

const sugList = document.createElement('div');
sugList.innerHTML = '<h3>Suggestions</h3>';
if (!data.suggestions || data.suggestions.length===0) {
  sugList.innerHTML += '<i>No suggestions yet — add one.</i>';
} else {
  data.suggestions.forEach(s => {
    const sdiv = document.createElement('div');
    sdiv.className = 'sug';
    sdiv.innerHTML = `<div><strong>${escapeHtml(s.author)}</strong> • ${new Date(s.createdAt).toLocaleString()}</div><div style="margin-top:6px">${escapeHtml(s.text)}</div><div style="margin-top:6px">Votes: <span class="votes">${s.votes}</span> <button class="btn" data-vote="1">▲</button> <button class="btn" data-vote="-1">▼</button></div>`;
    sdiv.querySelector('[data-vote="1"]').addEventListener('click', async ()=>{ await vote(s.id,1); const d = await api('/api/reports/' + data.id); renderModal(d); });
    sdiv.querySelector('[data-vote="-1"]').addEventListener('click', async ()=>{ await vote(s.id,-1); const d = await api('/api/reports/' + data.id); renderModal(d); });
    sugList.appendChild(sdiv);
  });
}
modalContent.appendChild(sugList);
}

async function vote(id, delta){
  await api('/api/suggestions/' + id + '/vote', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ delta }) });
}

closeModal.addEventListener('click', ()=>{ modal.classList.add('hidden'); modalContent.innerHTML=''; currentReportId = null; });

function escapeHtml(str){ if(!str) return ''; return String(str).replace(/[&<>"']/g, s=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[s])); }
function shorten(s,n){ if(!s) return ''; return s.length>n? s.slice(0,n-1)+'…':s; }

loadReports();
