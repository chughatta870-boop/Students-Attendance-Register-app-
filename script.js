/* ===================== ATTENDANCE REGISTER PWA ===================== */
/* Data model kept in localStorage under key "attReg_db" */
/* Cloud sync (Firebase Firestore) lets Headmaster view live data on a separate phone */

const DB_KEY = "attReg_db";
const CLOUD_KEY = "attReg_cloud";
const todayStr = () => new Date().toISOString().slice(0,10);
const thisMonthStr = () => new Date().toISOString().slice(0,7);

function defaultDB(){
  return {
    school: { name: "My Government School", incharge: "" },
    classes: [],      // {id, name, incharge}
    students: [],      // {id, classId, regNo, rollNo, name, fatherName}
    attendance: {},    // key "classId|date" -> {studentId:"P"/"A"/"L"}
    ftf: {},           // key "classId|YYYY-MM" -> {studentId:true/false}
    verify: {}         // key "classId|YYYY-MM" -> {verified:bool, date, by}
  };
}

let db = loadDB();

function loadDB(){
  try{
    const raw = localStorage.getItem(DB_KEY);
    if(!raw) return defaultDB();
    const parsed = JSON.parse(raw);
    return Object.assign(defaultDB(), parsed);
  }catch(e){
    return defaultDB();
  }
}

function saveDB(){
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  pushToCloud();
}

function uid(){
  return Date.now().toString(36) + Math.random().toString(36).slice(2,7);
}

function toast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(()=> t.classList.remove('show'), 2200);
}

/* ===================== CLOUD SYNC (Firebase Firestore) ===================== */
/* Lets the Headmaster open the same app on his own phone and see live data.
   Both devices must enter the SAME Firebase config + SAME Sync Code (see Setup page). */

let cloudConfig = loadCloudConfig();
let firestoreDB = null;
let cloudDocRef = null;
let cloudUnsub = null;
let isApplyingRemote = false;
let pushTimer = null;

function loadCloudConfig(){
  try{
    const raw = localStorage.getItem(CLOUD_KEY);
    return raw ? JSON.parse(raw) : null;
  }catch(e){ return null; }
}
function saveCloudConfig(cfg){
  cloudConfig = cfg;
  localStorage.setItem(CLOUD_KEY, JSON.stringify(cfg));
}
function clearCloudConfig(){
  cloudConfig = null;
  localStorage.removeItem(CLOUD_KEY);
  if(cloudUnsub){ cloudUnsub(); cloudUnsub=null; }
  firestoreDB = null; cloudDocRef = null;
  setSyncStatus('notset');
}

function setSyncStatus(state){
  const el = document.getElementById('syncStatus');
  if(!el) return;
  el.classList.remove('connected','offline');
  if(state==='connected'){ el.textContent = '🟢 Cloud Sync: Connected — Headmaster can view live'; el.classList.add('connected'); }
  else if(state==='offline'){ el.textContent = '🟡 Cloud Sync: Set up but Offline / Retrying'; el.classList.add('offline'); }
  else if(state==='syncing'){ el.textContent = '🔵 Cloud Sync: Syncing...'; }
  else { el.textContent = '🔴 Cloud Sync: Not Set Up (data only on this phone)'; }
}

function initCloud(){
  if(typeof firebase === 'undefined'){ setSyncStatus('notset'); return; }
  if(!cloudConfig || !cloudConfig.apiKey || !cloudConfig.projectId || !cloudConfig.syncCode){
    setSyncStatus('notset');
    return;
  }
  try{
    let app;
    const existing = firebase.apps.find(a=> a.name === 'attRegApp');
    if(existing){ app = existing; }
    else { app = firebase.initializeApp(cloudConfig, 'attRegApp'); }
    firestoreDB = firebase.firestore(app);
    cloudDocRef = firestoreDB.collection('schools').doc(cloudConfig.syncCode.trim());

    if(cloudUnsub) cloudUnsub();
    setSyncStatus('syncing');
    cloudUnsub = cloudDocRef.onSnapshot(snap=>{
      if(!snap.exists){
        // nothing in cloud yet -> push our current local data as the starting point
        pushToCloud(true);
        setSyncStatus('connected');
        return;
      }
      const data = snap.data();
      if(!data || !data.payload) return;
      const localJson = JSON.stringify(db);
      if(data.payload === localJson) { setSyncStatus('connected'); return; }
      try{
        const parsed = JSON.parse(data.payload);
        isApplyingRemote = true;
        db = Object.assign(defaultDB(), parsed);
        localStorage.setItem(DB_KEY, JSON.stringify(db));
        isApplyingRemote = false;
        render();
      }catch(e){ isApplyingRemote = false; }
      setSyncStatus('connected');
    }, err=>{
      setSyncStatus('offline');
    });
  }catch(e){
    setSyncStatus('offline');
  }
}

