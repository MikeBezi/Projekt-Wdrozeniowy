'use strict';
var sectionNames=['Dane osobowe','Podsumowanie zawodowe','Doświadczenie','Wykształcenie','Umiejętności','Certyfikaty','Języki'];

const $ = (id) => document.getElementById(id);
let currentUser = null;
let authMode = 'login';
let noteFilter = 'active';
let selectedRoles = [];
let selectedTech = [];
let minMatch = 0;
let roleFilterOpen = false;
let techFilterOpen = false;
let jobSearch = '';
let jobSort = 'match';

let JOBS = [];
const ROLES = ['IT','Gastronomia','Sprzedaż','Administracja','Marketing','Logistyka','Medycyna','Edukacja','Produkcja','Budownictwo','Finanse','Transport','Usługi','Automatyka','Inne'];
let TECHS = [];
const TITLES = {dashboard:'Przegląd',profile:'Profil',cvs:'Moje CV',jobs:'Odkrywaj',matches:'Dopasowania',reports:'Zgłoszenia',accounts:'Konta',blocked:'Zablokowane',admin:'Pulpit',offer:'Oferta',employer:'Profil',candidates:'Kandydaci',messages:'Wiadomości','my-offers':'Moje oferty'};
const REPORT_LABELS = {account:'Fałszywe konto',offer:'Fałszywa oferta',other:'Inne'};
const STATUS_LABELS = {open:'Otwarte',progress:'W trakcie',closed:'Zamknięte'};

function safeParse(value, fallback){try{return value ? JSON.parse(value) : fallback}catch{return fallback}}
function escapeHtml(value=''){return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
let appState = null;
let persistTimer = null;
let stateVersion = 0;
function getData(){return currentUser && appState ? appState : defaultUserData()}
function setData(data){
  if(!currentUser) return;
  appState = data;
  const version = ++stateVersion;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => { persistState(version).catch(error => toast(error.message || 'Nie zapisano zmian na serwerze.', 'error')); }, 200);
}
function statePayload(data){
  return {
    profile: data.profile || {},
    cvs: data.cvs || [],
    cvsLoaded: true,
    activeCvId: data.activeCvId || null,
    notes: data.notes || [],
    matches: (data.matches || []).map(item => ({id: item.id, matchedAt: item.matchedAt || null})),
    rejected: data.rejected || [],
    lastDecision: data.lastDecision || null
  };
}
async function api(url, options){
  const res = await fetch(url, {method: options && options.method || 'GET', headers: {'Content-Type': 'application/json'}, body: options && options.body});
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = {error: text}; }
  if (!res.ok) {
    const error = new Error((body && body.error) || 'Błąd serwera.');
    error.status = res.status;
    if (currentUser && (res.status === 401 || (res.status === 403 && error.message === 'To konto jest zablokowane.'))) {
      clearTimeout(persistTimer);
      currentUser = null;
      appState = null;
      $('appView').classList.add('hidden');
      $('authView').classList.remove('hidden');
      setAuthMode('login');
      setMessage('authMessage', error.message);
    }
    throw error;
  }
  return body;
}
async function persistState(version){
  const snapshot = appState;
  if (!currentUser || !snapshot) return;
  const saved = await api('/api/state', {method: 'PUT', body: JSON.stringify(statePayload(snapshot))});
  if (version !== stateVersion || !currentUser) return;
  appState.matches = saved.matches;
  appState.rejected = saved.rejected;
  if (saved.warnings && saved.warnings.length) toast(saved.warnings[0], 'error');
  renderMatches();
  renderDashboard();
  renderCounts();
}
async function enterApp(){
  const payload = await api('/api/me');
  currentUser = payload.user;
  appState = payload.data;
  JOBS = payload.jobs || [];
  TECHS = [...new Set(JOBS.flatMap(job => job.tags))];
  startApp();
}
function defaultUserData(){return {profile:{displayName:'',email:'',position:''},cvs:[],activeCvId:null,notes:[],matches:[],rejected:[],createdAt:new Date().toISOString()}}
function toast(message,type='success'){const el=document.createElement('div');el.className='toast'+(type==='error'?' error':'');el.textContent=message;$('toastRegion').appendChild(el);setTimeout(()=>el.remove(),3200)}
function setMessage(id,message,success=false){const el=$(id);if(!el)return;el.textContent=message;el.classList.toggle('success',success)}
function initials(name='U'){return name.trim().split(/\s+/).slice(0,2).map(p=>p[0]||'').join('').toUpperCase()||'U'}
function normaliseSkills(text){return String(text||'').split(/[,;\n]/).map(s=>s.trim()).filter(Boolean)}
function formatDate(value){if(!value)return '';const date=new Date(value);return Number.isNaN(date.getTime())?String(value):new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'short',year:'numeric'}).format(date)}
function userJobState(){const data=getData();return {matches:data.matches||[],rejected:data.rejected||[]}}
function currentActiveCv(){const data=getData();return data.cvs.find(cv=>cv.id===data.activeCvId)||data.cvs[0]||null}
function inferIndustry(value=''){return Match.inferIndustry(value)}
function cvIndustry(cv){return Match.cvIndustry(cv)}
function jobIndustry(job){return Match.jobIndustry(job)}
function normCV(x){return Match.normCV(x)}
function evidence(text,term){return Match.evidence(text,term)}
function matchInfo(job,cv=currentActiveCv()){return Match.matchInfo(job,cv)}
function industriesCompatible(cv,job){return Match.industriesCompatible(cv,job)}
function scoreJob(job){return matchInfo(job).score}
function visibleJobs(){const data=getData();const cv=currentActiveCv();const matches=new Set(data.matches.map(m=>m.id));const rejected=new Set(data.rejected);let list=JOBS.filter(job=>!matches.has(job.id)&&!rejected.has(job.id));if(selectedRoles.length)list=list.filter(job=>selectedRoles.includes(jobIndustry(job)));if(selectedTech.length)list=list.filter(job=>selectedTech.some(tech=>job.tags.some(tag=>tag.toLowerCase()===tech.toLowerCase())));list=list.map(job=>({...job,match:scoreJob(job)})).filter(job=>job.match>=minMatch);if(jobSearch){const q=jobSearch.toLowerCase();list=list.filter(job=>(job.title+' '+job.company+' '+job.location+' '+job.tags.join(' ')).toLowerCase().includes(q))}if(jobSort==='match')list.sort((a,b)=>b.match-a.match);else if(jobSort==='newest')list.sort((a,b)=>b.date.localeCompare(a.date));else list.sort((a,b)=>a.title.localeCompare(b.title,'pl'));return list}

