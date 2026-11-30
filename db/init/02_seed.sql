--Seed - dane startowe, wrzucane do bazy przy pierwszym uruchomieniu kontenera
--przykładowe rekordy żeby baza nie była pusta

--jak backend podłączy SELECT z job_offers, frontend może brać stąd całą listę
INSERT INTO job_offers (title, company, tags, match_score) VALUES
    ('Frontend Developer', 'SoftLine', ARRAY['HTML', 'CSS', 'JavaScript'], 92),
    ('Junior Web Developer', 'CodeWorks', ARRAY['HTML', 'CSS', 'Git'], 84),
    ('UI Developer', 'DesignHub', ARRAY['CSS', 'RWD', 'JavaScript'], 78),
    ('Web Support Specialist', 'TechCare', ARRAY['HTML', 'Helpdesk', 'CSS'], 69),
    ('Junior JavaScript Developer', 'AppNova', ARRAY['JavaScript', 'Git', 'HTML'], 88),
    ('Frontend Intern', 'StartUpLab', ARRAY['HTML', 'CSS', 'Figma'], 75),
    ('React Junior Developer', 'WebCraft', ARRAY['JavaScript', 'React', 'CSS'], 90),
    ('HTML/CSS Specialist', 'PixelForge', ARRAY['HTML', 'CSS', 'RWD'], 81),
    ('Junior Fullstack Developer', 'ByteBridge', ARRAY['JavaScript', 'SQL', 'Git'], 73),
    ('QA Tester Junior', 'QualityFirst', ARRAY['Testy', 'HTML', 'Git'], 66),
    ('Technical Support (Web)', 'HelpDesk Pro', ARRAY['Helpdesk', 'HTML', 'CSS'], 62),
    ('Junior Backend Developer', 'DataPipe', ARRAY['SQL', 'JavaScript', 'API'], 71);

--Użytkownicy testowi - hasła na razie jawne (dev); backend i tak powinien hashować przy rejestracji
INSERT INTO users (login, password_hash) VALUES
    ('demo', 'demo123'),
    ('anna', 'anna123'),
    ('admin', 'admin123');


--user_id = id z tabeli users po loginie
INSERT INTO cvs (user_id, name, position, skills, description) VALUES
    (
        (SELECT id FROM users WHERE login = 'demo'),
        'Front-End Junior',
        'Frontend Developer',
        'HTML, CSS, JavaScript',
        'Student z podstawowym doświadczeniem w projektach webowych.'
    ),
    (
        (SELECT id FROM users WHERE login = 'demo'),
        'Portfolio 2026',
        'Junior Web Developer',
        'HTML, CSS, Git, JavaScript',
        'Wersja CV pod staż / juniora z naciskiem na projekty własne.'
    ),
    (
        (SELECT id FROM users WHERE login = 'anna'),
        'Anna - Frontend',
        'UI Developer',
        'CSS, RWD, Figma, JavaScript',
        'Lubię UI i responsywne layouty, szukam pierwszej pracy.'
    );

--Notatki - kilka na demo, annę i admina
INSERT INTO notes (user_id, text) VALUES
    ((SELECT id FROM users WHERE login = 'demo'), 'Przygotować portfolio na GitHubie.'),
    ((SELECT id FROM users WHERE login = 'demo'), 'Powtórzyć flexbox i grid przed rozmową.'),
    ((SELECT id FROM users WHERE login = 'demo'), 'Sprawdzić oferty z Reactem — match_score wygląda OK.'),
    ((SELECT id FROM users WHERE login = 'demo'), 'Dopisać projekty z kursu do opisu CV.'),
    ((SELECT id FROM users WHERE login = 'anna'), 'Uzupełnić CV o projekt z Figmy.'),
    ((SELECT id FROM users WHERE login = 'anna'), 'Napisać na SoftLine po Juniorze.'),
    ((SELECT id FROM users WHERE login = 'admin'), 'Konto admin — tylko do testów seeda, bez CV.');

--Matche - user po loginie, oferta po title + company (nie po numerku kolejności)
INSERT INTO matches (user_id, job_id) VALUES
    (
        (SELECT id FROM users WHERE login = 'demo'),
        (SELECT id FROM job_offers WHERE title = 'Frontend Developer' AND company = 'SoftLine')
    ),
    (
        (SELECT id FROM users WHERE login = 'demo'),
        (SELECT id FROM job_offers WHERE title = 'Junior JavaScript Developer' AND company = 'AppNova')
    ),
    (
        (SELECT id FROM users WHERE login = 'demo'),
        (SELECT id FROM job_offers WHERE title = 'React Junior Developer' AND company = 'WebCraft')
    ),
    (
        (SELECT id FROM users WHERE login = 'anna'),
        (SELECT id FROM job_offers WHERE title = 'Frontend Developer' AND company = 'SoftLine')
    ),
    (
        (SELECT id FROM users WHERE login = 'anna'),
        (SELECT id FROM job_offers WHERE title = 'UI Developer' AND company = 'DesignHub')
    );