function pushToCloud(immediate){
  if(!cloudDocRef || isApplyingRemote) return;
  clearTimeout(pushTimer);
  const doPush = ()=>{
    cloudDocRef.set({ payload: JSON.stringify(db), updatedAt: new Date().toISOString() })
      .then(()=> setSyncStatus('connected'))
      .catch(()=> setSyncStatus('offline'));
  };
  if(immediate) doPush();
  else pushTimer = setTimeout(doPush, 700);
}

/* ===================== NAVIGATION ===================== */

const sideNav = document.getElementById('sideNav');
const navOverlay = document.getElementById('navOverlay');

document.getElementById('menuBtn').addEventListener('click', ()=>{
  sideNav.classList.add('open');
  navOverlay.classList.add('show');
});
document.getElementById('closeNav').addEventListener('click', closeNav);
navOverlay.addEventListener('click', closeNav);
function closeNav(){
  sideNav.classList.remove('open');
  navOverlay.classList.remove('show');
}
document.getElementById('hmBtn').addEventListener('click', ()=> navigate('headmaster'));

document.querySelectorAll('.nav-item').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    navigate(btn.dataset.view);
    closeNav();
  });
});

let currentView = 'setup';
function navigate(view){
  currentView = view;
  document.querySelectorAll('.nav-item').forEach(b=> b.classList.toggle('active', b.dataset.view===view));
  render();
}

function render(){
  const main = document.getElementById('mainContent');
  document.getElementById('schoolNameTop').textContent = db.school.name || "Attendance Register";
  switch(currentView){
    case 'setup': main.innerHTML = viewSetup(); bindSetup(); break;
    case 'students': main.innerHTML = viewStudents(); bindStudents(); break;
    case 'attendance': main.innerHTML = viewAttendance(); bindAttendance(); break;
    case 'dailyGoshwara': main.innerHTML = viewDailyGoshwara(); bindDailyGoshwara(); break;
    case 'monthlyGoshwara': main.innerHTML = viewMonthlyGoshwara(); bindMonthlyGoshwara(); break;
    case 'ftf': main.innerHTML = viewFTF(); bindFTF(); break;
    case 'headmaster': main.innerHTML = viewHeadmaster(); bindHeadmaster(); break;
    case 'backup': main.innerHTML = viewBackup(); bindBackup(); break;
    default: main.innerHTML = viewSetup(); bindSetup();
  }
}

/* ===================== HELPERS ===================== */