function clearAuthFields(){ $('authForm').reset(); $('authLogin').value=''; $('authPassword').value=''; $('authName').value=''; $('authEmail').value=''; $('autoLoginAfterRegister').checked=false; }
function setAuthMode(mode,preserveMessage=false){authMode=mode;document.querySelectorAll('[data-auth-tab]').forEach(btn=>btn.classList.toggle('active',btn.dataset.authTab===mode));$('registerFields').classList.toggle('hidden',mode!=='register');$('registerChoice').classList.toggle('hidden',mode!=='register');$('authTitle').textContent=mode==='login'?'Witaj ponownie!':'Dołącz do JobMatch';$('authSubtitle').textContent=mode==='login'?'Zaloguj się, aby kontynuować.':'Utwórz konto i znajdź pracę dla siebie.';$('authSubmit').innerHTML=mode==='login'?'Zaloguj się <span>→</span>':'Utwórz konto <span>→</span>';$('authPassword').autocomplete=mode==='login'?'off':'new-password';$('authLogin').autocomplete='off';$('passwordRules').classList.toggle('hidden',mode!=='register');updateRules();if(!preserveMessage)setMessage('authMessage','')}
async function handleAuth(event){
  event.preventDefault();
  const login = $('authLogin').value.trim().toLowerCase();
  const password = $('authPassword').value;
  if (login.length < 3) return setMessage('authMessage', 'Login musi mieć co najmniej 3 znaki.');
  if (password.length < 6) return setMessage('authMessage', 'Hasło musi mieć co najmniej 6 znaków.');
  try {
    if (authMode === 'register') {
      const email = $('authEmail').value.trim();
      if (!validEmail(email)) return setMessage('authMessage', 'Podaj poprawny adres e-mail, np. nazwa@domena.pl.');
      if (!strongPassword(password)) return setMessage('authMessage', 'Hasło nie spełnia wszystkich wymagań.');
      const role = document.querySelector('input[name="accountRole"]:checked')?.value === 'employer' ? 'employer' : 'user';
      const created = await api('/api/auth/register', {method: 'POST', body: JSON.stringify({
        login, password, email,
        displayName: $('authName').value.trim(),
        autoLogin: $('autoLoginAfterRegister').checked,
        role
      })});
      prompt('Zapisz kod odzyskiwania konta w bezpiecznym miejscu. Nie jest wysyłany e-mailem.', created.recoveryCode);
      if (!$('autoLoginAfterRegister').checked) {
        setMessage('authMessage', 'Konto utworzone. Zaloguj się.', true);
        setAuthMode('login', true);
        return;
      }
    } else {
      await api('/api/auth/login', {method: 'POST', body: JSON.stringify({login, password})});
    }
    await enterApp();
  } catch (error) {
    setMessage('authMessage', error.message || 'Nie udało się zalogować.');
  }
}
async function logout(){
  clearTimeout(persistTimer);
  const version = stateVersion;
  try { if (currentUser && appState) await persistState(version); } catch (error) { toast(error.message || 'Nie zapisano ostatnich zmian.', 'error'); }
  await api('/api/auth/logout', {method: 'POST', body: '{}'}).catch(() => {});
  currentUser = null;
  appState = null;
  $('appView').classList.add('hidden');
  $('authView').classList.remove('hidden');
  $('authForm').reset();
  setAuthMode('login');
  $('sidebar').classList.remove('open');
  chatWith = null;
}
function startApp(){
  selectedRoles=[];selectedTech=[];minMatch=0;jobSearch='';jobSort='match';chatWith=null;resetCvForm();
  $('authView').classList.add('hidden');
  $('appView').classList.remove('hidden');
  const data=getData();
  if(!data.profile.displayName){data.profile.displayName=currentUser.login;setData(data)}
  $('year').textContent=new Date().getFullYear();
  $('appYear').textContent=new Date().getFullYear();
  $('todayLabel').textContent=new Intl.DateTimeFormat('pl-PL',{weekday:'short',day:'numeric',month:'long'}).format(new Date());
  renderAll();
  navigate(currentUser.role === 'admin' ? 'admin' : currentUser.role === 'employer' ? 'candidates' : 'jobs');
}
function navigate(view){if(!TITLES[view])return;if(currentUser&&currentUser.role==='admin'&&['jobs','dashboard','profile','cvs','matches','my-offers','candidates','messages'].includes(view))view='admin';if(currentUser&&currentUser.role==='employer'&&['jobs','dashboard','cvs','matches'].includes(view))view='candidates';if(['admin','accounts','blocked'].includes(view)&&(!currentUser||currentUser.role!=='admin'))return;if((view==='my-offers'||view==='candidates')&&(!currentUser||currentUser.role!=='employer'))return;if(view==='messages'&&(!currentUser||currentUser.role==='admin'))return;closeModal();document.querySelectorAll('.view-section').forEach(section=>section.classList.toggle('active',section.id==='view-'+view));document.querySelectorAll('.nav-link').forEach(btn=>btn.classList.toggle('active',btn.dataset.view===view));$('pageTitle').textContent=TITLES[view];$('sidebar').classList.remove('open');if(view==='jobs')renderJobs();if(view==='matches')renderMatches();if(view==='notes')renderNotes();if(view==='profile')loadOtherProfiles();if(view==='reports')loadReports();if(view==='accounts'||view==='blocked')loadAccounts();if(view==='admin')loadAdminHome();if(view==='offer')renderOfferPage();if(view==='employer')renderEmployerPage();if(view==='my-offers')loadMyOffers();if(view==='candidates')loadCandidates();if(view==='messages')loadMessages();window.scrollTo({top:0,behavior:'smooth'})}
function renderAll(){renderIdentity();renderDashboard();renderCvList();renderProfile();renderJobs();renderMatches();renderCounts();if($('view-offer')?.classList.contains('active'))renderOfferPage()}
function renderIdentity(){const data=getData();const role=currentUser.role;const admin=role==='admin';const employer=role==='employer';const name=data.profile.displayName||currentUser.login;const avatar=initials(name);$('sidebarName').textContent=name;$('sidebarLogin').textContent='@'+currentUser.login+' · '+({admin:'admin',employer:'pracodawca',user:'pracownik'}[role]||'pracownik');document.querySelectorAll('.nav-for-candidate').forEach(el=>el.classList.toggle('hidden',role!=='user'));document.querySelectorAll('.nav-for-member').forEach(el=>el.classList.toggle('hidden',admin));document.querySelectorAll('.nav-for-admin').forEach(el=>el.classList.toggle('hidden',!admin));$('navMyOffers').classList.toggle('hidden',!employer);$('navCandidates').classList.toggle('hidden',!employer);$('navMessages').classList.toggle('hidden',admin);$('navMyReports').classList.toggle('hidden',admin);$('helpCard').classList.toggle('hidden',role!=='user');$('sidebarBrand').dataset.view=admin?'admin':employer?'candidates':'jobs';$('sidebarIdentity').dataset.view=admin?'admin':'profile';if(admin)$('otherProfilesPanel').classList.add('hidden');$('sidebarAvatar').textContent=avatar;$('welcomeHeading').textContent='Dzień dobry, '+name.split(' ')[0]+'!';$('profileAvatar').textContent=avatar;for(const id of ['profileAvatar','sidebarAvatar']){const el=$(id);el.style.backgroundImage=data.profile.photo?`url(${data.profile.photo})`:'';if(data.profile.photo)el.textContent=''}}
function mutualMatches(){return getData().matches.filter(item => item.status === 'accepted')}
function renderCounts(){const data=getData();const matched=mutualMatches();$('statMatches').textContent=matched.length;$('navCvCount').textContent=data.cvs.length;$('navMatchCount').textContent=matched.length;$('profileCvCount').textContent=data.cvs.length;$('profileMatchCount').textContent=matched.length;$('matchesHeadingCount').textContent=matched.length}
function renderDashboard(){const matches=[...mutualMatches()].sort((a,b)=>new Date(b.matchedAt)-new Date(a.matchedAt)).slice(0,5);$('dashboardMatches').innerHTML=matches.length?matches.map(m=>`<div class="compact-job"><div class="company-mark">${escapeHtml(m.company[0])}</div><div class="compact-job-main"><button type="button" class="match-title" data-action="job-details" data-id="${m.id}">${escapeHtml(m.title)}</button><small>${escapeHtml(m.company)} · ${formatDate(m.matchedAt)}</small></div><button class="text-button" data-action="job-details" data-id="${m.id}">Szczegóły →</button></div>`).join(''):'<div class="empty-inline">Nie masz jeszcze wspólnych matchy.<br><button class="text-button" data-view="jobs">Odkrywaj oferty →</button></div>'}
function compactJobHtml(job){return `<div class="compact-job"><div class="company-mark">${escapeHtml(job.company[0])}</div><div class="compact-job-main"><strong>${escapeHtml(job.title)}</strong><small>${escapeHtml(job.company)} · ${escapeHtml(job.location)}</small></div><span class="match-pill">${job.match}%</span></div>`}
function renderProfile(){const p=getData().profile;$('profileDisplayName').textContent=p.displayName||currentUser.login;$('profileEmail').textContent=p.email||'Nie dodano adresu e-mail';$('profileName').value=p.displayName||'';$('profileEmailInput').value=p.email||'';$('profilePosition').value=p.position||'';for(const k of ['Location','About','Experience','Education','Skills'])$('profile'+k).value=p[k.toLowerCase()]||'';$('profileHeadline').textContent=p.position||'Dodaj stanowisko';$('profileLocationView').textContent=p.location||'';$('profilePublic').innerHTML=['About','Experience','Education','Skills'].map((k,i)=>`<section><h3>${['O mnie','Doświadczenie','Wykształcenie','Umiejętności'][i]}</h3><p>${escapeHtml(p[k.toLowerCase()]||'Nie uzupełniono')}</p></section>`).join('');}
function renderCvList(){const data=getData();$('cvListCount').textContent=data.cvs.length;$('cvListSubtitle').textContent=data.cvs.length+' '+(data.cvs.length===1?'dokument':data.cvs.length%10>=2&&data.cvs.length%10<=4?'dokumenty':'dokumentów');$('cvList').innerHTML=data.cvs.length?data.cvs.map(cv=>{const active=cv.id===data.activeCvId;return `<article class="cv-item ${active?'active-cv':''}"><div class="cv-item-top"><div><h3>${escapeHtml(cv.name)}</h3><p>${escapeHtml(cv.position)} · ${escapeHtml(cv.industry||inferIndustry(cv.position))}</p></div>${active?'<span class="active-label">AKTYWNE CV</span>':''}</div><div class="skill-tags">${normaliseSkills(cv.skills).map(s=>`<span class="skill-tag">${escapeHtml(s)}</span>`).join('')}</div><div class="cv-meta">Ostatnia aktualizacja: ${formatDate(cv.updatedAt)}</div><div class="cv-actions">${!active?`<button class="small-action" data-action="activate-cv" data-id="${cv.id}">Ustaw jako aktywne</button>`:''}<button class="small-action" data-action="preview-cv" data-id="${cv.id}">Podgląd CV</button><button class="small-action" data-action="edit-cv" data-id="${cv.id}">Edytuj</button><button class="small-action danger" data-action="delete-cv" data-id="${cv.id}">Usuń</button></div></article>`}).join(''):'<div class="empty-inline">Nie masz jeszcze zapisanych CV.<br>Utwórz pierwszy dokument, aby poprawić trafność dopasowań.</div>';renderActiveCvFilter()}
function resetCvForm(){clearDocument();$('cvFormPanel').classList.add('hidden'); $('cvForm').reset();$('cvId').value='';$('cvFormTitle').textContent='Utwórz nowe CV';$('saveCvBtn').textContent='Zapisz CV';$('cancelCvBtn').classList.remove('hidden');setMessage('cvMessage','')}
function editCv(id){$('cvFormPanel').classList.remove('hidden');$('cvFormPanel').querySelectorAll('details').forEach(d=>d.open=true);const cv=getData().cvs.find(c=>c.id===id);if(!cv)return;clearDocument();$('cvRaw').value=cv.rawText||'';updateResume();loadDocument(cv.id);for(const [field,value] of Object.entries({cvName:cv.name,cvPosition:cv.position,cvIndustry:cv.industry||inferIndustry(cv.position),cvSummary:cv.summary||'',cvSkills:cv.skills,cvExperience:cv.experience||'',cvEducation:cv.education||'',cvLanguages:cv.languages||'',cvCertificates:cv.certificates||'',cvDescription:cv.description||''}))$(field).value=value;$('cvId').value=cv.id;$('cvFormTitle').textContent='Edytuj CV';$('saveCvBtn').textContent='Zapisz zmiany';$('cancelCvBtn').classList.remove('hidden');$('cvFormPanel').scrollIntoView({behavior:'smooth',block:'start'})}
async function saveCv(event){event.preventDefault();syncSections();const data=getData();const id=$('cvId').value;const cv={id:id||'cv-'+Date.now(),name:$('cvName').value.trim(),position:$('cvPosition').value.trim(),industry:$('cvIndustry').value,summary:$('cvSummary').value.trim(),skills:$('cvSkills').value.trim(),experience:$('cvExperience').value.trim(),education:$('cvEducation').value.trim(),languages:$('cvLanguages').value.trim(),certificates:$('cvCertificates').value.trim(),description:$('cvDescription').value.trim(),updatedAt:new Date().toISOString()};Object.assign(cv,analyseDocument($('cvRaw').value,cv)); if(!cv.name)cv.name=pendingFile?.name||'CV';cv.rawText=$('cvRaw').value; if(!cv.rawText.trim())return setMessage('cvMessage','Brak tekstu do analizy. Wklej treść CV przed zapisem.'); if(!pendingFile && !(id && await getDocument(id)))return setMessage('cvMessage','Najpierw wgraj plik CV.'); if(pendingFile){try{await putDocument(cv.id,pendingFile)}catch(e){return setMessage('cvMessage','Nie udało się zapisać pliku: '+e.message)}} if(id){data.cvs=data.cvs.map(item=>item.id===id?{...item,...cv}:item)}else{data.cvs.unshift(cv);if(!data.activeCvId)data.activeCvId=cv.id}setData(data);resetCvForm();renderAll();toast(id?'CV zostało zaktualizowane.':'Dodano nowe CV.');}
function deleteCv(id){if(!confirm('Czy na pewno chcesz usunąć to CV?'))return;const data=getData();removeDocument(id).catch(()=>{});data.cvs=data.cvs.filter(cv=>cv.id!==id);if(data.activeCvId===id)data.activeCvId=data.cvs[0]?.id||null;setData(data);resetCvForm();renderAll();toast('CV zostało usunięte.')}
function activateCv(id){const data=getData();data.activeCvId=id;setData(data);renderAll();toast('Zmieniono aktywne CV. Zapisane wyniki przeliczą się po zapisie na serwerze.')}
function renderActiveCvFilter(){const slot=$('activeCvFilter');if(!slot)return;const data=getData();slot.innerHTML=data.cvs.length?`<select class="select-field" id="jobActiveCvSelect">${data.cvs.map(cv=>`<option value="${cv.id}" ${cv.id===data.activeCvId?'selected':''}>${escapeHtml(cv.name)}</option>`).join('')}</select>`:'Dodaj CV, aby liczyć dopasowanie na podstawie swoich umiejętności.'}
function renderJobs(){if(!$('jobCards'))return;const data=getData();$('roleFilters').innerHTML=ROLES.map(role=>`<label class="filter-check"><input type="checkbox" data-role="${role}" ${selectedRoles.includes(role)?'checked':''}><span>${role}</span><span>${JOBS.filter(j=>jobIndustry(j)===role).length}</span></label>`).join('');$('techFilters').innerHTML=TECHS.map(tech=>`<button class="tech-chip ${selectedTech.includes(tech)?'selected':''}" data-tech="${tech}">${tech}</button>`).join('');$('minMatch').value=minMatch;$('minMatchValue').textContent=minMatch+'%';$('jobSearch').value=jobSearch;$('jobSort').value=jobSort;const list=visibleJobs();$('jobsAvailableCount').textContent=JOBS.filter(j=>!data.matches.some(m=>m.id===j.id)&&!data.rejected.includes(j.id)).length;$('jobsResultCount').textContent=list.length+' '+(list.length===1?'oferta':'ofert');$('jobCards').innerHTML=list.slice(0,1).map(jobCardHtml).join('');$('jobsAvailableCount').textContent=list.length;$('undoSwipe').disabled=!data.lastDecision;$('jobEmpty').classList.toggle('hidden',list.length>0);$('jobEmpty').querySelector('p').textContent='Zmień filtry lub przywróć odrzucone oferty. Match wymaga zgodnej branży i minimum 60%.';$('jobEmpty').querySelector('h3')?.replaceChildren('Brak ofert w kolejce');$('jobCards').classList.toggle('hidden',list.length===0);syncFilterFold();renderCounts()}
function jobCardHtml(job){return `<article class="job-card"><div class="job-card-top"><div class="company-mark">${escapeHtml(job.company[0])}</div><div class="job-card-title"><h3><button type="button" class="job-title-link" data-action="job-details" data-id="${job.id}">${escapeHtml(job.title)}</button></h3><p>${escapeHtml(job.company)}</p></div><button type="button" class="job-score" data-score="${job.id}">${currentActiveCv()?.rawText?.trim()?job.match+'%':'Brak danych'}</button></div><div class="job-details-line"><span>⌖ ${escapeHtml(job.location)}</span><span>◷ ${escapeHtml(job.level)}</span></div><p class="job-description">${escapeHtml(job.description)}</p><div class="job-tags">${job.requirements.map(t=>`<span class="job-tag ${currentActiveCv()&&normaliseSkills(currentActiveCv().skills).some(x=>x.toLowerCase()===t.toLowerCase())?'skill-hit':''}">${escapeHtml(t)}</span>`).join('')}</div><div class="job-card-bottom"><small>${escapeHtml(job.salary)} · ${escapeHtml(job.type)}</small><div class="job-actions"><button class="round-action" data-action="job-details" data-id="${job.id}" title="Szczegóły" aria-label="Szczegóły oferty">↗</button><button class="round-action" data-action="reject-job" data-id="${job.id}" title="Odrzuć" aria-label="Odrzuć ofertę">×</button><button class="round-action accept" data-action="accept-job" data-id="${job.id}" title="Zgłoś zainteresowanie" aria-label="Zgłoś zainteresowanie">♡</button></div></div></article>`}
function commitAccept(id){
  const job = JOBS.find(item => item.id === id);
  if (!job) return;
  const verdict = Match.decision(currentActiveCv(), job);
  if (!verdict.ok) { toast(verdict.reason, 'error'); return; }
  const data = getData();
  if (data.matches.some(item => item.id === id)) return;
  data.rejected = data.rejected.filter(item => item !== id);
  data.matches.unshift({...job, match: verdict.score, matchedAt: new Date().toISOString()});
  data.lastDecision = {id, kind: 'like'};
  setData(data);
  renderAll();
  showMatch(job);
}
function commitReject(id){const data=getData();if(data.rejected.includes(id)||data.matches.some(m=>m.id===id))return;data.rejected.unshift(id);data.lastDecision={id,kind:"reject"};setData(data);renderAll();toast('Oferta została ukryta.')}
function undoMatch(id){const data=getData();data.matches=data.matches.filter(m=>m.id!==id);if(data.lastDecision?.id===id)delete data.lastDecision;setData(data);renderAll();toast('Cofnięto dopasowanie.')}
function renderMatches(){let matches=[...mutualMatches()];const sort=$('matchSort')?.value||'newest';if(sort==='match')matches.sort((a,b)=>b.match-a.match);else matches.sort((a,b)=>new Date(b.matchedAt)-new Date(a.matchedAt));$('matchesList').innerHTML=matches.length?matches.map(m=>`<div class="match-item"><div class="company-mark">${escapeHtml(m.company[0])}</div><div class="match-item-main"><button type="button" class="match-title" data-action="job-details" data-id="${m.id}">${escapeHtml(m.title)}</button><small>${escapeHtml(m.company)} · ${escapeHtml(m.location)} · ${formatDate(m.matchedAt)}</small></div><span class="match-pill">${m.match}%</span><div class="match-actions"><button class="small-action danger" data-action="undo-match" data-id="${m.id}">Cofnij</button></div></div>`).join(''):'<div class="empty-inline">Nie masz jeszcze wspólnych matchy.<br>Polub ofertę. Pojawi się tutaj, gdy pracodawca też ją przyjmie.</div>';renderCounts()}
let offerId = null;
let offerBack = 'jobs';
let employerLogin = null;
let employerBack = 'jobs';

