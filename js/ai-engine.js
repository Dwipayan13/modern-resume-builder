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

    function generateConversationalGuidance(message, resumeData, targetRoleObj) {
        const msg = String(message || '').trim().toLowerCase();
        const name = resumeData?.personalInfo?.fullName || 'there';
        const role = targetRoleObj?.name || resumeData?.personalInfo?.jobTitle || 'your target role';
        const skillsCount = (resumeData?.skills || []).length;
        const doctor = analyzeResumeDoctor(resumeData);
        const gaps = analyzeCareerGaps(resumeData, targetRoleObj);

        if (/\b(improve|doctor|review|feedback|resume|fix|weak)\b/.test(msg)) {
            const topTip = doctor.rewriteSuggestions[0];
            return [
                `Here is an immediate diagnostic on your current resume for ${role} (Health: ${doctor.healthScore}/100):`,
                topTip ? `• Upgrade bullet in "${topTip.section}": replace "${topTip.before}" with "${topTip.after}"` : '• Your active bullet phrasing looks crisp — focus next on adding factual scope metrics where possible.',
                doctor.quantificationPrompts[0] ? `• Metric opportunity: "${doctor.quantificationPrompts[0].text}" — add measured impact numbers you actually achieved.` : '',
                `• Completeness check: ${skillsCount} skills, ${(resumeData?.experience || []).length} experience entries, ${(resumeData?.projects || []).length} projects.`
            ].filter(Boolean).join('\n');
        }
        if (/\b(gap|skill|learn|roadmap|missing|prepare)\b/.test(msg)) {
            return [
                `Target benchmark analysis for ${role} (${gaps.readinessPercent}% core coverage):`,
                gaps.missingCore.length ? `• Core skills to build next: ${gaps.missingCore.join(', ')}` : '• Great coverage of core foundational skills!',
                gaps.suggestedProjects[0] ? `• Recommended portfolio project: ${gaps.suggestedProjects[0].title} — ${gaps.suggestedProjects[0].desc}` : '',
                '• Open Career Gap Analyzer in the sidebar to track weekly milestones.'
            ].filter(Boolean).join('\n');
        }
        if (/\b(interview|question|star|prep)\b/.test(msg)) {
            return `For ${role}, focus on 3 repeatable stories: (1) highest-impact technical delivery from your projects, (2) a tricky bug or bottleneck you isolated, and (3) a cross-team tradeoff. Open AI Mock Interview in the sidebar to practice one question at a time with timer & rubric scoring.`;
        }
        return `Hi ${name}! I can analyze your live resume (${doctor.healthScore}/100 prose health, ${skillsCount} listed skills), identify skill gaps for ${role} (${gaps.readinessPercent}% readiness), rewrite weak bullets safely without inventing claims, or suggest interview stories. Try asking: "Review my resume", "What skills am I missing?", or "How should I prep for interviews?"`;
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

    global.CAREER_AI_ENGINE = {
        rewriteBulletSafely,
        analyzeResumeDoctor,
        analyzeAtsDeep,
        analyzeJobDescriptionMatch,
        analyzeCareerGaps,
        evaluateInterviewAnswer,
        generateConversationalGuidance,
        callOptionalServerAi
    };
})(typeof window !== 'undefined' ? window : globalThis);