function classOptions(selectedId){
  if(db.classes.length===0) return '<option value="">-- Pehle class banayen --</option>';
  return db.classes.map(c=> `<option value="${c.id}" ${c.id===selectedId?'selected':''}>${escapeHtml(c.name)}</option>`).join('');
}
function studentsOf(classId){
  return db.students.filter(s=> s.classId===classId).sort((a,b)=> (a.rollNo||'').localeCompare(b.rollNo||'', undefined, {numeric:true}));
}
function escapeHtml(str){
  return (str||'').toString().replace(/[&<>"']/g, m=> ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
function monthLabel(ym){
  if(!ym) return '';
  const [y,m] = ym.split('-');
  const names = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  return `${names[parseInt(m,10)-1]} ${y}`;
}
function daysInMonth(ym){
  const [y,m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/* ===================== VIEW: SETUP ===================== */

function viewSetup(){
  return `
  <h2 class="section-title">⚙️ School / Class Setup</h2>
  <div class="card">
    <div class="field">
      <label>School Name</label>
      <input id="inSchoolName" value="${escapeHtml(db.school.name)}" placeholder="e.g. GHS 124/NB">
    </div>
    <div class="field">
      <label>Headmaster Name (optional)</label>
      <input id="inSchoolHM" value="${escapeHtml(db.school.incharge)}" placeholder="Headmaster ka naam">
    </div>
    <button class="btn" id="btnSaveSchool">Save School Info</button>
  </div>

  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">☁️ Cloud Sync (Headmaster ke mobile ke lea)</h3>
    <p style="font-size:12px;color:#666;">Headmaster apne alag phone par live record dekhne ke lea, ye Firebase details Teacher aur Headmaster DONO phones par SAME daalen. Neeche "Setup Guide" me tareeqa hai.</p>
    <div class="row">
      <div class="field"><label>API Key</label><input id="cfApiKey" placeholder="AIzaSy..." value="${escapeHtml(cloudConfig?cloudConfig.apiKey:'')}"></div>
      <div class="field"><label>Project ID</label><input id="cfProjectId" placeholder="my-school-project" value="${escapeHtml(cloudConfig?cloudConfig.projectId:'')}"></div>
    </div>
    <div class="row">
      <div class="field"><label>Auth Domain</label><input id="cfAuthDomain" placeholder="my-school-project.firebaseapp.com" value="${escapeHtml(cloudConfig?cloudConfig.authDomain:'')}"></div>
      <div class="field"><label>Storage Bucket</label><input id="cfStorageBucket" placeholder="my-school-project.appspot.com" value="${escapeHtml(cloudConfig?cloudConfig.storageBucket:'')}"></div>
    </div>
    <div class="row">
      <div class="field"><label>Messaging Sender ID</label><input id="cfSenderId" placeholder="1234567890" value="${escapeHtml(cloudConfig?cloudConfig.messagingSenderId:'')}"></div>
      <div class="field"><label>App ID</label><input id="cfAppId" placeholder="1:1234567890:web:abcd1234" value="${escapeHtml(cloudConfig?cloudConfig.appId:'')}"></div>
    </div>
    <div class="field">
      <label>Sync Code (School ID) — dono phones par bilkul same likhen</label>
      <input id="cfSyncCode" placeholder="e.g. GHS124NB" value="${escapeHtml(cloudConfig?cloudConfig.syncCode:'')}">
    </div>
    <div class="btn-row">
      <button class="btn" id="btnSaveCloud">💾 Save & Connect</button>
      <button class="btn danger" id="btnClearCloud">Disconnect</button>
    </div>
    <details style="margin-top:12px;">
      <summary style="cursor:pointer;font-weight:600;color:var(--green);">📖 Setup Guide (ek dafa karna hai, free)</summary>
      <ol style="font-size:12.5px; color:#444; line-height:1.7; padding-left:18px;">
        <li><a href="https://console.firebase.google.com" target="_blank">console.firebase.google.com</a> kholen → Google account se login</li>
        <li>"Add Project" → koi bhi naam den → Continue → Create Project</li>
        <li>Left menu → Build → <strong>Firestore Database</strong> → Create Database → "Start in test mode" → Region select karen → Enable</li>
        <li>⚙️ Project Settings → General tab → "Your apps" → Web icon (&lt;/&gt;) → App register karen</li>
        <li>Jo <code>firebaseConfig</code> object dikhega, uski values upar wale form me copy karen</li>
        <li>Yahan koi bhi "Sync Code" likhen (e.g. school ka naam) — ye HEADMASTER ke phone par bhi same likhna hoga</li>
        <li>Save & Connect dabayen. Same steps 5-6 Headmaster ke phone par bhi karen (same config + same Sync Code)</li>
        <li>⚠️ Firestore "test mode" 30 din baad locked ho jata hai. Isse hamesha ke lea chalane ke lea: Firestore → Rules tab me ye likh k Publish karen:<br>
        <code style="display:block;background:#f4f2ea;padding:6px;border-radius:4px;margin-top:4px;">allow read, write: if true;</code></li>
      </ol>
    </details>
  </div>

  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">Classes</h3>
    <div class="row">
      <div class="field"><label>Class Name</label><input id="inClassName" placeholder="e.g. Class 5 / Kachi"></div>
      <div class="field"><label>Class Incharge</label><input id="inClassIncharge" placeholder="Teacher ka naam"></div>
    </div>
    <button class="btn" id="btnAddClass">+ Add Class</button>

    <div style="margin-top:14px;">
      ${db.classes.length===0 ? `<div class="empty-state"><div class="big">🏫</div>Abhi koi class nahi bani</div>` :
        db.classes.map(c=> `
          <div class="list-item">
            <div>
              <strong>${escapeHtml(c.name)}</strong>
              <div class="meta">Incharge: ${escapeHtml(c.incharge)||'—'} · ${studentsOf(c.id).length} students</div>
            </div>
            <div class="btn-row">
              <button class="btn small outline" data-edit-class="${c.id}">Edit</button>
              <button class="btn small danger" data-del-class="${c.id}">Delete</button>
            </div>
          </div>
        `).join('')
      }
    </div>
  </div>`;
}

function bindSetup(){
  document.getElementById('btnSaveSchool').addEventListener('click', ()=>{
    db.school.name = document.getElementById('inSchoolName').value.trim() || "My School";
    db.school.incharge = document.getElementById('inSchoolHM').value.trim();
    saveDB(); toast('School info saved'); render();
  });
  document.getElementById('btnAddClass').addEventListener('click', ()=>{
    const name = document.getElementById('inClassName').value.trim();
    const incharge = document.getElementById('inClassIncharge').value.trim();
    if(!name){ toast('Class name likhen'); return; }
    db.classes.push({id:uid(), name, incharge});
    saveDB(); toast('Class added'); render();
  });
  document.querySelectorAll('[data-del-class]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const id = b.dataset.delClass;
      if(!confirm('Ye class aur iske sab students delete ho jayenge. Confirm?')) return;
      db.classes = db.classes.filter(c=> c.id!==id);
      db.students = db.students.filter(s=> s.classId!==id);
      saveDB(); toast('Class deleted'); render();
    });
  });
  document.querySelectorAll('[data-edit-class]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const c = db.classes.find(x=> x.id===b.dataset.editClass);
      const name = prompt('Class name', c.name);
      if(name===null) return;
      const incharge = prompt('Incharge name', c.incharge);
      c.name = name.trim() || c.name;
      c.incharge = (incharge||'').trim();
      saveDB(); toast('Class updated'); render();
    });
  });

  document.getElementById('btnSaveCloud').addEventListener('click', ()=>{
    const cfg = {
      apiKey: document.getElementById('cfApiKey').value.trim(),
      projectId: document.getElementById('cfProjectId').value.trim(),
      authDomain: document.getElementById('cfAuthDomain').value.trim(),
      storageBucket: document.getElementById('cfStorageBucket').value.trim(),
      messagingSenderId: document.getElementById('cfSenderId').value.trim(),
      appId: document.getElementById('cfAppId').value.trim(),
      syncCode: document.getElementById('cfSyncCode').value.trim()
    };
    if(!cfg.apiKey || !cfg.projectId || !cfg.syncCode){
      toast('API Key, Project ID aur Sync Code zaroori hain');
      return;
    }
    saveCloudConfig(cfg);
    initCloud();
    toast('Cloud sync connect ho raha hai...');
    render();
  });

  document.getElementById('btnClearCloud').addEventListener('click', ()=>{
    if(!confirm('Cloud sync band karna hai? Data is phone par mehfooz rahega.')) return;
    clearCloudConfig();
    toast('Cloud sync disconnected');
    render();
  });
}