function findJob(id){
  return JOBS.find(job => job.id === id) || getData().matches.find(item => item.id === id) || null;
}

function openOffer(id){
  const job = findJob(id);
  if (!job) return toast('Nie ma takiej oferty.', 'error');
  const current = document.querySelector('.view-section.active')?.id?.replace('view-', '') || 'jobs';
  if (current !== 'offer') offerBack = TITLES[current] ? current : 'jobs';
  offerId = job.id;
  navigate('offer');
}

function openEmployer(login){
  if (!login) return;
  const current = document.querySelector('.view-section.active')?.id?.replace('view-', '') || 'jobs';
  if (current !== 'employer') employerBack = TITLES[current] ? current : (currentUser && currentUser.role === 'admin' ? 'admin' : 'jobs');
  employerLogin = login;
  navigate('employer');
}

function openJobDetails(id){openOffer(id)}

function closeModal(){$('modalBackdrop').classList.add('hidden')}
function renderNotes(){const data=getData();const notes=data.notes.filter(n=>noteFilter==='archived'?n.archived:!n.archived).sort((a,b)=>(Number(b.pinned)-Number(a.pinned))||new Date(b.updatedAt||b.createdAt)-new Date(a.updatedAt||a.createdAt));$('notesList').innerHTML=notes.length?notes.map(n=>`<article class="note-card ${n.pinned?'pinned':''}"><div class="note-card-top"><div><h3>${escapeHtml(n.title||'Bez tytułu')}</h3>${n.pinned?'<span class="pin-label">⌖ PRZYPIĘTA</span>':''}</div></div><p>${escapeHtml(n.text)}</p><div class="note-card-bottom"><small>${formatDate(n.updatedAt||n.createdAt)}</small><div class="note-card-actions"><button data-action="edit-note" data-id="${n.id}">Edytuj</button><button data-action="toggle-archive" data-id="${n.id}">${n.archived?'Przywróć':'Archiwizuj'}</button><button data-action="delete-note" data-id="${n.id}">Usuń</button></div></div></article>`).join(''):'<div class="empty-inline" style="grid-column:1/-1">'+(noteFilter==='archived'?'Archiwum jest puste.':'Nie masz jeszcze notatek. Zapisz pierwszą myśl lub zadanie.')+'</div>';$('notesCountLabel').textContent=notes.length+' '+(notes.length===1?'notatka':'notatek');document.querySelectorAll('[data-note-filter]').forEach(btn=>btn.classList.toggle('active',btn.dataset.noteFilter===noteFilter));renderCounts()}
function resetNoteForm(){$('noteForm').reset();$('noteId').value='';$('noteFormTitle').textContent='Szybka notatka';$('saveNoteBtn').textContent='Zapisz notatkę';$('cancelNoteBtn').classList.add('hidden');setMessage('noteMessage','')}
function saveNote(event){event.preventDefault();const data=getData();const id=$('noteId').value;const text=$('noteText').value.trim();if(!text)return setMessage('noteMessage','Treść notatki nie może być pusta.');const note={id:id||'note-'+Date.now(),title:$('noteTitle').value.trim(),text,pinned:$('notePinned').checked,archived:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};if(id){const old=data.notes.find(n=>n.id===id);note.createdAt=old?.createdAt||note.createdAt;note.archived=!!old?.archived;data.notes=data.notes.map(n=>n.id===id?note:n)}else data.notes.unshift(note);setData(data);renderAll();toast(id?'Notatka została zaktualizowana.':'Notatka została zapisana.')}
function editNote(id){const n=getData().notes.find(note=>note.id===id);if(!n)return;$('noteId').value=n.id;$('noteTitle').value=n.title||'';$('noteText').value=n.text;$('notePinned').checked=!!n.pinned;$('noteFormTitle').textContent='Edytuj notatkę';$('saveNoteBtn').textContent='Zapisz zmiany';$('cancelNoteBtn').classList.remove('hidden');$('noteEditor').scrollIntoView({behavior:'smooth',block:'start'})}
function toggleArchive(id){const data=getData();data.notes=data.notes.map(n=>n.id===id?{...n,archived:!n.archived,updatedAt:new Date().toISOString()}:n);setData(data);renderAll();toast('Zmieniono status notatki.')}
function deleteNote(id){if(!confirm('Usunąć tę notatkę?'))return;const data=getData();data.notes=data.notes.filter(n=>n.id!==id);setData(data);renderAll();toast('Notatka została usunięta.')}
function saveProfile(event){event.preventDefault();const data=getData();const name=$('profileName').value.trim();const email=$('profileEmailInput').value.trim();if(!name)return setMessage('profileMessage','Podaj nazwę wyświetlaną.');if(email&&!/^\S+@\S+\.\S+$/.test(email))return setMessage('profileMessage','Podaj poprawny adres e-mail.');data.profile={...data.profile,displayName:name,email,position:$('profilePosition').value.trim()};for(const k of ['Location','About','Experience','Education','Skills'])data.profile[k.toLowerCase()]=$('profile'+k).value.trim();setData(data);renderIdentity();renderProfile();setMessage('profileMessage','Zapisano zmiany.',true);toast('Profil został zaktualizowany.')}
async function changePassword(event){
  event.preventDefault();
  const form = event.currentTarget;
  const messageId = form.id === 'adminPasswordForm' ? 'adminPasswordMessage' : 'passwordMessage';
  const oldPassword = form.elements.oldPassword.value;
  const next = form.elements.newPassword.value;
  if (!strongPassword(next)) return setMessage(messageId, 'Hasło: minimum 6 znaków, mała i duża litera, cyfra i znak specjalny.');
  try {
    await api('/api/me/password', {method: 'PUT', body: JSON.stringify({oldPassword, newPassword: next})});
    form.reset();
    setMessage(messageId, 'Hasło zostało zmienione.', true);
    toast('Hasło zostało zmienione.');
  } catch (error) {
    setMessage(messageId, error.message);
  }
}

