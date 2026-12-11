const fs = require('fs');
const path = require('path');
const {hashPassword} = require('../lib/password');

const accounts = [
  {
    login: 'admin',
    email: 'admin@jobmatch.local',
    password: 'Admin1!',
    role: 'admin',
    profile: {
      displayName: 'Admin',
      position: '',
      location: '',
      about: '',
      experience: '',
      education: '',
      skills: ''
    }
  },
  {
    login: 'user',
    email: 'user@jobmatch.local',
    password: 'User1!',
    role: 'user',
    profile: {
      displayName: 'Anna Nowak',
      position: 'Junior Frontend Developer',
      location: 'Warszawa',
      about: 'szukam junior frontu. html/css ogarniam, js tez, reacta robie po godzinach',
      experience: '2024 strona dla kolegi\n2025 lista zadan, sam js, bez frameworka',
      education: 'informatyka, 6 semestr',
      skills: 'HTML, CSS, JavaScript, Git, React'
    }
  },
  {
    login: 'pracodawca',
    email: 'pracodawca@jobmatch.local',
    password: 'Praca1!',
    role: 'employer',
    profile: {
      displayName: 'Tomasz Lewandowski',
      position: 'Specjalista ds. rekrutacji',
      location: 'Kraków',
      about: 'rekruter, krakow. glownie biuro i it, jak cv pasuje to dzwonie',
      experience: 'od 2021 rekrutacja, wczesniej staze w hr',
      education: 'zarzadzanie lic.',
      skills: 'rekrutacja, rozmowy'
    }
  }
];

function profile(account) {
  return JSON.stringify({
    displayName: account.profile.displayName,
    email: account.email,
    position: account.profile.position,
    location: account.profile.location,
    about: account.profile.about,
    experience: account.profile.experience,
    education: account.profile.education,
    skills: account.profile.skills,
    photo: ''
  }).replace(/'/g, "''");
}

const rows = accounts.map(account =>
  `  ('${account.login}', '${account.email}', '${hashPassword(account.password)}', '${account.role}', '${profile(account)}'::jsonb)`
);

const sql = `INSERT INTO users (login, email, password_hash, role, profile) VALUES
${rows.join(',\n')}
ON CONFLICT (login) DO UPDATE SET
  email = EXCLUDED.email,
  password_hash = EXCLUDED.password_hash,
  role = EXCLUDED.role,
  profile = EXCLUDED.profile;
`;

const target = path.join(__dirname, '..', 'db', 'init', '03_users.sql');
fs.writeFileSync(target, sql);
console.log('Zapisano ' + accounts.length + ' konta do db/init/03_users.sql');