/* ===================== VIEW: STUDENTS ===================== */

let studentsSelectedClass = null;

function viewStudents(){
  if(!studentsSelectedClass && db.classes.length) studentsSelectedClass = db.classes[0].id;
  const list = studentsSelectedClass ? studentsOf(studentsSelectedClass) : [];
  return `
  <h2 class="section-title">🧑‍🎓 Students</h2>
  <div class="card">
    <div class="field">
      <label>Select Class</label>
      <select id="selStudClass">${classOptions(studentsSelectedClass)}</select>
    </div>
  </div>

  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">Add Student</h3>
    <div class="row">
      <div class="field"><label>Registration No.</label><input id="inRegNo" placeholder="Reg No."></div>
      <div class="field"><label>Roll No.</label><input id="inRollNo" placeholder="Roll No."></div>
    </div>
    <div class="row">
      <div class="field"><label>Student Name</label><input id="inStudName" placeholder="Student ka naam"></div>
      <div class="field"><label>Father's Name</label><input id="inFatherName" placeholder="Walid ka naam"></div>
    </div>
    <button class="btn" id="btnAddStudent">+ Add Student</button>
  </div>

  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">Student List (${list.length})</h3>
    ${list.length===0 ? `<div class="empty-state"><div class="big">📭</div>Koi student nahi mila</div>` :
      list.map(s=> `
        <div class="list-item">
          <div>
            <strong>${escapeHtml(s.name)}</strong>
            <div class="meta">Roll: ${escapeHtml(s.rollNo)} · Reg: ${escapeHtml(s.regNo)} · Father: ${escapeHtml(s.fatherName)}</div>
          </div>
          <div class="btn-row">
            <button class="btn small outline" data-edit-stud="${s.id}">Edit</button>
            <button class="btn small danger" data-del-stud="${s.id}">Delete</button>
          </div>
        </div>
      `).join('')
    }
  </div>`;
}

function bindStudents(){
  const sel = document.getElementById('selStudClass');
  sel.addEventListener('change', ()=>{ studentsSelectedClass = sel.value; render(); });

  document.getElementById('btnAddStudent').addEventListener('click', ()=>{
    if(!studentsSelectedClass){ toast('Pehle class select karen'); return; }
    const regNo = document.getElementById('inRegNo').value.trim();
    const rollNo = document.getElementById('inRollNo').value.trim();
    const name = document.getElementById('inStudName').value.trim();
    const fatherName = document.getElementById('inFatherName').value.trim();
    if(!name || !rollNo){ toast('Roll No. aur Naam zaroori hai'); return; }
    db.students.push({id:uid(), classId:studentsSelectedClass, regNo, rollNo, name, fatherName});
    saveDB(); toast('Student added'); render();
  });

  document.querySelectorAll('[data-del-stud]').forEach(b=>{
    b.addEventListener('click', ()=>{
      if(!confirm('Ye student delete karna hai?')) return;
      db.students = db.students.filter(s=> s.id!==b.dataset.delStud);
      saveDB(); toast('Student deleted'); render();
    });
  });
  document.querySelectorAll('[data-edit-stud]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const s = db.students.find(x=> x.id===b.dataset.editStud);
      const name = prompt('Student name', s.name); if(name===null) return;
      const rollNo = prompt('Roll No.', s.rollNo); if(rollNo===null) return;
      const regNo = prompt('Registration No.', s.regNo); if(regNo===null) return;
      const fatherName = prompt("Father's Name", s.fatherName); if(fatherName===null) return;
      s.name=name.trim(); s.rollNo=rollNo.trim(); s.regNo=regNo.trim(); s.fatherName=fatherName.trim();
      saveDB(); toast('Student updated'); render();
    });
  });
}