document.addEventListener('click',event=>{const viewBtn=event.target.closest('[data-view]');if(viewBtn){if(viewBtn.tagName==='A')event.preventDefault();navigate(viewBtn.dataset.view);return}const action=event.target.closest('[data-action]');if(action){const {action:kind,id}=action.dataset;if(kind==='preview-cv')previewSaved(id);if(kind==='edit-cv')editCv(id);if(kind==='delete-cv')deleteCv(id);if(kind==='activate-cv')activateCv(id);if(kind==='job-details')openOffer(id);if(kind==='open-employer')openEmployer(action.dataset.login);if(kind==='offer-back')navigate(offerBack||'jobs');if(kind==='edit-offer')editOffer(id);if(kind==='delete-offer')deleteOffer(id);if(kind==='toggle-roles'){roleFilterOpen=!roleFilterOpen;syncFilterFold()}if(kind==='toggle-techs'){techFilterOpen=!techFilterOpen;syncFilterFold()}if(kind==='accept-job'){closeModal();acceptJob(id)}if(kind==='reject-job')rejectJob(id);if(kind==='undo-match'){closeModal();undoMatch(id)}if(kind==='edit-note')editNote(id);if(kind==='toggle-archive')toggleArchive(id);if(kind==='delete-note')deleteNote(id);if(kind==='report-save')saveReport(action);if(kind==='report-block')blockFromReport(action);if(kind==='toggle-block')toggleBlock(action);if(kind==='report-offer')openReportSheet('offer',id);if(kind==='report-profile')openReportSheet('account',action.dataset.login);if(kind==='open-profile')openEmployer(action.dataset.login);if(kind==='open-chat')openChat(action.dataset.login);if(kind==='candidate-pass')decideCandidate(id,false);if(kind==='candidate-take')decideCandidate(id,true);if(kind==='open-cv')openCandidateCv(id);if(kind==='person-back')navigate(employerBack||(currentUser&&currentUser.role==='admin'?'accounts':'jobs'));if(kind==='report-back')backFromReport();if(kind==='send-report')sendReport();return}const tech=event.target.closest('[data-tech]');if(tech){const value=tech.dataset.tech;selectedTech=selectedTech.includes(value)?selectedTech.filter(x=>x!==value):[...selectedTech,value];renderJobs();return}const tab=event.target.closest('[data-auth-tab]');if(tab){clearAuthFields();setAuthMode(tab.dataset.authTab);return}const noteTab=event.target.closest('[data-note-filter]');if(noteTab){noteFilter=noteTab.dataset.noteFilter;renderNotes();return}});
document.addEventListener('change',event=>{if(event.target.matches('[data-role]')){const role=event.target.dataset.role;selectedRoles=event.target.checked?[...selectedRoles,role]:selectedRoles.filter(r=>r!==role);renderJobs()}if(event.target.id==='jobActiveCvSelect'){activateCv(event.target.value)} });
$('authForm').addEventListener('submit',handleAuth);$('offerForm').addEventListener('submit',saveOffer);$('offerCancel').addEventListener('click',resetOfferForm);$('logoutBtn').addEventListener('click',logout);$('profileForm').addEventListener('submit',saveProfile);$('passwordForm').addEventListener('submit',changePassword);$('adminPasswordForm').addEventListener('submit',changePassword);$('chatForm').addEventListener('submit',sendChat);$('cvForm').addEventListener('submit',saveCv);$('cancelCvBtn').addEventListener('click',resetCvForm);$('newCvBtn').addEventListener('click',()=>{navigate('cvs');resetCvForm();$('cvFormPanel').classList.remove('hidden');requestAnimationFrame(()=>{$('cvFormPanel').scrollIntoView({behavior:'smooth',block:'start'});$('cvImport').focus({preventScroll:true})})});$('minMatch').addEventListener('input',event=>{minMatch=Number(event.target.value);$('minMatchValue').textContent=minMatch+'%';renderJobs()});$('jobSearch').addEventListener('input',event=>{jobSearch=event.target.value;renderJobs()});$('jobSort').addEventListener('change',event=>{jobSort=event.target.value;renderJobs()});$('matchSort').addEventListener('change',renderMatches);$('clearFiltersBtn').addEventListener('click',clearFilters);$('emptyClearFilters').addEventListener('click',clearFilters);$('modalClose').addEventListener('click',closeModal);$('modalBackdrop').addEventListener('click',event=>{if(event.target===$('modalBackdrop'))closeModal()});$('mobileMenu').addEventListener('click',()=>$('sidebar').classList.toggle('open'));document.addEventListener('keydown',event=>{if(event.key==='Escape')closeModal()});document.addEventListener('click',event=>{const toggle=event.target.closest('[data-toggle-password]');if(toggle){const input=$(toggle.dataset.togglePassword);input.type=input.type==='password'?'text':'password'}});
function clearFilters(){selectedRoles=[];selectedTech=[];minMatch=0;jobSearch='';jobSort='match';renderJobs()}

// Jedna karta, gesty i cofanie ostatniej decyzji.
$('undoSwipe').addEventListener('click',()=>{const data=getData();const d=data.lastDecision;if(!d)return;data.matches=data.matches.filter(m=>m.id!==d.id);data.rejected=data.rejected.filter(id=>id!==d.id);delete data.lastDecision;setData(data);renderAll();toast('Cofnięto ostatnią decyzję.')});
let drag=null;
const deck=$('jobCards');
deck.addEventListener('pointerdown',e=>{const card=e.target.closest('.job-card');if(!card||e.target.closest('button,a')||e.button!==0)return;drag={card,x:e.clientX,y:e.clientY,id:card.querySelector('[data-action="job-details"]').dataset.id,pointer:e.pointerId};card.setPointerCapture(e.pointerId)});
deck.addEventListener('pointermove',e=>{if(!drag||drag.pointer!==e.pointerId)return;const dx=e.clientX-drag.x;drag.card.style.transform=`translateX(${dx}px) rotate(${dx/22}deg)`;drag.card.dataset.swipe=dx>45?'like':dx< -45?'reject':''});
function endDrag(e,cancel=false){if(!drag||drag.pointer!==e.pointerId)return;const d=drag;drag=null;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!cancel&&Math.abs(dx)>85&&Math.abs(dx)>Math.abs(dy)*1.25){dx>0?acceptJob(d.id):rejectJob(d.id)}else{d.card.style.transform='';delete d.card.dataset.swipe}}
deck.addEventListener('pointerup',e=>endDrag(e));deck.addEventListener('pointercancel',e=>endDrag(e,true));
document.addEventListener('keydown',e=>{if(!currentUser||!$('view-jobs').classList.contains('active')||!$('modalBackdrop').classList.contains('hidden')||e.target.closest('input,textarea,select,button')||e.repeat)return;const job=visibleJobs()[0];if(job&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();e.key==='ArrowRight'?acceptJob(job.id):rejectJob(job.id)}});
window.addEventListener('DOMContentLoaded', async () => {
  $('year').textContent = new Date().getFullYear();
  $('appYear').textContent = new Date().getFullYear();
  clearAuthFields();
  setAuthMode('login');
  try {
    await enterApp();
  } catch (error) {
    $('authView').classList.remove('hidden');
    $('appView').classList.add('hidden');
    if (error.status === 503) setMessage('authMessage', error.message);
  }
});

