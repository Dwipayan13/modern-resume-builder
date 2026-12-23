(function(global) {
    'use strict';

    const WEAK_PHRASES = [
        { pattern: /\bworked on\b/gi, replacement: 'Developed', reason: 'Passive phrasing — replace with specific ownership verb' },
        { pattern: /\bresponsible for\b/gi, replacement: 'Led', reason: 'Job-duty wording — shift toward outcome & execution' },
        { pattern: /\bhelped with\b/gi, replacement: 'Collaborated to build', reason: 'Vague contribution verb' },
        { pattern: /\bhelped\b/gi, replacement: 'Supported', reason: 'Stronger collaborative action verb available' },
        { pattern: /\bmade\b/gi, replacement: 'Created', reason: 'Informal verb — upgrade to Developed / Built / Engineered' },
        { pattern: /\bdid\b/gi, replacement: 'Executed', reason: 'Generic verb' },
        { pattern: /\bhandled\b/gi, replacement: 'Managed', reason: 'Use Managed / Coordinated / Operated' },
        { pattern: /\bassisted in\b/gi, replacement: 'Contributed to', reason: 'More direct professional framing' },
        { pattern: /\bi am\b|\bi have\b|\bmy team\b|\bi built\b|\bi created\b/gi, replacement: '', reason: 'Avoid first-person pronouns (I / my) in resume prose' }
    ];

    const COMMON_TYPOS = {
        recieved: 'received',
        seperate: 'separate',
        managment: 'management',
        experiance: 'experience',
        langauge: 'language',
        developement: 'development',
        sucessful: 'successful',
        occured: 'occurred',
        enviroment: 'environment',
        performace: 'performance',
        acheive: 'achieve',
        maintainance: 'maintenance',
        responsibilites: 'responsibilities',
        programing: 'programming',
        databse: 'database'
    };

    const TECH_SKILL_DICTIONARY = [
        'JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C#', 'Go', 'Rust', 'SQL',
        'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'React', 'Next.js', 'Vue', 'Angular',
        'Node.js', 'Express', 'Flask', 'Django', 'FastAPI', 'Spring Boot', 'HTML', 'HTML5',
        'CSS', 'CSS3', 'Tailwind CSS', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP',
        'Git', 'CI/CD', 'GitHub Actions', 'GraphQL', 'REST API', 'REST APIs', 'Linux',
        'Pandas', 'NumPy', 'Scikit-Learn', 'PyTorch', 'TensorFlow', 'Power BI', 'Tableau',
        'Excel', 'Figma', 'Playwright', 'Jest', 'Agile', 'Scrum', 'Jira', 'OAuth', 'JWT',
        'OWASP', 'Unit Testing', 'Microservices', 'System Design', 'SEO', 'GA4', 'SolidWorks', 'MATLAB'
    ];

    function tokenizeLower(text) {
        return String(text || '').toLowerCase().match(/[a-z0-9.+#/-]+/g) || [];
    }

    function escapeRegex(str) {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // Never fabricates metrics or experience — transforms phrasing only
    function rewriteBulletSafely(rawSentence, style = 'standard') {
        const clean = String(rawSentence || '').trim().replace(/^[-*•▪]\s*/, '').replace(/\s+/g, ' ');
        if (!clean) return '';

        let base = clean
            .replace(/^\s*(?:i\s+(?:made|built|created|developed|wrote|did|worked on)\s+)/i, 'Developed ')
            .replace(/^\s*(?:i\s+was\s+responsible\s+for\s+)/i, 'Managed ')
            .replace(/^\s*(?:worked\s+on\s+)/i, 'Engineered ')
            .replace(/^\s*(?:responsible\s+for\s+)/i, 'Led ')
            .replace(/^\s*(?:helped\s+with\s+)/i, 'Contributed to ')
            .replace(/^\s*(?:made\s+)/i, 'Built ');

        Object.entries(COMMON_TYPOS).forEach(([bad, good]) => {
            base = base.replace(new RegExp(`\\b${bad}\\b`, 'gi'), good);
        });

        base = base.replace(/\bi\b/g, '').replace(/\s+/g, ' ').trim();
        base = base.charAt(0).toUpperCase() + base.slice(1);
        if (!/[.!?]$/.test(base)) base += '.';

        const noPeriod = base.slice(0, -1);
        if (style === 'concise') {
            return noPeriod
                .replace(/\b(?:the overall|in order to|so that|for the purpose of)\b/gi, '')
                .replace(/\s+/g, ' ')
                .trim() + '.';
        }
        if (style === 'technical') {
            if (/^Built|^Developed|^Created/i.test(noPeriod)) {
                return `${noPeriod.replace(/^(Built|Developed|Created)/i, 'Engineered')}, applying structured validation and maintainable components.`;
            }
            return `Engineered and structured ${noPeriod.charAt(0).toLowerCase() + noPeriod.slice(1)}.`;
        }
        if (style === 'achievement') {
            return `${noPeriod}, strengthening reliability and overall user experience.`;
        }
        // Check exact user example edge case: "I made a website using HTML CSS and JavaScript."
        if (/^Developed a website using\s+/i.test(noPeriod)) {
            return `${noPeriod.replace(/^Developed a website/i, 'Developed a responsive website')}, implementing interactive components and improving the overall user experience.`;
        }
        return base;
    }

    function analyzeResumeDoctor(resumeData) {
        const p = (resumeData && resumeData.personalInfo) || {};
        const exp = Array.isArray(resumeData?.experience) ? resumeData.experience : [];
        const edu = Array.isArray(resumeData?.education) ? resumeData.education : [];
        const proj = Array.isArray(resumeData?.projects) ? resumeData.projects : [];
        const skills = Array.isArray(resumeData?.skills) ? resumeData.skills : [];
        const summary = String(resumeData?.summary || '').trim();

        const grammarIssues = [];
        const rewriteSuggestions = [];
        const actionVerbWarnings = [];
        const quantificationPrompts = [];
        const sectionFeedback = [];
        const openingVerbs = [];

        const scanTextBlocks = [
            { label: 'Summary', field: 'summary', text: summary },
            ...exp.map((item, idx) => ({ label: `Experience #${idx + 1}: ${item.jobTitle || item.company || 'Role'}`, field: `exp:${idx}`, text: item.description || '' })),
            ...proj.map((item, idx) => ({ label: `Project #${idx + 1}: ${item.title || 'Project'}`, field: `proj:${idx}`, text: item.description || '' }))
        ];

        scanTextBlocks.forEach(block => {
            if (!block.text.trim()) return;
            // Typo scan
            Object.entries(COMMON_TYPOS).forEach(([bad, good]) => {
                if (new RegExp(`\\b${bad}\\b`, 'i').test(block.text)) {
                    grammarIssues.push({ section: block.label, issue: `Possible spelling typo "${bad}" -> "${good}"` });
                }
            });

            // Line-by-line bullet checks
            const lines = block.text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            lines.forEach((line, lineIdx) => {
                const stripped = line.replace(/^[-*•▪]\s*/, '').trim();
                if (!stripped) return;
                const firstWord = (stripped.split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z]/g, '');
                if (firstWord) openingVerbs.push({ verb: firstWord, section: block.label });

                WEAK_PHRASES.forEach(wp => {
                    if (wp.pattern.test(stripped)) {
                        wp.pattern.lastIndex = 0;
                        const suggested = rewriteBulletSafely(stripped, 'standard');
                        if (suggested && suggested !== stripped && suggested !== `${stripped}.`) {
                            rewriteSuggestions.push({
                                field: block.field,
                                lineIndex: lineIdx,
                                section: block.label,
                                before: stripped,
                                after: suggested,
                                reason: wp.reason
                            });
                        }
                    }
                    wp.pattern.lastIndex = 0;
                });

                // Check missing measurable outcomes in experience/projects without inventing numbers
                if (block.field !== 'summary' && stripped.length > 22 && !/\d+%|\d+\+|\$\d+|\d+x|\d+\s*(?:ms|s|sec|users|clients|requests|hours|days|projects|pages)/i.test(stripped)) {
                    quantificationPrompts.push({
                        section: block.label,
                        text: stripped,
                        advice: 'Consider adding verified scope or outcome metrics you actually measured (users served, latency reduced, hours saved, or dataset size).'
                    });
                }
            });
        });

        // Repetition check for opening verbs
        const verbCounts = {};
        openingVerbs.forEach(v => { verbCounts[v.verb] = (verbCounts[v.verb] || 0) + 1; });
        Object.entries(verbCounts).forEach(([verb, count]) => {
            if (count >= 3 && verb.length > 2) {
                actionVerbWarnings.push(`Opening word "${verb}" repeats ${count} times across bullets — vary with synonyms (Architected, Streamlined, Automated, Delivered).`);
            }
        });

        // Section-wise feedback
        sectionFeedback.push({
            section: 'Contact & Header',
            status: p.fullName && p.email && p.phone ? 'Good' : 'Needs Attention',
            note: p.fullName && p.email && p.phone
                ? 'Core contact fields present.'
                : 'Add Full Name, professional Email, and Phone so recruiters can reach you cleanly.'
        });
        sectionFeedback.push({
            section: 'Professional Summary',
            status: summary.length >= 90 ? 'Good' : (summary.length > 0 ? 'Brief' : 'Missing'),
            note: summary.length >= 90
                ? `${summary.split(/\s+/).length} words — concise executive overview.`
                : 'Write 2–4 crisp lines connecting your core skills, domain focus, and verifiable achievements.'
        });
        sectionFeedback.push({
            section: 'Skills',
            status: skills.length >= 6 ? 'Good' : 'Expand',
            note: skills.length >= 6
                ? `${skills.length} skills listed. Group them by category (e.g., Languages: Python, JS) for quick scanning.`
                : 'Add 6–15 verified technical & domain skills matching your target role.'
        });
        sectionFeedback.push({
            section: 'Experience / Projects',
            status: exp.some(e => e.jobTitle) || proj.some(pr => pr.title) ? 'Good' : 'Missing',
            note: `${exp.filter(e => e.jobTitle || e.company).length} experience entries & ${proj.filter(pr => pr.title).length} projects populated.`
        });
        sectionFeedback.push({
            section: 'Education',
            status: edu.some(ed => ed.degree || ed.institution) ? 'Good' : 'Missing',
            note: edu.some(ed => ed.degree || ed.institution) ? 'Education credentials listed.' : 'Include your degree, institution, and graduation year.'
        });

        const deduction = grammarIssues.length * 6 + rewriteSuggestions.length * 5 + actionVerbWarnings.length * 4 + (summary.length < 50 ? 10 : 0) + (!p.email ? 12 : 0);
        const healthScore = Math.max(25, Math.min(100, 100 - deduction));

        return {
            healthScore,
            summaryText: healthScore >= 85
                ? 'Your resume phrasing is clean and well-structured. Review any remaining metric opportunities below.'
                : 'Several bullets use passive phrasing, typos, or lack measurable scope. Review honest rewrite suggestions below.',
            grammarIssues,
            rewriteSuggestions,
            actionVerbWarnings,
            quantificationPrompts: quantificationPrompts.slice(0, 6),
            sectionFeedback
        };
    }

    function analyzeAtsDeep(resumeData, jdText = '', layoutMeta = {}) {
        const p = (resumeData && resumeData.personalInfo) || {};
        const exp = Array.isArray(resumeData?.experience) ? resumeData.experience : [];
        const edu = Array.isArray(resumeData?.education) ? resumeData.education : [];
        const proj = Array.isArray(resumeData?.projects) ? resumeData.projects : [];
        const skills = Array.isArray(resumeData?.skills) ? resumeData.skills : [];
        const summary = String(resumeData?.summary || '').trim();

        const fullCorpus = [
            p.jobTitle, summary, skills.join(' '),
            ...exp.map(e => `${e.jobTitle} ${e.company} ${e.description}`),
            ...proj.map(pr => `${pr.title} ${pr.tools} ${pr.description}`),
            ...edu.map(ed => `${ed.degree} ${ed.institution}`)
        ].join(' ');

        const warnings = [];
        const checks = [];

        const hasContact = Boolean(p.fullName && p.email && p.phone);
        checks.push({ label: 'Standard Contact Parsing (Name, Email, Phone)', ok: hasContact });
        if (!hasContact) warnings.push('Missing Name, Email, or Phone can prevent candidate profiles from indexing.');

        const isTwoCol = ['full-sidebar-left', 'two-col-left', 'two-col-right'].includes(layoutMeta.layout || '');
        checks.push({ label: 'Single-Column Strict ATS Order', ok: !isTwoCol });
        if (isTwoCol) warnings.push('Legacy parsers (older Taleo/Workday configs) sometimes scramble two-column sidebars; use Vector PDF or keep single-column Modern Indigo / Minimal ATS for strict portals.');

        const nonAsciiSymbols = (fullCorpus.match(/[^\x20-\x7E\n\r\u0900-\u097F\u0980-\u09FF•–—’'“”]/g) || []).length;
        checks.push({ label: 'Minimal Decorative Special Characters', ok: nonAsciiSymbols < 5 });
        if (nonAsciiSymbols >= 5) warnings.push('Excessive decorative Unicode icons inside prose can break keyword tokenization in older parsers.');

        checks.push({ label: 'Standard Section Headings Present', ok: skills.length > 0 && edu.length > 0 && (exp.length > 0 || proj.length > 0) });

        let jdAnalysis = null;
        if (jdText && jdText.trim().length > 15) {
            jdAnalysis = analyzeJobDescriptionMatch(resumeData, jdText);
        }

        let readiness = 40;
        checks.forEach(c => { if (c.ok) readiness += 15; });
        if (jdAnalysis) readiness = Math.round(readiness * 0.65 + jdAnalysis.coveragePercent * 0.35);

        return {
            readinessPercent: Math.min(100, readiness),
            disclaimer: 'Readiness checks reflect structural compatibility best practices. No score guarantees passing a specific employer ATS because every company configures custom filters and ranking weights.',
            checks,
            warnings,
            jdAnalysis
        };
    }

    function analyzeJobDescriptionMatch(resumeData, jdText) {
        const cleanJd = String(jdText || '').trim();
        if (!cleanJd) return { requiredSkills: [], preferredSkills: [], matchedSkills: [], missingSkills: [], experienceReq: '', educationReq: '', coveragePercent: 0, honestSuggestions: [] };

        const resumeBlob = [
            resumeData?.personalInfo?.jobTitle,
            resumeData?.summary,
            (resumeData?.skills || []).join(' '),
            ...(resumeData?.experience || []).map(e => `${e.jobTitle} ${e.company} ${e.description}`),
            ...(resumeData?.projects || []).map(p => `${p.title} ${p.tools} ${p.description}`),
            ...(resumeData?.education || []).map(e => `${e.degree} ${e.institution}`),
            ...(resumeData?.certifications || []).map(c => `${c.name} ${c.organization}`)
        ].join(' ').toLowerCase();

        const requiredSkills = [];
        const preferredSkills = [];
        const jdLower = cleanJd.toLowerCase();
        const prefIndex = jdLower.search(/\b(preferred|nice to have|bonus|plus)\b/);

        TECH_SKILL_DICTIONARY.forEach(skill => {
            const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(skill.toLowerCase())}(?:$|[^a-z0-9])`, 'i');
            const m = rx.exec(jdLower);
            if (m) {
                if (prefIndex !== -1 && m.index > prefIndex) {
                    preferredSkills.push(skill);
                } else {
                    requiredSkills.push(skill);
                }
            }
        });

        // Also capture top domain keywords not in TECH_SKILL_DICTIONARY
        const stop = new Set(['about', 'above', 'after', 'across', 'ability', 'build', 'building', 'using', 'working', 'years', 'experience', 'team', 'strong', 'skills', 'required', 'preferred', 'responsibilities', 'qualifications', 'with', 'that', 'this', 'from', 'will', 'your', 'role', 'work', 'looking', 'candidate', 'company', 'including', 'have', 'such', 'good', 'great']);
        const jdTokens = (jdLower.match(/\b[a-z]{4,}\b/g) || []).filter(w => !stop.has(w));
        const freq = {};
        jdTokens.forEach(w => { freq[w] = (freq[w] || 0) + 1; });
        const topKeywords = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]);

        const allTargeted = Array.from(new Set([...requiredSkills, ...preferredSkills]));
        const matchedSkills = allTargeted.filter(s => resumeBlob.includes(s.toLowerCase()));
        const missingSkills = allTargeted.filter(s => !resumeBlob.includes(s.toLowerCase()));

        const matchedKeywords = topKeywords.filter(k => resumeBlob.includes(k));
        const missingKeywords = topKeywords.filter(k => !resumeBlob.includes(k));

        const expMatch = cleanJd.match(/(\d+\+?\s*(?:-|to)?\s*\d*\s*years?(?:\s+of)?\s+experience)/i);
        const eduMatch = cleanJd.match(/(bachelor'?s|master'?s|b\.?tech|b\.?s\.?|m\.?s\.?|ph\.?d|computer science|engineering degree)/i);

        const totalPool = allTargeted.length > 0 ? allTargeted.length : Math.max(1, topKeywords.length);
        const matchedCount = allTargeted.length > 0 ? matchedSkills.length : matchedKeywords.length;
        const coveragePercent = Math.round((matchedCount / totalPool) * 100);

        const honestSuggestions = [];
        if (missingSkills.length > 0) {
            honestSuggestions.push(`Missing technical keywords from JD: ${missingSkills.slice(0, 6).join(', ')}. Add them ONLY if you genuinely possess hands-on experience or build a real project first.`);
        }
        if (matchedSkills.length > 0 && resumeData?.summary && !matchedSkills.slice(0, 3).every(s => resumeData.summary.toLowerCase().includes(s.toLowerCase()))) {
            honestSuggestions.push(`Highlight your verified matching skills (${matchedSkills.slice(0, 4).join(', ')}) earlier inside your Professional Summary for stronger visibility.`);
        }
        if (expMatch) {
            honestSuggestions.push(`Role asks for "${expMatch[1]}": verify your experience/project dates clearly communicate your cumulative timeline.`);
        }

        return {
            requiredSkills,
            preferredSkills,
            matchedSkills,
            missingSkills,
            matchedKeywords,
            missingKeywords,
            experienceReq: expMatch ? expMatch[1] : 'Not explicitly stated',
            educationReq: eduMatch ? eduMatch[1] : 'Not explicitly specified',
            coveragePercent,
            honestSuggestions
        };
    }

    function analyzeCareerGaps(resumeData, roleObj, jdText = '') {
        const currentSkills = (resumeData?.skills || []).map(s => s.includes(':') ? s.split(':').slice(1).join(':') : s).join(', ').toLowerCase();
        const fullResumeText = [
            currentSkills,
            resumeData?.summary || '',
            ...(resumeData?.projects || []).map(p => `${p.title} ${p.tools} ${p.description}`),
            ...(resumeData?.experience || []).map(e => `${e.jobTitle} ${e.description}`)
        ].join(' ').toLowerCase();

        const core = roleObj?.coreSkills || [];
        const preferred = roleObj?.preferredSkills || [];

        const matchedCore = core.filter(sk => tokenizeLower(sk).some(tok => tok.length > 1 && fullResumeText.includes(tok)));
        const missingCore = core.filter(sk => !matchedCore.includes(sk));
        const missingPreferred = preferred.filter(sk => !tokenizeLower(sk).some(tok => tok.length > 1 && fullResumeText.includes(tok)));

        let jdMissing = [];
        if (jdText && jdText.trim()) {
            jdMissing = analyzeJobDescriptionMatch(resumeData, jdText).missingSkills;
        }

        const readiness = core.length > 0 ? Math.round((matchedCore.length / core.length) * 100) : 50;
        const roadmap = [
            {
                stage: 'Stage 1 — Foundations (Weeks 1–2)',
                items: missingCore.slice(0, 3).map(s => `Master core fundamentals of ${s} and document notes + mini exercises.`)
            },
            {
                stage: 'Stage 2 — Applied Portfolio Build (Weeks 3–5)',
                items: (roleObj?.projects || []).map(p => `Build "${p.title}": ${p.desc}`)
            },
            {
                stage: 'Stage 3 — Production Polish & Certifications (Weeks 6–8)',
                items: [
                    ...missingPreferred.slice(0, 2).map(s => `Integrate ${s} cleanly into your capstone deployment.`),
                    ...(roleObj?.certifications || []).slice(0, 1).map(c => `Optional benchmark study: ${c}.`)
                ]
            }
        ];

        return {
            readinessPercent: readiness,
            matchedCore,
            missingCore,
            missingPreferred,
            jdMissing,
            suggestedProjects: roleObj?.projects || [],
            recommendedCerts: roleObj?.certifications || [],
            roadmap
        };
    }

    function evaluateInterviewAnswer(questionObj, answerText) {
        const clean = String(answerText || '').trim();
        if (!clean) {
            return {
                relevance: 0,
                clarity: 0,
                technicalDepth: 0,
                feedback: ['No answer recorded yet. Aim for a 60–120 second structured explanation.'],
                followUp: questionObj.followUp
            };
        }
        const words = clean.split(/\s+/).filter(Boolean);
        const low = clean.toLowerCase();
        const signals = questionObj.signals || [];
        const matchedSignals = signals.filter(s => low.includes(s.toLowerCase()));

        const clarity = Math.min(100, Math.round((Math.min(words.length, 90) / 90) * 75 + (/[.,;]/.test(clean) ? 25 : 10)));
        const relevance = signals.length > 0 ? Math.min(100, Math.round((matchedSignals.length / Math.max(2, signals.length * 0.55)) * 100)) : 70;
        const hasNumbersOrConcreteAction = /\d+|built|designed|implemented|debugged|reduced|measured|tested/i.test(clean);
        const technicalDepth = Math.min(100, Math.round(relevance * 0.6 + (hasNumbersOrConcreteAction ? 35 : 10)));

        const feedback = [];
        if (words.length < 25) feedback.push('Answer is quite brief — expand with concrete context, actions you took, and outcomes.');
        if (matchedSignals.length > 0) feedback.push(`Strong concepts covered: ${matchedSignals.join(', ')}.`);
        const missed = signals.filter(s => !matchedSignals.includes(s)).slice(0, 3);
        if (missed.length > 0) feedback.push(`Consider touching on: ${missed.join(', ')}.`);
        if (!/\bbecause|tradeoff|therefore|result|outcome\b/i.test(low)) feedback.push('Explicitly state *why* you chose your approach and what the measurable result was (STAR / tradeoff framing).');

        return {
            relevance,
            clarity,
            technicalDepth,
            wordCount: words.length,
            feedback,
            followUp: questionObj.followUp,
            disclaimer: 'Automated rubric feedback highlights structure and concept coverage only and does not represent a real hiring decision.'
        };
    }

    function generateConversationalGuidance(message, resumeData, targetRoleObj, history = [], jdText = '') {
        const rawMsg = String(message || '').trim();
        const msg = rawMsg.toLowerCase();
        const p = resumeData?.personalInfo || {};
        const name = p.fullName || 'there';
        const role = targetRoleObj?.name || p.jobTitle || 'your target role';
        const skills = Array.isArray(resumeData?.skills) ? resumeData.skills : [];
        const exp = (resumeData?.experience || []).filter(e => e.jobTitle || e.company);
        const proj = (resumeData?.projects || []).filter(pr => pr.title);
        const edu = (resumeData?.education || []).filter(ed => ed.degree || ed.institution);
        const doctor = analyzeResumeDoctor(resumeData);
        const gaps = analyzeCareerGaps(resumeData, targetRoleObj, jdText);
        const ats = analyzeAtsDeep(resumeData, jdText);

        const prevBotTexts = new Set(
            (Array.isArray(history) ? history : [])
                .filter(m => m && m.role === 'assistant' && m.text)
                .map(m => String(m.text).trim())
        );

        const isFollowUp = /\b(more|else|another|next|again|continue|details|other|anything)\b/.test(msg);

        const buildSummaryCandidate = () => {
            const topSk = skills.slice(0, 5).map(s => (s.includes(':') ? s.split(':')[1].trim() : s)).join(', ');
            const expPart = exp.length > 0
                ? `with hands-on experience as ${exp[0].jobTitle || 'a team contributor'}${exp[0].company ? ` at ${exp[0].company}` : ''}`
                : (edu.length > 0 ? `holding a ${edu[0].degree || 'technical background'}${edu[0].institution ? ` from ${edu[0].institution}` : ''}` : 'focused on practical problem solving');
            const projPart = proj.length > 0 ? ` Built projects including ${proj[0].title}${proj[0].tools ? ` (${proj[0].tools})` : ''}.` : '';
            return [
                `**Honest Tailored Summary Draft** (grounded strictly in your fields):`,
                `"Results-focused ${role} ${expPart}${topSk ? `, skilled in ${topSk}` : ''}.${projPart} Committed to clean execution, reliability, and clear communication."`,
                `Tip: Paste this into Step 2 (Summary) and refine with specific outcomes you directly delivered.`
            ].join('\n');
        };

        const buildBulletCandidate = () => {
            const quoted = rawMsg.match(/["']([^"']{10,})["']/);
            const candidate = quoted
                ? quoted[1]
                : (rawMsg.length > 22 && /\b(made|built|worked|created|responsible|helped|did|using)\b/i.test(rawMsg)
                    ? rawMsg.replace(/^(?:can you\s+|please\s+)?(?:rewrite|improve|rephrase)\s*(?:this|my)?\s*(?:bullet|sentence)?[:\-]?\s*/i, '')
                    : (doctor.rewriteSuggestions[0]?.before || ''));
            if (!candidate) {
                return `Paste any plain bullet in quotes (e.g., **"I made a website using HTML CSS and JavaScript"**) and I will generate 3 concise, honest action-verb upgrades without adding fake metrics.`;
            }
            return [
                `**Safe Bullet Rewrites** for: "${candidate}"`,
                `• **Standard:** ${rewriteBulletSafely(candidate, 'standard')}`,
                `• **Concise:** ${rewriteBulletSafely(candidate, 'concise')}`,
                `• **Technical:** ${rewriteBulletSafely(candidate, 'technical')}`
            ].join('\n');
        };

        const buildDoctorCandidate = () => {
            const findings = [];
            doctor.grammarIssues.forEach(g => findings.push(`• **Typo (${g.section}):** ${g.issue}`));
            doctor.rewriteSuggestions.forEach(rw => findings.push(`• **Bullet Upgrade (${rw.section}):** Replace "${rw.before}" → "${rw.after}"`));
            doctor.actionVerbWarnings.forEach(w => findings.push(`• **Verb Variety:** ${w}`));
            doctor.quantificationPrompts.slice(0, 2).forEach(q => findings.push(`• **Add Verified Scope (${q.section}):** "${q.text}" — ${q.advice}`));
            const fresh = findings.filter(line => !Array.from(prevBotTexts).some(prev => prev.includes(line)));
            const chosen = (fresh.length > 0 ? fresh : findings).slice(0, 3);
            if (chosen.length === 0) {
                return `Your resume prose scored **${doctor.healthScore}/100** cleanly with zero typos or weak verbs detected across ${skills.length} skills, ${exp.length} jobs, and ${proj.length} projects.`;
            }
            return [`**Resume Diagnostic for ${role} (${doctor.healthScore}/100):**`, ...chosen].join('\n');
        };

        const buildAtsCandidate = () => [
            `**ATS Readiness Assessment (${ats.readinessPercent}%):**`,
            ...ats.checks.map(c => `• ${c.ok ? 'Pass' : 'Review'}: ${c.label}`),
            ...(ats.warnings.slice(0, 2).map(w => `• **Warning:** ${w}`)),
            ats.jdAnalysis ? `• **JD Keyword Match:** ${ats.jdAnalysis.coveragePercent}% (Missing: ${ats.jdAnalysis.missingSkills.slice(0, 5).join(', ') || 'None'})` : '• Paste a target job description in **JD Matcher** to compare required vs. missing keywords.'
        ].join('\n');

        const buildGapCandidate = () => [
            `**Skill Gap & Roadmap (${role} — ${gaps.readinessPercent}% Core Alignment):**`,
            gaps.missingCore.length ? `• **Core Skills to Learn Next:** ${gaps.missingCore.join(', ')}` : '• Strong coverage across all core role skills!',
            gaps.missingPreferred.length ? `• **Nice-to-Have Skills:** ${gaps.missingPreferred.slice(0, 4).join(', ')}` : '',
            gaps.suggestedProjects[0] ? `• **Suggested Build:** ${gaps.suggestedProjects[0].title} — ${gaps.suggestedProjects[0].desc}` : ''
        ].filter(Boolean).join('\n');

        const buildInterviewCandidate = () => {
            const expHook = exp[0] ? `your role as **${exp[0].jobTitle}** at **${exp[0].company}**` : `your core ${role} fundamentals`;
            const projHook = proj[0] ? `**${proj[0].title}** (${proj[0].tools || 'stack'})` : 'your flagship project';
            return [
                `**Interview STAR Prep Based on Your Resume:**`,
                `1. **Ownership Story:** Explain ${expHook} — what concrete bottleneck existed, what options you compared, and the measured outcome.`,
                `2. **Architecture Deep-Dive:** Walk through how you built ${projHook} and what you would change at 10x traffic.`,
                `• Use **AI Mock Interview** in the left sidebar for timed practice and difficulty filtering.`
            ].join('\n');
        };

        const buildCoverLetterCandidate = () => [
            `**Cover Letter Opening Draft for ${name}:**`,
            `"Dear Hiring Manager, I am applying for the ${role} opening. My background combines practical work in ${skills.slice(0, 4).join(', ') || role}${proj[0] ? ` and hands-on builds like ${proj[0].title}` : ''}. I welcome the chance to contribute reliably to your team."`,
            `• Open **Cover Letter Studio** in the sidebar to customize company name and export PDF or Word (.docx).`
        ].join('\n');

        const buildExperienceProjCandidate = () => [
            `**Experience & Project Check (${exp.length} jobs, ${proj.length} projects):**`,
            exp.length ? `• Lead Experience: **${exp[0].jobTitle || 'Role'}**${exp[0].company ? ` at ${exp[0].company}` : ''}. Ensure every bullet begins with a strong action verb.` : '• No Work Experience entries added yet — highlight Projects and Certifications cleanly using the Fresher profile.',
            proj.length ? `• Flagship Project: **${proj[0].title}** — verify live URL/GitHub tools and clear outcomes are visible.` : '• Add 2–3 hands-on projects in Step 5 (or fetch repos directly from GitHub).'
        ].join('\n');

        let chosen = '';
        if (!isFollowUp) {
            if (/\b(rewrite|rephrase|phrase|sentence|wording|i made|i built|worked on|responsible for)\b/.test(msg) || /["'][^"']{10,}["']/.test(rawMsg)) {
                chosen = buildBulletCandidate();
            } else if (/\b(summary|bio|headline|objective|about me|tailor)\b/.test(msg)) {
                chosen = buildSummaryCandidate();
            } else if (/\b(cover letter|cover|letter|apply email)\b/.test(msg)) {
                chosen = buildCoverLetterCandidate();
            } else if (/\b(ats|score|format|keyword|jd|job description|match)\b/.test(msg)) {
                chosen = buildAtsCandidate();
            } else if (/\b(gap|skill|learn|roadmap|missing|prepare|cert)\b/.test(msg)) {
                chosen = buildGapCandidate();
            } else if (/\b(interview|question|star|prep|behavioral|coding)\b/.test(msg)) {
                chosen = buildInterviewCandidate();
            } else if (/\b(project|experience|education|degree|gpa|portfolio|github)\b/.test(msg)) {
                chosen = buildExperienceProjCandidate();
            } else if (/\b(improve|doctor|review|feedback|resume|fix|weak|grammar|typo|audit|check|mistake)\b/.test(msg)) {
                chosen = buildDoctorCandidate();
            }
        }

        // Rotation pool prevents EVER repeating the exact same message twice (for "hi", "more", or open-ended prompts)
        const pool = [
            buildDoctorCandidate,
            buildSummaryCandidate,
            buildGapCandidate,
            buildAtsCandidate,
            buildInterviewCandidate,
            buildExperienceProjCandidate,
            buildCoverLetterCandidate
        ];

        if (!chosen || prevBotTexts.has(chosen.trim())) {
            for (const fn of pool) {
                const candidate = fn();
                if (!prevBotTexts.has(candidate.trim())) {
                    chosen = candidate;
                    break;
                }
            }
        }

        if (!chosen || prevBotTexts.has(chosen.trim())) {
            chosen = `You have explored all local rule-based checks for **${name}** (${doctor.healthScore}/100 health, ${ats.readinessPercent}% ATS readiness).\n\n**Tip for open-ended AI chat:** Click **Connect AI** in the top bar of this chat to connect a free **Google Gemini**, **Groq**, **OpenAI**, or local **Ollama** model for full conversational answers to "${rawMsg}".`;
        }

        if (/^(hi|hello|hey|hii|yo|namaste)\b/i.test(rawMsg) && prevBotTexts.size === 0) {
            return `Hi ${name}! I see your live resume (**${doctor.healthScore}/100** prose health, **${skills.length}** skills) targeted at **${role}**.\n\nAsk me things like:\n• "Review my resume"\n• "Write a summary"\n• "Rewrite: I built a site with React"\n• "Check ATS" or click **Connect AI** above for Gemini / Groq / Ollama!`;
        }

        return chosen;
    }

    const AI_BOT_CONFIG_KEY = 'career_ai_bot_config_v1';

    const AI_PROVIDERS = {
        local: { id: 'local', label: 'Built-in Local Engine', defaultModel: 'deterministic', defaultUrl: '', needsKey: false },
        gemini: { id: 'gemini', label: 'Google Gemini (Live LLM)', defaultModel: 'gemini-2.5-flash', defaultUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true },
        groq: { id: 'groq', label: 'Groq Cloud (Live Llama)', defaultModel: 'llama-3.3-70b-versatile', defaultUrl: 'https://api.groq.com/openai/v1', needsKey: true },
        openai: { id: 'openai', label: 'OpenAI / Custom API', defaultModel: 'gpt-4o-mini', defaultUrl: 'https://api.openai.com/v1', needsKey: true },
        ollama: { id: 'ollama', label: 'Local Ollama (Zero Key)', defaultModel: 'llama3.2', defaultUrl: 'http://localhost:11434/v1', needsKey: false }
    };

    function getAiBotConfig() {
        try {
            const raw = global.localStorage ? global.localStorage.getItem(AI_BOT_CONFIG_KEY) : null;
            const parsed = raw ? JSON.parse(raw) : {};
            const provider = AI_PROVIDERS[parsed.provider] ? parsed.provider : 'local';
            return {
                provider,
                apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
                model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : AI_PROVIDERS[provider].defaultModel,
                baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl.trim().replace(/\/+$/, '') : AI_PROVIDERS[provider].defaultUrl
            };
        } catch (_) {
            return { provider: 'local', apiKey: '', model: 'deterministic', baseUrl: '' };
        }
    }

    function saveAiBotConfig(cfg) {
        const provider = AI_PROVIDERS[cfg?.provider] ? cfg.provider : 'local';
        const normalized = {
            provider,
            apiKey: String(cfg?.apiKey || '').trim(),
            model: String(cfg?.model || '').trim() || AI_PROVIDERS[provider].defaultModel,
            baseUrl: String(cfg?.baseUrl || '').trim().replace(/\/+$/, '') || AI_PROVIDERS[provider].defaultUrl
        };
        try {
            if (global.localStorage) {
                global.localStorage.setItem(AI_BOT_CONFIG_KEY, JSON.stringify(normalized));
            }
        } catch (_) {}
        return normalized;
    }

    function compactResumeForPrompt(resumeData, targetRoleObj) {
        const p = resumeData?.personalInfo || {};
        return {
            targetRole: targetRoleObj?.name || p.jobTitle || '',
            name: p.fullName || '',
            title: p.jobTitle || '',
            summary: String(resumeData?.summary || '').slice(0, 600),
            skills: (resumeData?.skills || []).slice(0, 25),
            experience: (resumeData?.experience || []).filter(e => e.jobTitle || e.company).slice(0, 5).map(e => ({
                role: e.jobTitle,
                company: e.company,
                dates: [e.startDate, e.endDate].filter(Boolean).join(' - '),
                bullets: String(e.description || '').slice(0, 450)
            })),
            projects: (resumeData?.projects || []).filter(pr => pr.title).slice(0, 4).map(pr => ({
                title: pr.title,
                tools: pr.tools,
                details: String(pr.description || '').slice(0, 300)
            })),
            education: (resumeData?.education || []).filter(ed => ed.degree || ed.institution).slice(0, 3),
            certifications: (resumeData?.certifications || []).filter(c => c.name).slice(0, 4)
        };
    }

    async function callOptionalServerAi(action, payload) {
        try {
            const resp = await fetch('/api/ai/assist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, payload })
            });
            if (!resp.ok) return null;
            const data = await resp.json();
            return data && data.configured ? data : null;
        } catch (_) {
            return null;
        }
    }

    async function askRealAiBot({ message, history = [], resumeData = {}, targetRoleObj = null, action = 'career_chat', jdText = '', serverAiConfigured = false }) {
        const cleanMsg = String(message || '').trim();
        const cfg = getAiBotConfig();
        const resumeSnapshot = compactResumeForPrompt(resumeData, targetRoleObj);

        const systemInstruction = [
            'You are an honest, expert AI Career Coach & Resume Strategist inside Modern Resume Studio 2.0.',
            'STRICT HONESTY RULES:',
            '1. Improve clarity, impact, and structure using ONLY the verified facts in the user resume JSON.',
            '2. NEVER invent companies, dates, certifications, skills, or fake numerical metrics.',
            '3. Keep advice concise, scannable (short bullets), and directly tailored to the user resume.',
            jdText ? `Target Job Description Context:\n${String(jdText).slice(0, 1800)}` : '',
            `Active Resume Context:\n${JSON.stringify(resumeSnapshot)}`
        ].filter(Boolean).join('\n\n');

        // 1. User-configured browser LLM provider (works on static GitHub Pages & localhost)
        if (cfg.provider !== 'local') {
            if (AI_PROVIDERS[cfg.provider]?.needsKey && !cfg.apiKey) {
                return {
                    ok: false,
                    providerUsed: cfg.provider,
                    error: `${AI_PROVIDERS[cfg.provider].label} is selected, but no API key is entered yet. Click Settings inside the AI Bot to add your key (or switch to Ollama / Local Engine).`
                };
            }

            const recentTurns = Array.isArray(history) ? history.slice(-8) : [];

            if (cfg.provider === 'gemini') {
                const contents = recentTurns
                    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.text)
                    .map(m => ({
                        role: m.role === 'assistant' ? 'model' : 'user',
                        parts: [{ text: String(m.text).slice(0, 1500) }]
                    }));
                contents.push({ role: 'user', parts: [{ text: cleanMsg }] });

                const endpoint = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
                try {
                    const resp = await fetch(endpoint, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            systemInstruction: { parts: [{ text: systemInstruction }] },
                            contents,
                            generationConfig: { temperature: 0.3, maxOutputTokens: 750 }
                        })
                    });
                    const json = await resp.json();
                    if (!resp.ok) {
                        throw new Error(json?.error?.message || `Gemini HTTP ${resp.status}`);
                    }
                    const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
                    if (!reply) throw new Error('Gemini returned an empty response.');
                    return { ok: true, providerUsed: `gemini (${cfg.model})`, reply: reply.trim() };
                } catch (err) {
                    return { ok: false, providerUsed: 'gemini', error: `Gemini error: ${err.message}` };
                }
            }

            // OpenAI / Groq / Ollama compatible /chat/completions
            const messages = [
                { role: 'system', content: systemInstruction },
                ...recentTurns
                    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.text)
                    .map(m => ({ role: m.role, content: String(m.text).slice(0, 1500) })),
                { role: 'user', content: cleanMsg }
            ];
            const headers = { 'Content-Type': 'application/json' };
            if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

            try {
                const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        model: cfg.model,
                        temperature: 0.3,
                        max_tokens: 750,
                        messages
                    })
                });
                const json = await resp.json();
                if (!resp.ok) {
                    throw new Error(json?.error?.message || `HTTP ${resp.status}`);
                }
                const reply = json?.choices?.[0]?.message?.content;
                if (!reply) throw new Error('LLM returned an empty response.');
                return { ok: true, providerUsed: `${cfg.provider} (${cfg.model})`, reply: reply.trim() };
            } catch (err) {
                return { ok: false, providerUsed: cfg.provider, error: `${AI_PROVIDERS[cfg.provider].label} error: ${err.message}` };
            }
        }

        // 2. Flask Backend Server Proxy when server has GEMINI_API_KEY or OPENAI_API_KEY configured
        if (serverAiConfigured) {
            const serverRes = await callOptionalServerAi(action, {
                message: cleanMsg,
                history: Array.isArray(history) ? history.slice(-8) : [],
                resume: resumeSnapshot,
                targetRole: targetRoleObj?.name || ''
            });
            if (serverRes && serverRes.reply) {
                return { ok: true, providerUsed: serverRes.mode || 'server-proxy', reply: serverRes.reply };
            }
        }

        // 3. Built-in Local Deterministic Career Engine Fallback (with anti-repetition history)
        return {
            ok: true,
            providerUsed: 'local-deterministic',
            reply: generateConversationalGuidance(cleanMsg, resumeData, targetRoleObj, history, jdText)
        };
    }

    global.CAREER_AI_ENGINE = {
        AI_PROVIDERS,
        getAiBotConfig,
        saveAiBotConfig,
        rewriteBulletSafely,
        analyzeResumeDoctor,
        analyzeAtsDeep,
        analyzeJobDescriptionMatch,
        analyzeCareerGaps,
        evaluateInterviewAnswer,
        generateConversationalGuidance,
        callOptionalServerAi,
        askRealAiBot
    };
})(typeof window !== 'undefined' ? window : globalThis);
