(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Match = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function inferIndustry(value) {
    const text = String(value || '').toLowerCase();
    const groups = {
      IT: ['informatyk', 'frontend', 'backend', 'fullstack', 'programist', 'developer', 'tester', 'qa', 'it support', 'administrator system', 'data analyst', 'analityk danych', 'react', 'javascript', 'software', 'helpdesk'],
      Gastronomia: ['kucharz', 'kucharka', 'kelner', 'kelnerka', 'barista', 'gastronom', 'pomoc kuchenna', 'cukiernik', 'barman', 'szef kuchni'],
      Sprzedaż: ['sprzedaw', 'handlow', 'kasjer', 'doradca klienta', 'obsługa klienta', 'sales'],
      Administracja: ['asystent', 'sekretarz', 'administrac', 'office', 'pracownik biurowy'],
      Marketing: ['marketing', 'social media', 'seo', 'content', 'copywriter', 'grafik'],
      Logistyka: ['logist', 'magazyn', 'kierowca', 'transport', 'spedyt'],
      Medycyna: ['lekarz', 'pielęgni', 'medycz', 'ratownik', 'farmac'],
      Edukacja: ['nauczyc', 'pedagog', 'trener', 'wykładow', 'edukac']
    };
    for (const [industry, words] of Object.entries(groups)) {
      if (words.some(word => text.includes(word))) return industry;
    }
    return 'Inne';
  }

  function cvIndustry(cv) {
    return cv?.industry || inferIndustry(cv?.position || '');
  }

  function jobIndustry(job) {
    return job.industry || (job.category === 'Gastronomia'
      ? 'Gastronomia'
      : job.category === 'Support' || job.category === 'QA' || job.category === 'Frontend' || job.category === 'Backend' || job.category === 'Fullstack' || job.category === 'Intern'
        ? 'IT'
        : inferIndustry(job.title + ' ' + job.category));
  }

  function normCV(x) {
    return String(x || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ł/g, 'l').replace(/front[- ]end/g, 'frontend').replace(/back[- ]end/g, 'backend');
  }

  const aliases = {
    CAD: ['projektant cad', 'autocad', 'solidworks'],
    IT: ['informatyka', 'informatyk'],
    Testing: ['testowanie oprogramowania', 'tester oprogramowania'],
    Communication: ['komunikacja'],
    Networking: ['sieci komputerowe'],
    'Data Analysis': ['analiza danych'],
    Helpdesk: ['wsparcie techniczne'],
    PLC: ['sterowniki plc'],
    'Mechanical Engineering': ['inzynieria maszyn', 'inzynieria mechaniczna']
  };

  function evidence(text, term) {
    return [term, ...(aliases[term] || [])].some(x => {
      const q = normCV(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('(^|[^a-z0-9])' + q + '(?=$|[^a-z0-9])').test(normCV(text));
    });
  }

  function matchInfo(job, cv) {
    const text = cv?.rawText || '';
    const req = [...new Set(job?.requirements || [])];
    const hit = req.filter(x => evidence(text, x));
    const missing = req.filter(x => !hit.includes(x));
    return {hit, missing, score: text.trim() && req.length ? Math.round(100 * hit.length / req.length) : 0};
  }

  function industriesCompatible(cv, job) {
    if (!cv) return false;
    const text = cv.rawText || '';
    const sameIndustry = cv.industry === jobIndustry(job) || inferIndustry(text) === jobIndustry(job);
    const info = matchInfo(job, cv);
    return sameIndustry || (info.score >= 60 && info.hit.length >= 2);
  }

  function decision(cv, job) {
    if (!cv || !String(cv.rawText || '').trim()) {
      return {ok: false, score: 0, reason: 'Ustaw aktywne CV z tekstem, zanim polubisz ofertę.'};
    }
    const info = matchInfo(job, cv);
    if (!industriesCompatible(cv, job) || info.score < 60) {
      return {
        ok: false,
        score: info.score,
        reason: 'Brak dopasowania (' + info.score + '%). Oferta zostaje w kolejce. Potrzeba zgodnej branży albo wyniku co najmniej 60% i dwóch rozpoznanych wymagań.'
      };
    }
    return {ok: true, score: info.score, reason: ''};
  }

  return {inferIndustry, cvIndustry, jobIndustry, normCV, evidence, matchInfo, industriesCompatible, decision};
});