/* ===================== VIEW: DAILY ATTENDANCE ===================== */

let attSelectedClass = null;
let attSelectedDate = todayStr();

function viewAttendance(){
  if(!attSelectedClass && db.classes.length) attSelectedClass = db.classes[0].id;
  const list = attSelectedClass ? studentsOf(attSelectedClass) : [];
  const key = `${attSelectedClass}|${attSelectedDate}`;
  const marks = db.attendance[key] || {};

  let present=0, absent=0, leave=0;
  list.forEach(s=>{
    const st = marks[s.id];
    if(st==='P') present++; else if(st==='A') absent++; else if(st==='L') leave++;
  });

  return `
  <h2 class="section-title">📋 Daily Attendance</h2>
  <div class="card">
    <div class="row">
      <div class="field"><label>Class</label><select id="selAttClass">${classOptions(attSelectedClass)}</select></div>
      <div class="field"><label>Date</label><input type="date" id="inAttDate" value="${attSelectedDate}"></div>
    </div>
  </div>

  ${list.length===0 ? `<div class="card"><div class="empty-state"><div class="big">🧑‍🎓</div>Is class me students add karen pehle</div></div>` : `
  <div class="card">
    <div class="summary-grid">
      <div class="summary-box"><div class="num">${present}</div><div class="lbl">Present</div></div>
      <div class="summary-box red"><div class="num">${absent}</div><div class="lbl">Absent</div></div>
      <div class="summary-box amber"><div class="num">${leave}</div><div class="lbl">Leave</div></div>
    </div>
    <div class="table-wrap">
    <table>
      <thead><tr><th class="name-col">Student</th><th>Roll</th><th>Status</th></tr></thead>
      <tbody>
      ${list.map(s=>{
        const st = marks[s.id]||'';
        return `<tr>
          <td class="name-col">${escapeHtml(s.name)}</td>
          <td>${escapeHtml(s.rollNo)}</td>
          <td>
            <div class="status-btns">
              <button class="stat-btn present ${st==='P'?'active':''}" data-mark="${s.id}|P" title="Present">P</button>
              <button class="stat-btn absent ${st==='A'?'active':''}" data-mark="${s.id}|A" title="Absent">A</button>
              <button class="stat-btn leave ${st==='L'?'active':''}" data-mark="${s.id}|L" title="Leave">L</button>
            </div>
          </td>
        </tr>`;
      }).join('')}
      </tbody>
    </table>
    </div>
    <div class="btn-row">
      <button class="btn" id="btnMarkAllPresent">Mark All Present</button>
      <button class="btn secondary" id="btnSaveAtt">💾 Save Attendance</button>
    </div>
    <p style="font-size:12px;color:#777;margin-top:8px;">Note: Save karte hi ye record automatically Headmaster Dashboard me nazar aayega.</p>
  </div>`}`;
}

function bindAttendance(){
  document.getElementById('selAttClass').addEventListener('change', e=>{ attSelectedClass=e.target.value; render(); });
  document.getElementById('inAttDate').addEventListener('change', e=>{ attSelectedDate=e.target.value || todayStr(); render(); });

  document.querySelectorAll('[data-mark]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const [studId, status] = b.dataset.mark.split('|');
      const key = `${attSelectedClass}|${attSelectedDate}`;
      if(!db.attendance[key]) db.attendance[key] = {};
      db.attendance[key][studId] = status;
      render();
    });
  });

  const btnAll = document.getElementById('btnMarkAllPresent');
  if(btnAll) btnAll.addEventListener('click', ()=>{
    const key = `${attSelectedClass}|${attSelectedDate}`;
    if(!db.attendance[key]) db.attendance[key] = {};
    studentsOf(attSelectedClass).forEach(s=> db.attendance[key][s.id]='P');
    render();
  });

  const btnSave = document.getElementById('btnSaveAtt');
  if(btnSave) btnSave.addEventListener('click', ()=>{
    saveDB(); toast('Attendance saved & sent to Headmaster');
  });
}

/* ===================== VIEW: DAILY GOSHWARA ===================== */

let dgDate = todayStr();

