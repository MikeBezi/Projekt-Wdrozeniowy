const fs = require('fs');
const path = require('path');
const {jobIndustry} = require('../lib/match');

const root = path.join(__dirname, '..');
const jsonPath = path.join(root, 'db', 'jobs.json');
const sqlPath = path.join(root, 'db', 'init', '02_seed.sql');

function loadFromScript() {
  const source = fs.readFileSync(path.join(root, 'script.js'), 'utf8');
  const start = source.indexOf('const JOBS = ');
  const end = source.indexOf('\nconst ROLES');
  if (start < 0 || end < 0) throw new Error('W script.js nie ma już tablicy JOBS. Użyj db/jobs.json.');
  const jobs = new Function(source.slice(start, end) + '\nreturn JOBS;')();
  return jobs.map(job => {
    const copy = {...job};
    delete copy.initialMatch;
    copy.industry = job.industry || jobIndustry(job);
    return copy;
  });
}

function quote(value) {
  if (value == null || value === '') return 'NULL';
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function textArray(values) {
  const list = Array.isArray(values) ? values : [];
  if (!list.length) return 'ARRAY[]::text[]';
  return 'ARRAY[' + list.map(quote).join(', ') + ']::text[]';
}

function loadJobs() {
  if (process.argv.includes('--extract')) {
    const jobs = loadFromScript();
    fs.writeFileSync(jsonPath, JSON.stringify(jobs, null, 2) + '\n');
    return jobs;
  }
  return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
}

const jobs = loadJobs();
const rows = jobs.map(job => `  (${[
  quote(job.id),
  quote(job.title),
  quote(job.company),
  quote(job.category || ''),
  quote(job.industry || jobIndustry(job)),
  textArray(job.tags),
  textArray(job.requirements),
  textArray(job.nice),
  quote(job.location || ''),
  quote(job.salary || ''),
  quote(job.type || ''),
  quote(job.level || ''),
  job.date ? quote(job.date) + '::date' : 'NULL',
  quote(job.description || '')
].join(', ')})`);

const sql = `INSERT INTO job_offers (
  slug, title, company, category, industry, tags, requirements, nice,
  location, salary, employment_type, level, posted_on, description
) VALUES
${rows.join(',\n')};
`;

fs.writeFileSync(sqlPath, sql);
console.log('Zapisano ' + jobs.length + ' ofert do ' + path.relative(root, sqlPath));