function validEmail(v){return /^[^\s@]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(v)&&v.length<=254}
const rules=[['Minimum 6 znaków',v=>v.length>=6],['Mała litera',v=>/\p{Ll}/u.test(v)],['Duża litera',v=>/\p{Lu}/u.test(v)],['Cyfra',v=>/\d/.test(v)],['Znak specjalny',v=>/[^\p{L}\p{N}\s]/u.test(v)]];
function strongPassword(v){return rules.every(r=>r[1](v))}
function updateRules(){const value=$('authPassword').value;$('passwordRules').replaceChildren(...rules.map(([label,test])=>{const item=document.createElement('span');const ok=test(value);item.className=ok?'is-met':'';item.textContent=(ok?'✓ ':'○ ')+label;return item}))}
$('authPassword').addEventListener('input',updateRules);
let swiping=false;
function swipe(id,like){if(swiping)return;const card=deck.querySelector('.job-card');if(!card||card.querySelector('[data-action="job-details"]').dataset.id!==id){if(like)commitAccept(id);else commitReject(id);return}swiping=true;const user=currentUser;card.dataset.swipe=like?'like':'reject';card.style.transition='transform 650ms cubic-bezier(.2,.7,.3,1), opacity 650ms';requestAnimationFrame(()=>{card.style.transform=`translateX(${like?650:-650}px) rotate(${like?22:-22}deg)`;card.style.opacity='0.15'});setTimeout(()=>{swiping=false;if(currentUser===user){if(like)commitAccept(id);else commitReject(id)}},660)}
function acceptJob(id){swipe(id,true)} function rejectJob(id){swipe(id,false)}
function showMatch(job){$('modalContent').innerHTML=`<div class="match-celebration"><div class="match-heart">♥</div><h2 id="modalTitle">Zgłoszenie wysłane</h2><p>Pracodawca dostanie Twoje CV przy tej ofercie.</p><h3>${escapeHtml(job.title)}</h3><p>${escapeHtml(job.company)} · ${scoreJob(job)}%</p><p>Match pojawi się w „Moje matche”, gdy pracodawca też ją przyjmie.</p><button class="button button-primary" id="keepSwiping">Odkrywaj dalej</button></div>`;$('modalBackdrop').classList.remove('hidden');$('keepSwiping').onclick=closeModal}
function setTheme(dark){document.documentElement.classList.toggle('dark',dark);localStorage.setItem('jobmatch_theme',dark?'dark':'light');$('themeToggle').textContent=dark?'☀ Tryb jasny':'☾ Tryb ciemny'}
setTheme(localStorage.getItem('jobmatch_theme')==='dark');$('themeToggle').onclick=()=>{const change=()=>setTheme(!document.documentElement.classList.contains('dark'));if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(change);else change()};
let pendingFile=null, previewUrl=null, importVersion=0;
function documentDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open('jobmatch_documents',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function documentOp(id,mode,operation){const db=await documentDb();const key=currentUser.login+':'+id;return new Promise((resolve,reject)=>{const tx=db.transaction('files',mode);const req=operation(tx.objectStore('files'),key);tx.oncomplete=()=>{db.close();resolve(req.result)};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||req.error)}})}
const getDocument=id=>documentOp(id,'readonly',(s,k)=>s.get(k));
const putDocument=(id,file)=>documentOp(id,'readwrite',(s,k)=>s.put(file,k));
const removeDocument=id=>documentOp(id,'readwrite',(s,k)=>s.delete(k));
function clearDocument(){importVersion++;pendingFile=null;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('cvPreview').replaceChildren();$('cvPreview').classList.add('hidden');$('cvRaw').value='';updateResume();$('importStatus').textContent='Wybierz dokument (do 10 MB).';$('saveCvBtn').disabled=false}
function showDocument(file,host){host.replaceChildren();host.classList.remove('hidden');const url=URL.createObjectURL(file);const link=document.createElement('a');link.href=url;link.download=file.name;link.textContent='Pobierz oryginał: '+file.name;host.append(link);return url}
async function loadDocument(id){const version=importVersion;try{const file=await getDocument(id);if(version!==importVersion)return;if(file){previewUrl=showDocument(file,$('cvPreview'));$('importStatus').textContent='Zapisany dokument: '+file.name}else $('importStatus').textContent='Starsze CV nie ma pliku. Wgraj dokument.'}catch(e){$('importStatus').textContent='Nie można odczytać zapisanego pliku.'}}
let modalDocumentUrl;
async function previewSaved(id){const cv=getData().cvs.find(c=>c.id===id);if(!cv)return;const file=await getDocument(id).catch(()=>null);if(modalDocumentUrl)URL.revokeObjectURL(modalDocumentUrl);$('modalContent').innerHTML=`<h2>${escapeHtml(cv.name)}</h2><div id="savedDocument" class="document-preview"></div><h3>Stanowisko i umiejętności</h3><p>${escapeHtml(cv.position)} · ${escapeHtml(cv.industry)}</p><p>${escapeHtml(cv.skills)}</p><h3>Tekst po edycji</h3><pre class="cv-text">${escapeHtml(cv.rawText||'')}</pre><button class="button button-primary" id="editPreview">Edytuj dane CV</button>`;if(file)modalDocumentUrl=showDocument(file,$('savedDocument'));else $('savedDocument').textContent='Brak oryginalnego pliku — wgraj go podczas edycji.';$('modalBackdrop').classList.remove('hidden');$('editPreview').onclick=()=>{closeModal();editCv(id)}}
$('cvImport').addEventListener('change',async()=>{const file=$('cvImport').files[0];if(!file)return;const version=++importVersion;const status=$('importStatus');if(file.size>10*1024*1024||! /\.(pdf|docx|txt)$/i.test(file.name)){status.textContent='Wybierz PDF, DOCX lub TXT do 10 MB.';return}pendingFile=file;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=showDocument(file,$('cvPreview'));$('cvName').value=file.name.replace(/\.[^.]+$/,'');$('cvRaw').value='';updateResume();status.textContent='Plik wczytany. Trwa odczyt tekstu…';$('saveCvBtn').disabled=true;try{let text;if(/\.txt$/i.test(file.name))text=await file.text();else{const health=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!health.ok||!(health.headers.get('content-type')||'').includes('application/json')||(await health.json()).version!==9)throw Error('Uruchom serwer JobMatch v9 (npm start) i otwórz http://localhost:3001.');const response=await fetch('/extract-cv?name='+encodeURIComponent(file.name),{method:'POST',body:file,signal:AbortSignal.timeout(25000)});if(response.status===404)throw Error('Brak endpointu CV. Otwórz http://localhost:3001 po uruchomieniu npm start.');if(!response.ok)throw Error(await response.text());text=(await response.json()).text}if(version!==importVersion)return;if(!text.trim())throw Error('Dokument nie zawiera tekstu (możliwy skan).');$('cvRaw').value=text;updateResume();const skills=[...new Set(JOBS.flatMap(j=>j.requirements||[]))].filter(t=>{const esc=t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp('(^|[^\\p{L}\\p{N}])'+esc+'(?=$|[^\\p{L}\\p{N}])','iu').test(text)});$('cvSkills').value=skills.join(', ');const industry=inferIndustry(text);if(industry!=='Inne')$('cvIndustry').value=industry;status.textContent='Plik wczytany i tekst odczytany. Sprawdź sekcje i zapisz.'}catch(e){if(version===importVersion)status.textContent='Plik wczytany. Nie udało się odczytać tekstu: '+e.message+' Możesz uzupełnić sekcje ręcznie.'}finally{if(version===importVersion)$('saveCvBtn').disabled=false}});
$('profilePhoto').addEventListener('change',async()=>{const f=$('profilePhoto').files[0];if(!f||!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>1024*1024)return toast('Wybierz zdjęcie PNG, JPEG lub WebP do 1 MB.','error');const reader=new FileReader();reader.onload=()=>{if(!currentUser)return;const data=getData();data.profile.photo=reader.result;try{setData(data);renderIdentity();toast('Zapisano zdjęcie.')}catch{toast('Brak miejsca w pamięci przeglądarki.','error')}};reader.readAsDataURL(f)});

function analyseDocument(text,cv){
 const norm=x=>String(x||'').toLowerCase().replace(/front[- ]end/g,'frontend').replace(/back[- ]end/g,'backend');
 const t=norm(text); const skills=[...new Set(JOBS.flatMap(j=>j.requirements||[]))].filter(k=>{const escaped=norm(k).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp('(^|[^\\p{L}\\p{N}])'+escaped+'(?=$|[^\\p{L}\\p{N}])','u').test(t)});
 const ranked=JOBS.map(j=>({j,n:(j.requirements||[]).filter(k=>skills.includes(k)).length, title:t.includes(norm(j.title))})).sort((a,b)=>Number(b.title)-Number(a.title)||b.n-a.n);
 const best=ranked[0]; const known=best&&(best.title||best.n>=2); const industry=known?jobIndustry(best.j):inferIndustry(t); return {skills:skills.join(', '),industry,position:best?.title?best.j.title:'Stanowisko niepotwierdzone'};
}
$('resetRejected').onclick=()=>{const data=getData();data.rejected=[];delete data.lastDecision;setData(data);clearFilters();toast('Przywrócono odrzucone oferty.')};