function viewDailyGoshwara(){
  const rows = db.classes.map(c=>{
    const list = studentsOf(c.id);
    const marks = db.attendance[`${c.id}|${dgDate}`] || {};
    let p=0,a=0,l=0;
    list.forEach(s=>{ const st=marks[s.id]; if(st==='P')p++; else if(st==='A')a++; else if(st==='L')l++; });
    const marked = p+a+l;
    return {c, total:list.length, p, a, l, notMarked: list.length-marked};
  });
  const gp=rows.reduce((s,r)=>s+r.p,0), ga=rows.reduce((s,r)=>s+r.a,0), gl=rows.reduce((s,r)=>s+r.l,0), gt=rows.reduce((s,r)=>s+r.total,0);

  return `
  <h2 class="section-title">📊 Daily Attendance Goshwara</h2>
  <div class="card">
    <div class="field"><label>Date</label><input type="date" id="inDgDate" value="${dgDate}"></div>
  </div>
  <div class="card">
    <div class="summary-grid">
      <div class="summary-box"><div class="num">${gt}</div><div class="lbl">Total Students</div></div>
      <div class="summary-box"><div class="num">${gp}</div><div class="lbl">Present</div></div>
      <div class="summary-box red"><div class="num">${ga}</div><div class="lbl">Absent</div></div>
      <div class="summary-box amber"><div class="num">${gl}</div><div class="lbl">Leave</div></div>
    </div>
    <div class="table-wrap">
    <table>
      <thead><tr><th class="name-col">Class</th><th>Total</th><th>P</th><th>A</th><th>L</th><th>Not Marked</th></tr></thead>
      <tbody>
      ${rows.length===0? `<tr><td colspan="6">Koi class nahi</td></tr>` : rows.map(r=> `
        <tr>
          <td class="name-col">${escapeHtml(r.c.name)}</td>
          <td>${r.total}</td><td>${r.p}</td><td>${r.a}</td><td>${r.l}</td><td>${r.notMarked}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    </div>
    <div class="btn-row"><button class="btn secondary" id="btnPrintDG">🖨️ Print / PDF</button></div>
  </div>`;
}

function bindDailyGoshwara(){
  document.getElementById('inDgDate').addEventListener('change', e=>{ dgDate=e.target.value||todayStr(); render(); });
  const p = document.getElementById('btnPrintDG'); if(p) p.addEventListener('click', ()=> window.print());
}

/* ===================== VIEW: MONTHLY GOSHWARA ===================== */

let mgClass = null;
let mgMonth = thisMonthStr();

function viewMonthlyGoshwara(){
  if(!mgClass && db.classes.length) mgClass = db.classes[0].id;
  const list = mgClass ? studentsOf(mgClass) : [];
  const dim = daysInMonth(mgMonth);

  const rows = list.map(s=>{
    let p=0,a=0,l=0;
    for(let d=1; d<=dim; d++){
      const dateStr = `${mgMonth}-${String(d).padStart(2,'0')}`;
      const marks = db.attendance[`${mgClass}|${dateStr}`];
      const st = marks ? marks[s.id] : undefined;
      if(st==='P')p++; else if(st==='A')a++; else if(st==='L')l++;
    }
    return {s, p, a, l, total:p+a+l};
  });
  const gp=rows.reduce((s,r)=>s+r.p,0), ga=rows.reduce((s,r)=>s+r.a,0), gl=rows.reduce((s,r)=>s+r.l,0);

  return `
  <h2 class="section-title">📈 Monthly Attendance Goshwara</h2>
  <div class="card">
    <div class="row">
      <div class="field"><label>Class</label><select id="selMgClass">${classOptions(mgClass)}</select></div>
      <div class="field"><label>Month</label><input type="month" id="inMgMonth" value="${mgMonth}"></div>
    </div>
  </div>
  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">${monthLabel(mgMonth)}</h3>
    <div class="summary-grid">
      <div class="summary-box"><div class="num">${gp}</div><div class="lbl">Total Present</div></div>
      <div class="summary-box red"><div class="num">${ga}</div><div class="lbl">Total Absent</div></div>
      <div class="summary-box amber"><div class="num">${gl}</div><div class="lbl">Total Leave</div></div>
    </div>
    <div class="table-wrap">
    <table>
      <thead><tr><th>Roll</th><th class="name-col">Name</th><th>P</th><th>A</th><th>L</th><th>Marked Days</th></tr></thead>
      <tbody>
      ${rows.length===0? `<tr><td colspan="6">Koi student nahi</td></tr>` : rows.map(r=> `
        <tr>
          <td>${escapeHtml(r.s.rollNo)}</td>
          <td class="name-col">${escapeHtml(r.s.name)}</td>
          <td>${r.p}</td><td>${r.a}</td><td>${r.l}</td><td>${r.total}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot>
        <tr style="font-weight:700;background:var(--green-pale);">
          <td colspan="2">Grand Total</td><td>${gp}</td><td>${ga}</td><td>${gl}</td><td>${gp+ga+gl}</td>
        </tr>
      </tfoot>
    </table>
    </div>
    <div class="btn-row"><button class="btn secondary" id="btnPrintMG">🖨️ Print / PDF</button></div>
  </div>`;
}

function bindMonthlyGoshwara(){
  document.getElementById('selMgClass').addEventListener('change', e=>{ mgClass=e.target.value; render(); });
  document.getElementById('inMgMonth').addEventListener('change', e=>{ mgMonth=e.target.value||thisMonthStr(); render(); });
  const p = document.getElementById('btnPrintMG'); if(p) p.addEventListener('click', ()=> window.print());
}

/* ===================== VIEW: FTF FUND ===================== */

let ftfClass = null;
let ftfMonth = thisMonthStr();

function viewFTF(){
  if(!ftfClass && db.classes.length) ftfClass = db.classes[0].id;
  const list = ftfClass ? studentsOf(ftfClass) : [];
  const key = `${ftfClass}|${ftfMonth}`;
  const paidMap = db.ftf[key] || {};
  const paidCount = list.filter(s=> paidMap[s.id]).length;

  return `
  <h2 class="section-title">💰 FTF Fund — Rs. 20 / Month</h2>
  <div class="card">
    <div class="row">
      <div class="field"><label>Class</label><select id="selFtfClass">${classOptions(ftfClass)}</select></div>
      <div class="field"><label>Month</label><input type="month" id="inFtfMonth" value="${ftfMonth}"></div>
    </div>
  </div>
  ${list.length===0? `<div class="card"><div class="empty-state"><div class="big">💵</div>Is class me students nahi</div></div>` : `
  <div class="card">
    <div class="summary-grid">
      <div class="summary-box"><div class="num">${paidCount}</div><div class="lbl">Paid</div></div>
      <div class="summary-box red"><div class="num">${list.length-paidCount}</div><div class="lbl">Unpaid</div></div>
      <div class="summary-box amber"><div class="num">Rs.${paidCount*20}</div><div class="lbl">Total Collected</div></div>
    </div>
    ${list.map(s=>{
      const paid = !!paidMap[s.id];
      return `<div class="list-item">
        <div><strong>${escapeHtml(s.name)}</strong><div class="meta">Roll: ${escapeHtml(s.rollNo)}</div></div>
        <div style="width:110px;">
          <button class="ftf-btn ${paid?'paid':'unpaid'}" data-ftf-toggle="${s.id}">${paid?'PAID ✓':'NOT PAID'}</button>
        </div>
      </div>`;
    }).join('')}
  </div>`}`;
}

function bindFTF(){
  document.getElementById('selFtfClass').addEventListener('change', e=>{ ftfClass=e.target.value; render(); });
  document.getElementById('inFtfMonth').addEventListener('change', e=>{ ftfMonth=e.target.value||thisMonthStr(); render(); });
  document.querySelectorAll('[data-ftf-toggle]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const studId = b.dataset.ftfToggle;
      const key = `${ftfClass}|${ftfMonth}`;
      if(!db.ftf[key]) db.ftf[key] = {};
      db.ftf[key][studId] = !db.ftf[key][studId];
      saveDB(); render();
    });
  });
}

/* ===================== VIEW: HEADMASTER DASHBOARD ===================== */

let hmMonth = thisMonthStr();

function viewHeadmaster(){
  const rows = db.classes.map(c=>{
    const list = studentsOf(c.id);
    const dim = daysInMonth(hmMonth);
    let p=0,a=0,l=0, markedDays=0;
    for(let d=1; d<=dim; d++){
      const dateStr = `${hmMonth}-${String(d).padStart(2,'0')}`;
      const marks = db.attendance[`${c.id}|${dateStr}`];
      if(marks && Object.keys(marks).length>0) markedDays++;
      list.forEach(s=>{
        const st = marks ? marks[s.id] : undefined;
        if(st==='P')p++; else if(st==='A')a++; else if(st==='L')l++;
      });
    }
    const ftfKey = `${c.id}|${hmMonth}`;
    const paidMap = db.ftf[ftfKey] || {};
    const paidCount = list.filter(s=> paidMap[s.id]).length;
    const vKey = `${c.id}|${hmMonth}`;
    const verify = db.verify[vKey];
    return {c, list, p, a, l, markedDays, paidCount, verify};
  });

  return `
  <h2 class="section-title">🛡️ Headmaster Dashboard</h2>
  <div class="card">
    <div class="field"><label>Month</label><input type="month" id="inHmMonth" value="${hmMonth}"></div>
    <p style="font-size:12px;color:#777;">Ye dashboard automatically tamam classes ki daily attendance, FTF fund aur register record dikhata hai — teacher ko alag se bhejne ki zaroorat nahi.</p>
  </div>

  ${rows.length===0 ? `<div class="card"><div class="empty-state"><div class="big">🏫</div>Koi class nahi bani</div></div>` :
  rows.map(r=> `
    <div class="card">
      <h3 style="margin-top:0;color:var(--green);">${escapeHtml(r.c.name)} <span style="font-size:12px;color:#777;">(Incharge: ${escapeHtml(r.c.incharge)||'—'})</span></h3>
      <div class="summary-grid">
        <div class="summary-box"><div class="num">${r.list.length}</div><div class="lbl">Students</div></div>
        <div class="summary-box"><div class="num">${r.p}</div><div class="lbl">Present</div></div>
        <div class="summary-box red"><div class="num">${r.a}</div><div class="lbl">Absent</div></div>
        <div class="summary-box amber"><div class="num">${r.l}</div><div class="lbl">Leave</div></div>
        <div class="summary-box"><div class="num">${r.markedDays}</div><div class="lbl">Days Marked</div></div>
        <div class="summary-box"><div class="num">${r.paidCount}/${r.list.length}</div><div class="lbl">FTF Paid</div></div>
      </div>
      <div class="verify-banner ${r.verify && r.verify.verified ? 'verified':'pending'}">
        ${r.verify && r.verify.verified ? `✅ Verified by Headmaster on ${r.verify.date}` : '⏳ Not yet verified by Headmaster'}
      </div>
      <div class="btn-row">
        <button class="btn ${r.verify && r.verify.verified?'secondary':''}" data-verify-class="${r.c.id}">
          ${r.verify && r.verify.verified ? '↩️ Undo Verify' : '✅ Verify Register'}
        </button>
      </div>
    </div>
  `).join('')}`;
}