function resumeHTML(text){return String(text||'').split(/\n/).map(line=>{const t=line.trim();if(!t)return '<div class="resume-space"></div>';if(/^(doswiadczenie|edukacja|wyksztalcenie|umiejetnosci|certyfikaty|jezyki|podsumowanie|experience|education|skills|languages|certificates)( zawodowe)?[: ]*$/i.test(normCV(t)))return '<h3>'+escapeHtml(t)+'</h3>';return '<p>'+escapeHtml(t)+'</p>'}).join('')}
function sectionKey(t){return normCV(t).trim().replace(/[:]+$/,'').replace(/ zawodowe$/,'')}
function updateResume(){const host=$('cvSections');if(!host)return;host.replaceChildren();const groups=[{title:sectionNames[0],body:[]}];for(const line of $('cvRaw').value.split(/\n/)){const key=sectionKey(line.replace(/^## /,''));const name=sectionNames.find(n=>sectionKey(n)===key)||({edukacja:'Wykształcenie',experience:'Doświadczenie',education:'Wykształcenie',skills:'Umiejętności',languages:'Języki',certificates:'Certyfikaty'})[key];if(name){if(groups.length===1&&!groups[0].body.join('').trim()&&groups[0].title===name)continue;groups.push({title:name,body:[]})}else if(line.startsWith('## ')){groups.push({title:line.slice(3),body:[]})}else groups.at(-1).body.push(line)}for(const name of sectionNames)if(!groups.some(g=>g.title===name))groups.push({title:name,body:[]});for(const g of groups)addSection(g.title,g.body.join('\n').trim());}
function syncSections(){ $('cvRaw').value=[...$('cvSections').children].map(el=>{const title=el.querySelector('input').value.trim(),body=el.querySelector('textarea').value.trim();return body?'## '+(title||'Inne')+'\n'+body:''}).filter(Boolean).join('\n\n');}
function addSection(title='',body=''){const el=document.createElement('details');el.className='cv-edit-section';el.open=!!body;el.innerHTML='<summary></summary><div class="cv-edit-fields"><label>Nazwa sekcji<input class="field"></label><label>Treść<textarea class="field" rows="5"></textarea></label><div class="cv-section-actions"><button type="button" class="button button-ghost" data-move="up">↑</button><button type="button" class="button button-ghost" data-move="down">↓</button><button type="button" class="button button-danger" data-remove>Usuń sekcję</button></div></div>';const input=el.querySelector('input');input.value=title;el.querySelector('textarea').value=body;el.querySelector('summary').textContent=title||'Nowa sekcja';el.addEventListener('input',()=>{el.querySelector('summary').textContent=input.value||'Nowa sekcja';syncSections()});el.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-remove')){if(!confirm('Usunąć sekcję?'))return;el.remove()}else if(b.dataset.move==='up'&&el.previousElementSibling)el.parentNode.insertBefore(el,el.previousElementSibling);else if(b.dataset.move==='down'&&el.nextElementSibling)el.parentNode.insertBefore(el.nextElementSibling,el);syncSections()};$('cvSections').append(el);return el;}
$('addCvSection').onclick=()=>{const el=addSection();el.open=true;el.querySelector('input').focus()};
$('resumePrint').onclick=()=>{const w=window.open('','_blank');if(!w)return toast('Zezwól na otwieranie okien.','error');w.document.write('<!doctype html><html lang="pl"><meta charset="utf-8"><title>CV</title><style>body{font:12pt Arial;color:#222;margin:20mm}h3{border-bottom:1px solid #ccc;padding-bottom:5px}p{margin:4px 0;white-space:pre-wrap}.resume-space{height:8px}@page{size:A4;margin:15mm}</style>'+resumeHTML($('cvRaw').value));w.document.close();w.focus();w.print()};
document.addEventListener('click',e=>{const b=e.target.closest('[data-score]');if(!b)return;const job=JOBS.find(j=>j.id===b.dataset.score);if(!job)return;const m=matchInfo(job);$('modalContent').innerHTML='<h2>Jak obliczono dopasowanie?</h2><p>'+m.score+'% — '+m.hit.length+' z '+(m.hit.length+m.missing.length)+' wymagań znalezionych w CV.</p><h3>Rozpoznane</h3><p>'+escapeHtml(m.hit.join(', ')||'Brak')+'</p><h3>Niepotwierdzone</h3><p>'+escapeHtml(m.missing.join(', ')||'Brak')+'</p><p>To zgodność tekstowa, nie szansa zatrudnienia. Brak wzmianki nie oznacza braku kompetencji.</p>';$('modalBackdrop').classList.remove('hidden')});
$('recoverySetup').onclick = async () => {
  if (!currentUser) return;
  const password = prompt('Potwierdź obecne hasło');
  if (!password) return;
  try {
    const body = await api('/api/auth/recovery', {method: 'POST', body: JSON.stringify({password})});
    prompt('Zapisz kod odzyskiwania konta w bezpiecznym miejscu. Nie jest wysyłany e-mailem.', body.recoveryCode);
    toast('Zapisano nowy kod odzyskiwania.');
  } catch (error) {
    toast(error.message, 'error');
  }
};
$('recoverAccount').onclick = async () => {
  const email = prompt('Podaj e-mail użyty podczas rejestracji');
  if (!email) return;
  const code = prompt('Podaj zapisany kod odzyskiwania');
  if (!code) return;
  try {
    const known = await api('/api/auth/recover', {method: 'POST', body: JSON.stringify({email, code})});
    const next = prompt('Twój login: ' + known.login + '. Wpisz nowe hasło lub anuluj, aby tylko odzyskać login.');
    if (next === null) return setMessage('authMessage', 'Login: ' + known.login, true);
    if (!strongPassword(next)) return setMessage('authMessage', 'Nowe hasło nie spełnia wymagań.');
    const done = await api('/api/auth/recover', {method: 'POST', body: JSON.stringify({email, code, newPassword: next})});
    prompt('Nowy kod odzyskiwania. Poprzedni przestaje działać.', done.recoveryCode);
    setMessage('authMessage', 'Hasło zmienione. Login: ' + done.login, true);
  } catch (error) {
    setMessage('authMessage', error.message);
  }
};
updateResume();

window.addEventListener('pagehide', () => {
  if (!currentUser || !appState) return;
  fetch('/api/state', {method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify(statePayload(appState)), keepalive: true});
});

const REPORT_REASONS = {
  offer: [
    ['Fałszywa oferta', 'Ta oferta wygląda na nieprawdziwą.'],
    ['Treść wprowadza w błąd', 'Opis oferty wprowadza w błąd.'],
    ['Spam albo reklama', 'Oferta to spam albo reklama.'],
    ['Inne', '']
  ],
  account: [
    ['Fałszywe konto', 'To konto wygląda na fałszywe.'],
    ['Podszywanie się', 'To konto podszywa się pod kogoś innego.'],
    ['Spam', 'Profil służy do spamu.'],
    ['Inne', '']
  ]
};
let reportDraft = null;

function openReportSheet(kind, target){
  const reasons = REPORT_REASONS[kind];
  if (!reasons || !target) return;
  reportDraft = {kind, target};
  const options = reasons.map(([label], index) => `<label class="report-reason"><input type="radio" name="reportReason" value="${index}"${index ? '' : ' checked'}> ${escapeHtml(label)}</label>`).join('');
  $('modalContent').innerHTML = `<span class="eyebrow">ZGŁOSZENIE</span><h2 id="modalTitle">${kind === 'offer' ? 'Zgłoś ofertę' : 'Zgłoś profil'}</h2><p class="modal-subtitle">${escapeHtml(target)}</p><div class="report-reasons">${options}</div><label class="field-label" for="reportNote">Dopisek</label><textarea id="reportNote" class="field" rows="3" maxlength="2000" placeholder="Przy „Inne” opisz sprawę, minimum 10 znaków."></textarea><div class="modal-footer"><button type="button" class="button button-ghost" data-action="report-back">Wróć</button><button type="button" class="button button-secondary" data-view="reports">Twoje zgłoszenia</button><button type="button" class="button button-primary" data-action="send-report">Wyślij</button></div>`;
  $('modalBackdrop').classList.remove('hidden');
}

function backFromReport(){
  const draft = reportDraft;
  if (!draft) return closeModal();
  if (draft.kind === 'offer') openOffer(draft.target);
  else openPublicProfile(draft.target);
}

async function sendReport(){
  if (!reportDraft) return;
  const reasons = REPORT_REASONS[reportDraft.kind];
  const picked = document.querySelector('input[name="reportReason"]:checked');
  if (!picked) return toast('Wybierz powód.', 'error');
  const [label, preset] = reasons[Number(picked.value)];
  const note = $('reportNote').value.trim();
  if (label === 'Inne' && note.length < 10) return toast('Przy „Inne” dopisek musi mieć co najmniej 10 znaków.', 'error');
  const body = note ? label + '. ' + note : preset;
  try {
    const saved = await api('/api/reports', {method: 'POST', body: JSON.stringify({
      category: reportDraft.kind === 'offer' ? 'offer' : 'account',
      target: reportDraft.target,
      body
    })});
    closeModal();
    toast('Zgłoszenie wysłane. Zostało ' + saved.remaining + ' z ' + saved.limit + ' dzisiaj.');
    navigate('reports');
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function openPublicProfile(login){
  try {
    const data = await api('/api/profiles/' + encodeURIComponent(login));
    const profile = data.profile;
    const lines = [
      ['Stanowisko', profile.position],
      ['Lokalizacja', profile.location],
      ['O mnie', profile.about],
      ['Doświadczenie', profile.experience],
      ['Wykształcenie', profile.education],
      ['Umiejętności', profile.skills]
    ].filter(([, value]) => value).map(([label, value]) => `<div class="modal-section"><h3>${label}</h3><p>${escapeHtml(value)}</p></div>`).join('');
    const report = currentUser.role === 'admin' ? '' : `<button type="button" class="button button-ghost" data-action="report-profile" data-login="${escapeHtml(profile.login)}">Zgłoś profil</button>`;
    $('modalContent').innerHTML = `<span class="eyebrow">${profile.role === 'employer' ? 'PRACODAWCA' : 'PROFIL'}</span><h2 id="modalTitle">${escapeHtml(profile.displayName)}</h2><p class="modal-subtitle">@${escapeHtml(profile.login)}</p>${lines}<div class="modal-footer"><button class="button button-ghost" id="modalCloseSecondary">Zamknij</button>${report}</div>`;
    $('modalBackdrop').classList.remove('hidden');
    $('modalCloseSecondary').addEventListener('click', closeModal);
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function loadOtherProfiles(){
  const panel = $('otherProfilesPanel');
  if (!currentUser || currentUser.role === 'admin') {
    panel.classList.add('hidden');
    return;
  }
  try {
    const data = await api('/api/profiles');
    panel.classList.remove('hidden');
    $('otherProfiles').innerHTML = data.profiles.length ? data.profiles.map(profile => `<button type="button" class="account-row" data-action="open-profile" data-login="${escapeHtml(profile.login)}"><div><strong>${escapeHtml(profile.displayName)}</strong><small>@${escapeHtml(profile.login)} · ${escapeHtml(profile.position || (profile.role === 'employer' ? 'pracodawca' : 'pracownik'))}</small></div></button>`).join('') : '<div class="empty-inline">Nie ma innych profili.</div>';
  } catch (error) {
    panel.classList.add('hidden');
  }
}

async function loadReports(){
  try {
    const data = await api('/api/reports');
    const admin = currentUser.role === 'admin';
    $('reportHeading').textContent = admin ? 'Kolejka zgłoszeń' : 'Twoje zgłoszenia';
    $('reportLead').textContent = admin ? 'Status i blokadę ustawiasz tutaj.' : 'Tu widać status, także po zgłoszeniu fałszywego konta. Odpowiedź admina jest pod treścią.';
    $('reportListTitle').textContent = admin ? 'Wszystkie zgłoszenia' : 'Twoje zgłoszenia';
    $('reportList').innerHTML = data.reports.length ? data.reports.map(reportCard).join('') : '<div class="empty-inline">' + (admin ? 'Brak zgłoszeń.' : 'Nie masz zgłoszeń. Fałszywe konto zgłaszasz z jego profilu, ofertę ze strony oferty.') + '</div>';
  } catch (error) {
    toast(error.message, 'error');
  }
}

function reportCard(row){
  const bits = [];
  if (row.category === 'account' && row.target) bits.push(`<button type="button" class="ticket-link" data-action="open-profile" data-login="${escapeHtml(row.target)}">@${escapeHtml(row.target)}</button>`);
  else if (row.category === 'offer' && row.target) bits.push(`<button type="button" class="ticket-link" data-action="job-details" data-id="${escapeHtml(row.target)}">${escapeHtml(row.target)}</button>`);
  if (currentUser.role === 'admin' && row.reporter) bits.push(`od <button type="button" class="ticket-link" data-action="open-profile" data-login="${escapeHtml(row.reporter)}">@${escapeHtml(row.reporter)}</button>`);
  const head = `<div class="ticket-top"><div><strong>${escapeHtml(REPORT_LABELS[row.category] || row.category)}</strong><small>${bits.length ? ' · ' + bits.join(' · ') : ''}</small></div><span class="${row.status === 'open' ? 'badge-open' : ''}">${escapeHtml(STATUS_LABELS[row.status] || row.status)}</span></div>`;
  const text = `<p>${escapeHtml(row.body)}</p><small>${formatDate(row.createdAt)}</small>`;
  if (currentUser.role !== 'admin') {
    const reply = row.reply ? `<p><strong>Odpowiedź:</strong> ${escapeHtml(row.reply)}</p>` : '';
    return `<article class="ticket">${head}${text}${reply}</article>`;
  }
  const options = ['open', 'progress', 'closed'].map(status => `<option value="${status}"${status === row.status ? ' selected' : ''}>${STATUS_LABELS[status]}</option>`).join('');
  let block = '';
  if (row.category === 'account' && row.targetRole && row.targetRole !== 'admin') {
    block = row.targetBlocked
      ? '<span class="badge-blocked">Konto zablokowane</span>'
      : `<button type="button" class="button button-danger" data-action="report-block" data-id="${row.id}">Zablokuj konto</button>`;
  } else if (row.category === 'account') {
    block = '<small>Nie ma takiego konta albo to administrator.</small>';
  }
  return `<article class="ticket" data-id="${row.id}">${head}${text}<label class="field-label">Status</label><select class="field" data-report-status>${options}</select><label class="field-label">Odpowiedź</label><textarea class="field" data-report-reply rows="2">${escapeHtml(row.reply)}</textarea><div class="ticket-actions"><button type="button" class="button button-secondary" data-action="report-save" data-id="${row.id}">Zapisz</button>${block}</div></article>`;
}

async function saveReport(button){
  const card = button.closest('.ticket');
  try {
    await api('/api/reports/' + button.dataset.id, {method: 'PATCH', body: JSON.stringify({
      status: card.querySelector('[data-report-status]').value,
      reply: card.querySelector('[data-report-reply]').value
    })});
    toast('Zapisano zgłoszenie.');
    loadReports();
  } catch (error) {
    if (error.status !== 403) toast(error.message, 'error');
  }
}

async function blockFromReport(button){
  const card = button.closest('.ticket');
  try {
    await api('/api/reports/' + button.dataset.id, {method: 'PATCH', body: JSON.stringify({
      status: card.querySelector('[data-report-status]').value,
      reply: card.querySelector('[data-report-reply]').value,
      block: true
    })});
    toast('Konto zostało zablokowane.');
    loadReports();
  } catch (error) {
    if (error.status !== 403) toast(error.message, 'error');
  }
}

async function loadAdminHome(){
  try {
    const [accounts, reports] = await Promise.all([api('/api/admin/accounts'), api('/api/reports')]);
    const blocked = [...accounts.users, ...accounts.employers].filter(row => row.blocked).length;
    const open = reports.reports.filter(row => row.status !== 'closed').length;
    $('adminReportCount').textContent = open;
    $('adminUserCount').textContent = accounts.users.length;
    $('adminEmployerCount').textContent = accounts.employers.length;
    $('adminBlockedCount').textContent = blocked;
  } catch (error) {
    if (error.status !== 403) toast(error.message, 'error');
  }
}

async function loadAccounts(){
  try {
    const data = await api('/api/admin/accounts');
    const blocked = [...data.users, ...data.employers].filter(row => row.blocked);
    $('accountUserCount').textContent = countLabel(data.users.length);
    $('accountEmployerCount').textContent = countLabel(data.employers.length);
    $('accountUsers').innerHTML = data.users.map(accountRow).join('') || '<div class="empty-inline">Brak użytkowników.</div>';
    $('accountEmployers').innerHTML = data.employers.map(accountRow).join('') || '<div class="empty-inline">Brak pracodawców.</div>';
    $('blockedCount').textContent = countLabel(blocked.length);
    $('blockedAccounts').innerHTML = blocked.map(accountRow).join('') || '<div class="empty-inline">Nie ma zablokowanych kont.</div>';
  } catch (error) {
    if (error.status === 403) return;
    toast(error.message, 'error');
  }
}

function countLabel(n){const mod10=n%10, mod100=n%100;const word=n===1?'konto':(mod10>=2&&mod10<=4&&(mod100<12||mod100>14)?'konta':'kont');return n+' '+word}
function accountRow(row){
  const state = row.blocked ? '<span class="badge-blocked">Zablokowane</span>' : '<small>Aktywne</small>';
  const label = row.blocked ? 'Odblokuj' : 'Zablokuj';
  return `<div class="account-row"><div><button type="button" class="ticket-link" data-action="open-profile" data-login="${escapeHtml(row.login)}">${escapeHtml(row.displayName)}</button><small>@${escapeHtml(row.login)} · ${escapeHtml(row.email)}</small></div><div class="ticket-actions">${state}<button type="button" class="button ${row.blocked ? 'button-secondary' : 'button-danger'}" data-action="toggle-block" data-login="${escapeHtml(row.login)}" data-blocked="${row.blocked ? '1' : '0'}">${label}</button></div></div>`;
}

async function toggleBlock(button){
  const blocked = button.dataset.blocked !== '1';
  try {
    await api('/api/admin/accounts/block', {method: 'POST', body: JSON.stringify({login: button.dataset.login, blocked})});
    toast(blocked ? 'Konto zostało zablokowane.' : 'Konto zostało odblokowane.');
    loadAccounts();
  } catch (error) {
    if (error.status !== 403) toast(error.message, 'error');
  }
}

function syncFilterFold(){
  const roles = $('roleFilters');
  const techs = $('techFilters');
  if (roles) roles.classList.toggle('is-collapsed', !roleFilterOpen);
  if (techs) techs.classList.toggle('is-collapsed', !techFilterOpen);
  const roleBtn = $('toggleRoles');
  const techBtn = $('toggleTechs');
  if (roleBtn) {
    roleBtn.hidden = ROLES.length <= 6;
    roleBtn.textContent = roleFilterOpen ? 'Zwiń' : 'Rozwiń';
  }
  if (techBtn) {
    techBtn.hidden = TECHS.length <= 8;
    techBtn.textContent = techFilterOpen ? 'Zwiń' : 'Rozwiń';
  }
}

function renderOfferPage(){
  const root = $('offerPage');
  const job = findJob(offerId);
  if (!job || !root) {
    if (root) root.innerHTML = '<div class="empty-inline">Nie ma takiej oferty.</div>';
    return;
  }
  const info = matchInfo(job);
  const hasCv = Boolean(currentActiveCv()?.rawText?.trim());
  const mine = currentUser.role === 'employer' && job.employerLogin === currentUser.login;
  const tags = list => (list || []).map(item => `<span class="skill-tag">${escapeHtml(item)}</span>`).join('') || '<span class="skill-tag">Brak</span>';
  const facts = [job.salary, job.type, job.level && job.level !== job.type ? job.level : ''].filter(Boolean);
  const employer = job.employerLogin
    ? `<button type="button" class="button button-secondary" data-action="open-employer" data-login="${escapeHtml(job.employerLogin)}">Pracodawca: ${escapeHtml(job.employerName || job.employerLogin)}</button>`
    : '';
  const report = currentUser.role !== 'admin' && !mine
    ? `<button type="button" class="button button-ghost" data-action="report-offer" data-id="${escapeHtml(job.id)}">Zgłoś ofertę</button>`
    : '';
  const liked = getData().matches.some(item => item.id === job.id);
  const decide = currentUser.role === 'user'
    ? (liked
      ? `<button type="button" class="button button-danger" data-action="undo-match" data-id="${escapeHtml(job.id)}">Cofnij dopasowanie</button>`
      : `<button type="button" class="button button-primary" data-action="accept-job" data-id="${escapeHtml(job.id)}">Jestem zainteresowany</button>`)
    : '';
  const edit = mine ? `<button type="button" class="button button-secondary" data-action="edit-offer" data-id="${escapeHtml(job.id)}">Edytuj ofertę</button>` : '';
  const score = currentUser.role === 'user'
    ? (hasCv
      ? `<p class="offer-score">Dopasowanie <strong>${info.score}%</strong></p><p>Trafione: ${info.hit.length ? info.hit.map(escapeHtml).join(', ') : 'brak'}.</p><p>Brakuje: ${info.missing.length ? info.missing.map(escapeHtml).join(', ') : 'nic'}.</p>`
      : '<p>Dodaj CV, żeby policzyć dopasowanie.</p>')
    : '';
  if ($('offerEyebrow')) $('offerEyebrow').textContent = job.industry || job.category || 'OFERTA';
  if ($('offerHeading')) $('offerHeading').textContent = job.title;
  if ($('offerLead')) $('offerLead').textContent = [job.company, job.location].filter(Boolean).join(' · ');
  root.innerHTML = `<section class="panel offer-sheet"><div class="offer-facts">${facts.map(item => `<span>${escapeHtml(item)}</span>`).join('')}</div><h2>O stanowisku</h2><p class="offer-copy">${escapeHtml(job.description)}</p><h2>Wymagane umiejętności</h2><div class="skill-tags">${tags(job.requirements)}</div><h2>Dodatkowym atutem będą</h2><div class="skill-tags">${tags(job.nice)}</div>${score}<div class="offer-actions">${employer}${edit}${decide}${report}</div></section>`;
  $('pageTitle').textContent = job.title;
}

async function renderEmployerPage(){
  const root = $('employerPage');
  if (!root || !employerLogin) return;
  try {
    const data = await api('/api/profiles/' + encodeURIComponent(employerLogin));
    const profile = data.profile;
    const person = profile.role === 'employer';
    if ($('personEyebrow')) $('personEyebrow').textContent = person ? 'PRACODAWCA' : 'PROFIL';
    if ($('personHeading')) $('personHeading').textContent = profile.displayName;
    if ($('personLead')) $('personLead').textContent = '@' + profile.login + (profile.blocked ? ' · konto zablokowane' : '');
    const offers = JOBS.filter(job => job.employerLogin === profile.login);
    const blocks = [
      ['Stanowisko', profile.position],
      ['Lokalizacja', profile.location],
      ['O mnie', profile.about],
      ['Doświadczenie', profile.experience],
      ['Wykształcenie', profile.education],
      ['Umiejętności', profile.skills]
    ].filter(([, value]) => value).map(([label, value]) => `<h3>${label}</h3><p>${escapeHtml(value)}</p>`).join('');
    const report = currentUser.role !== 'admin' && currentUser.login !== profile.login
      ? `<button type="button" class="button button-ghost" data-action="report-profile" data-login="${escapeHtml(profile.login)}">Zgłoś profil</button>`
      : '';
    const write = (currentUser.role === 'user' && profile.role === 'employer') || (currentUser.role === 'employer' && profile.role === 'user')
      ? `<button type="button" class="button button-secondary" data-action="open-chat" data-login="${escapeHtml(profile.login)}">Napisz</button>`
      : '';
    const list = offers.length
      ? offers.map(job => `<button type="button" class="account-row" data-action="job-details" data-id="${escapeHtml(job.id)}"><div><strong>${escapeHtml(job.title)}</strong><small>${escapeHtml(job.company)} · ${escapeHtml(job.location)}</small></div></button>`).join('')
      : '<div class="empty-inline">To konto nie ma opublikowanych ofert.</div>';
    const body = blocks || '<p>Profil nie ma uzupełnionych pól.</p>';
    const offersPanel = person ? `<section class="panel"><div class="panel-heading"><div><h2>Oferty</h2><p>${offers.length} ${offers.length === 1 ? 'ogłoszenie' : 'ogłoszeń'}</p></div></div><div class="profile-directory">${list}</div></section>` : '';
    root.innerHTML = `<section class="panel offer-sheet">${body}<div class="offer-actions">${write}${report}</div></section>${offersPanel}`;
    $('pageTitle').textContent = profile.displayName;
  } catch (error) {
    root.innerHTML = `<div class="empty-inline">${escapeHtml(error.message)}</div>`;
  }
}

function offerPayload(){
  const current = findJob($('offerEditId').value);
  return {
    title: $('offerTitle').value,
    company: $('offerCompany').value,
    location: $('offerLocation').value,
    salary: $('offerSalary').value,
    type: $('offerType').value,
    level: $('offerLevel').value,
    industry: $('offerIndustry').value,
    category: current?.category || $('offerIndustry').value,
    requirements: $('offerRequirements').value,
    nice: $('offerNice').value,
    description: $('offerDescription').value
  };
}

function resetOfferForm(){
  if (!$('offerForm')) return;
  $('offerForm').reset();
  $('offerEditId').value = '';
  $('offerCompany').value = 'Firma demonstracyjna';
  $('offerFormTitle').textContent = 'Nowa oferta';
  setMessage('offerMessage', '');
}

function editOffer(id){
  const job = findJob(id);
  if (!job) return;
  navigate('my-offers');
  $('offerEditId').value = job.id;
  $('offerTitle').value = job.title || '';
  $('offerCompany').value = job.company || '';
  $('offerLocation').value = job.location || '';
  $('offerSalary').value = job.salary || '';
  $('offerType').value = job.type || '';
  $('offerLevel').value = job.level || '';
  $('offerIndustry').value = job.industry || 'Inne';
  $('offerRequirements').value = (job.requirements || []).join(', ');
  $('offerNice').value = (job.nice || []).join(', ');
  $('offerDescription').value = job.description || '';
  $('offerFormTitle').textContent = 'Edytuj ofertę';
  $('offerForm').scrollIntoView({behavior: 'smooth', block: 'start'});
}

function rememberJob(job){
  const index = JOBS.findIndex(item => item.id === job.id);
  if (index >= 0) JOBS[index] = {...JOBS[index], ...job};
  else JOBS.unshift(job);
  TECHS = [...new Set(JOBS.flatMap(item => item.tags || []))];
}

async function saveOffer(event){
  event.preventDefault();
  const id = $('offerEditId').value;
  try {
    const saved = await api(id ? '/api/employer/offers/' + encodeURIComponent(id) : '/api/employer/offers', {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(offerPayload())
    });
    rememberJob(saved.offer);
    resetOfferForm();
    setMessage('offerMessage', id ? 'Zapisano ofertę.' : 'Dodano ofertę.', true);
    toast(id ? 'Zapisano ofertę.' : 'Dodano ofertę.');
    loadMyOffers();
  } catch (error) {
    setMessage('offerMessage', error.message);
  }
}

async function deleteOffer(id){
  if (!confirm('Usunąć tę ofertę? Zniknie z kolejki i z matchy.')) return;
  try {
    await api('/api/employer/offers/' + encodeURIComponent(id), {method: 'DELETE'});
    JOBS = JOBS.filter(job => job.id !== id);
    if ($('offerEditId').value === id) resetOfferForm();
    toast('Oferta została usunięta.');
    loadMyOffers();
  } catch (error) {
    toast(error.message, 'error');
  }
}

let chatWith = null;

function openChat(login){
  if (!login) return;
  chatWith = login;
  navigate('messages');
}

let employerPeople = [];

function peopleLabel(n){
  return n + ' ' + (n === 1 ? 'osoba' : 'osób');
}

function candidateCard(row){
  const meta = [row.position, row.location].filter(Boolean).join(' · ');
  return `<article class="job-card"><div class="job-card-top"><div class="company-mark">${escapeHtml(initials(row.displayName))}</div><div class="job-card-title"><h3><button type="button" class="job-title-link" data-action="open-profile" data-login="${escapeHtml(row.login)}">${escapeHtml(row.displayName)}</button></h3><p>${escapeHtml(meta || row.login)}</p></div><span class="job-score">${row.score}%</span></div><p class="job-description"><strong>${escapeHtml(row.jobTitle)}</strong></p><p class="job-description"><strong>cv</strong><br>${escapeHtml(row.excerpt || 'brak cv')}</p><div class="job-card-bottom"><small>pelne cv jest przy matchu</small><div class="job-actions"><button class="round-action" data-action="candidate-pass" data-id="${row.id}" title="Odrzuć" aria-label="Odrzuć kandydata">×</button><button class="round-action accept" data-action="candidate-take" data-id="${row.id}" title="Match" aria-label="Przyjmij kandydata">♡</button></div></div></article>`;
}

function employerMatchCard(row){
  const meta = [row.position, row.location].filter(Boolean).join(' · ');
  const job = JOBS.find(item => item.id === row.jobId);
  const title = [row.jobTitle, job && job.company].filter(Boolean).join(' · ');
  return `<article class="employer-match"><div class="employer-match-top"><span class="thread-avatar">${escapeHtml(initials(row.displayName))}</span><div class="employer-match-who"><button type="button" class="ticket-link" data-action="open-profile" data-login="${escapeHtml(row.login)}">${escapeHtml(row.displayName)}</button><small>${escapeHtml(meta || row.login)}</small></div><span class="job-score">${row.score}%</span></div><button type="button" class="employer-match-job" data-action="job-details" data-id="${escapeHtml(row.jobId)}"><span>oferta</span><strong>${escapeHtml(title)}</strong></button><div class="employer-match-cv"><span>cv</span><p>${escapeHtml(row.excerpt || 'brak cv')}</p></div><div class="employer-match-actions"><button type="button" class="button button-ghost" data-action="open-cv" data-id="${row.id}">Otwórz CV</button><button type="button" class="button button-secondary" data-action="open-chat" data-login="${escapeHtml(row.login)}">Napisz</button></div></article>`;
}

async function loadCandidates(){
  const deck = $('candidateDeck');
  if (!deck) return;
  try {
    const data = await api('/api/employer/candidates');
    employerPeople = [...data.queue, ...data.matches];
    $('candidateCount').textContent = peopleLabel(data.queue.length);
    $('employerMatchCount').textContent = peopleLabel(data.matches.length);
    deck.innerHTML = data.queue.length ? candidateCard(data.queue[0]) : '<div class="empty-inline">Nikt nowy nie polubił Twoich ofert.</div>';
    $('employerMatchList').innerHTML = data.matches.length ? data.matches.map(employerMatchCard).join('') : '<div class="empty-inline">Wspólne matche pojawią się po przesunięciu w prawo.</div>';
  } catch (error) {
    if (error.status !== 403) deck.innerHTML = `<div class="empty-inline">${escapeHtml(error.message)}</div>`;
  }
}

async function decideCandidate(id, accept){
  try {
    await api('/api/employer/candidates/' + id, {method: 'POST', body: JSON.stringify({accept})});
    toast(accept ? 'To jest match.' : 'Kandydat został odrzucony.');
    loadCandidates();
  } catch (error) {
    toast(error.message, 'error');
  }
}

function openCandidateCv(id){
  const row = employerPeople.find(item => String(item.id) === String(id));
  if (!row) return;
  $('modalContent').innerHTML = `<span class="eyebrow">CV</span><h2 id="modalTitle">${escapeHtml(row.displayName)}</h2><p class="modal-subtitle">${escapeHtml(row.jobTitle)} · ${row.score}%</p><p class="offer-copy">${escapeHtml(row.cvText || row.excerpt || 'Brak treści CV.')}</p><div class="modal-footer"><button class="button button-ghost" id="modalCloseSecondary">Zamknij</button></div>`;
  $('modalBackdrop').classList.remove('hidden');
  $('modalCloseSecondary').addEventListener('click', closeModal);
}

function threadButton(thread){
  const active = thread.login === chatWith ? ' is-active' : '';
  return `<button type="button" class="thread-item${active}" data-action="open-chat" data-login="${escapeHtml(thread.login)}"><span class="thread-avatar">${escapeHtml(initials(thread.displayName))}</span><span class="thread-copy"><strong>${escapeHtml(thread.displayName)}</strong><small>${escapeHtml(thread.preview)}</small></span></button>`;
}

async function loadMessages(){
  const list = $('threadList');
  if (!list) return;
  try {
    const data = await api('/api/messages');
    list.innerHTML = data.threads.length ? data.threads.map(threadButton).join('') : '<div class="empty-inline">Nie ma jeszcze rozmów.</div>';
    if (chatWith) await renderThread(chatWith);
    else {
      $('chatHeading').textContent = 'Wybierz rozmowę';
      $('chatLead').hidden = false;
      $('chatLead').textContent = 'Napisz z profilu albo z listy kandydatów.';
      $('chatLog').innerHTML = '';
      $('chatForm').classList.add('hidden');
    }
  } catch (error) {
    if (error.status !== 403) toast(error.message, 'error');
  }
}

async function renderThread(login){
  const data = await api('/api/messages/' + encodeURIComponent(login));
  chatWith = data.with.login;
  $('chatHeading').textContent = data.with.displayName;
  $('chatLead').hidden = true;
  $('chatForm').classList.remove('hidden');
  $('chatLog').innerHTML = data.messages.length ? data.messages.map(item => `<div class="chat-bubble${item.mine ? ' mine' : ''}"><p>${escapeHtml(item.body)}</p><small>${item.mine ? 'Ty' : escapeHtml(data.with.displayName)} · ${formatDate(item.createdAt)}</small></div>`).join('') : '<div class="empty-inline">Napisz pierwszą wiadomość.</div>';
  $('chatLog').scrollTop = $('chatLog').scrollHeight;
}

async function sendChat(event){
  event.preventDefault();
  const body = $('chatBody').value.trim();
  if (!chatWith || !body) return;
  try {
    await api('/api/messages/' + encodeURIComponent(chatWith), {method: 'POST', body: JSON.stringify({body})});
    $('chatBody').value = '';
    await renderThread(chatWith);
    const data = await api('/api/messages');
    $('threadList').innerHTML = data.threads.length ? data.threads.map(threadButton).join('') : '<div class="empty-inline">Nie ma jeszcze rozmów.</div>';
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function loadMyOffers(){
  const list = $('myOfferList');
  if (!list) return;
  try {
    const data = await api('/api/employer/offers');
    data.offers.forEach(rememberJob);
    list.innerHTML = data.offers.length ? data.offers.map(job => `<div class="account-row"><button type="button" class="match-title" data-action="job-details" data-id="${escapeHtml(job.id)}">${escapeHtml(job.title)}</button><div class="ticket-actions"><small>${escapeHtml(job.company)}</small><button type="button" class="button button-ghost" data-action="edit-offer" data-id="${escapeHtml(job.id)}">Edytuj</button><button type="button" class="button button-danger" data-action="delete-offer" data-id="${escapeHtml(job.id)}">Usuń</button></div></div>`).join('') : '<div class="empty-inline">Nie masz jeszcze ofert.</div>';
  } catch (error) {
    list.innerHTML = `<div class="empty-inline">${escapeHtml(error.message)}</div>`;
  }
}