function bindHeadmaster(){
  document.getElementById('inHmMonth').addEventListener('change', e=>{ hmMonth=e.target.value||thisMonthStr(); render(); });
  document.querySelectorAll('[data-verify-class]').forEach(b=>{
    b.addEventListener('click', ()=>{
      const classId = b.dataset.verifyClass;
      const key = `${classId}|${hmMonth}`;
      const already = db.verify[key] && db.verify[key].verified;
      if(already){
        db.verify[key] = {verified:false};
      } else {
        db.verify[key] = {verified:true, date: todayStr()};
      }
      saveDB(); toast(already? 'Verification removed':'Register verified'); render();
    });
  });
}

/* ===================== VIEW: BACKUP / RESTORE ===================== */

function viewBackup(){
  return `
  <h2 class="section-title">💾 Backup / Restore / Share</h2>
  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">Download Record</h3>
    <p style="font-size:13px;color:#555;">Poora data ek JSON file me save karen taake kabhi bhi restore ya kisi aur device par le ja saken.</p>
    <div class="btn-row">
      <button class="btn" id="btnDownload">⬇️ Download Backup (.json)</button>
      <button class="btn secondary" id="btnShare">📤 Share Backup</button>
    </div>
  </div>
  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">Restore from File</h3>
    <input type="file" id="inRestoreFile" accept=".json">
    <div class="btn-row">
      <button class="btn danger" id="btnRestore">Restore (Overwrite Current Data)</button>
    </div>
  </div>
  <div class="card">
    <h3 style="margin-top:0;color:var(--green);">Clear All Data</h3>
    <button class="btn danger" id="btnClearAll">🗑️ Erase Everything</button>
  </div>`;
}

function bindBackup(){
  document.getElementById('btnDownload').addEventListener('click', downloadBackup);
  document.getElementById('btnShare').addEventListener('click', shareBackup);
  document.getElementById('btnRestore').addEventListener('click', restoreBackup);
  document.getElementById('btnClearAll').addEventListener('click', ()=>{
    if(!confirm('Sara data hamesha k lea delete ho jayega. Pakka?')) return;
    db = defaultDB(); saveDB(); toast('All data cleared'); render();
  });
}

function backupBlob(){
  return new Blob([JSON.stringify(db, null, 2)], {type:'application/json'});
}
function downloadBackup(){
  const blob = backupBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `attendance-backup-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Backup downloaded');
}
async function shareBackup(){
  try{
    const blob = backupBlob();
    const file = new File([blob], `attendance-backup-${todayStr()}.json`, {type:'application/json'});
    if(navigator.share && navigator.canShare && navigator.canShare({files:[file]})){
      await navigator.share({files:[file], title:'Attendance Backup'});
    } else {
      downloadBackup();
    }
  }catch(e){ /* user cancelled */ }
}
function restoreBackup(){
  const input = document.getElementById('inRestoreFile');
  const file = input.files[0];
  if(!file){ toast('File select karen'); return; }
  const reader = new FileReader();
  reader.onload = e=>{
    try{
      const parsed = JSON.parse(e.target.result);
      db = Object.assign(defaultDB(), parsed);
      saveDB(); toast('Data restored'); render();
    }catch(err){ toast('Invalid file'); }
  };
  reader.readAsText(file);
}

/* ===================== INIT ===================== */

navigate('setup');
setSyncStatus(cloudConfig ? 'syncing' : 'notset');
initCloud();

if('serviceWorker' in navigator){
  window.addEventListener('load', ()=>{
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  });
}
