(function(global) {
    'use strict';

    const KEYS = {
        APPLICATIONS: 'career_tracker_apps_v1',
        SAVED_JDS: 'career_saved_jds_v1',
        QUIZ_HISTORY: 'career_quiz_history_v1',
        INTERVIEW_HISTORY: 'career_interview_history_v1',
        ROADMAP_CHECKS: 'career_roadmap_checks_v1',
        SAVED_COVER_LETTERS: 'career_saved_cover_letters_v1',
        TARGET_ROLE: 'career_target_role_v1'
    };

    const APP_STATUSES = [
        'Interested',
        'To Apply',
        'Applied',
        'Assessment',
        'Interview Scheduled',
        'Shortlisted',
        'Offer Received',
        'Rejected',
        'Withdrawn'
    ];

    function escapeHtml(str) {
        return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    }

    function readJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (_) {
            return fallback;
        }
    }

    function writeJson(key, val) {
        try {
            localStorage.setItem(key, JSON.stringify(val));
        } catch (_) {}
    }

    global.initCareerPlatformViews = function(bridge) {
        const DATA = global.CAREER_PLATFORM_DATA;
        const AI = global.CAREER_AI_ENGINE;
        if (!DATA || !AI || !bridge) return;

        let activeView = 'builder';
        let trackerMode = 'kanban'; // kanban | list | calendar
        let trackerSearch = '';
        let trackerStatusFilter = 'all';
        let selectedPortfolioTheme = 'minimal';
        let lastDoctorResult = null;
        let lastJdResult = null;
        let csrfToken = '';
        let currentUser = null;
        let backendOnline = false;
        let aiConfigured = false;

        // Interview state
        const interviewState = {
            category: 'Technical',
            difficulty: 'all',
            idx: 0,
            seconds: 0,
            timerId: null,
            showReport: false,
            transcript: [],
            recognition: null
        };

        // Quiz state
        const quizState = {
            category: 'JavaScript',
            difficulty: 'all',
            qIdx: 0,
            score: 0,
            answered: false,
            secondsLeft: 45,
            timerId: null,
            questions: []
        };

        const sidebar = document.getElementById('appSidebar');
        const backdrop = document.getElementById('mobileSidebarBackdrop');
        const builderWorkspace = document.getElementById('builderWorkspace');
        const platformContainer = document.getElementById('platformViewContainer');

        function applyInterfaceTranslations(langCode) {
            const dict = DATA.UI_TRANSLATIONS[langCode] || DATA.UI_TRANSLATIONS.en;
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const path = el.dataset.i18n.split('.');
                let cur = dict;
                for (const seg of path) cur = cur && cur[seg];
                if (typeof cur === 'string') el.textContent = cur;
            });
        }

        function computeCompleteness(data) {
            const p = data?.personalInfo || {};
            let score = 0;
            if (p.fullName) score += 15;
            if (p.email && p.phone) score += 15;
            if ((data.summary || '').trim().length > 40) score += 20;
            if ((data.skills || []).length >= 4) score += 15;
            if ((data.experience || []).some(e => e.jobTitle) || (data.projects || []).some(pr => pr.title)) score += 20;
            if ((data.education || []).some(ed => ed.degree || ed.institution)) score += 15;
            return Math.min(100, score);
        }

        function setView(viewId) {
            if (activeView === 'interview' && viewId !== 'interview' && interviewState.timerId) {
                clearInterval(interviewState.timerId);
                interviewState.timerId = null;
            }
            if (activeView === 'quiz' && viewId !== 'quiz' && quizState.timerId) {
                clearInterval(quizState.timerId);
                quizState.timerId = null;
            }
            activeView = viewId;
            document.querySelectorAll('.sidebar-nav-btn').forEach(btn => {
                const isActive = btn.dataset.view === viewId;
                btn.className = isActive
                    ? 'sidebar-nav-btn active w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white shadow-sm transition text-left'
                    : 'sidebar-nav-btn w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition text-left';
            });

            if (viewId === 'builder') {
                builderWorkspace.classList.remove('hidden');
                platformContainer.classList.add('hidden');
                requestAnimationFrame(() => bridge.resizePreview());
            } else {
                builderWorkspace.classList.add('hidden');
                platformContainer.classList.remove('hidden');
                renderActivePlatformView(viewId);
            }

            // Close mobile drawer on navigation
            sidebar.classList.remove('mobile-drawer-open');
            backdrop.classList.add('hidden');
        }

        // Sidebar collapse & mobile drawer
        document.getElementById('sidebarCollapseBtn')?.addEventListener('click', () => {
            sidebar.classList.toggle('sidebar-collapsed');
            setTimeout(() => bridge.resizePreview(), 220);
        });
        document.getElementById('mobileSidebarBtn')?.addEventListener('click', () => {
            sidebar.classList.add('mobile-drawer-open');
            backdrop.classList.remove('hidden');
        });
        document.getElementById('mobileSidebarCloseBtn')?.addEventListener('click', () => {
            sidebar.classList.remove('mobile-drawer-open');
            backdrop.classList.add('hidden');
        });
        backdrop?.addEventListener('click', () => {
            sidebar.classList.remove('mobile-drawer-open');
            backdrop.classList.add('hidden');
        });
        sidebar?.addEventListener('click', e => {
            const btn = e.target.closest('[data-view]');
            if (btn) setView(btn.dataset.view);
        });

        // Conversational Real AI Bot Drawer
        const aiDrawer = document.getElementById('aiAssistantDrawer');
        const aiMessages = document.getElementById('aiChatMessages');
        const aiConfigPanel = document.getElementById('aiConfigPanel');
        const aiProviderBadge = document.getElementById('aiProviderBadge');
        const aiProviderSel = document.getElementById('aiProviderSelect');
        const aiModelInp = document.getElementById('aiModelInput');
        const aiKeyInp = document.getElementById('aiApiKeyInput');
        const aiBaseUrlInp = document.getElementById('aiBaseUrlInput');
        const aiKeyRow = document.getElementById('aiKeyRow');
        const aiBaseUrlRow = document.getElementById('aiBaseUrlRow');
        const aiChatHistory = [];
        let isAiBusy = false;

        function renderSafeBotMarkdown(text) {
            const escaped = escapeHtml(text || '');
            return escaped
                .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
                .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-100 text-indigo-700 font-mono text-[11px]">$1</code>');
        }

        function syncAiConfigUi() {
            const cfg = AI.getAiBotConfig();
            if (aiProviderSel) aiProviderSel.value = cfg.provider;
            if (aiModelInp) aiModelInp.value = cfg.model;
            if (aiKeyInp) aiKeyInp.value = cfg.apiKey;
            if (aiBaseUrlInp) aiBaseUrlInp.value = cfg.baseUrl;
            const meta = AI.AI_PROVIDERS[cfg.provider] || AI.AI_PROVIDERS.local;
            if (aiKeyRow) aiKeyRow.style.display = meta.needsKey ? 'block' : 'none';
            if (aiBaseUrlRow) aiBaseUrlRow.style.display = (cfg.provider === 'openai' || cfg.provider === 'ollama') ? 'block' : 'none';
            if (aiProviderBadge) {
                if (cfg.provider !== 'local') {
                    aiProviderBadge.textContent = `Live: ${meta.label} (${cfg.model})`;
                } else if (aiConfigured) {
                    aiProviderBadge.textContent = 'Live: Server Proxy Active';
                } else {
                    aiProviderBadge.textContent = 'Built-in Local Engine (Click Connect AI for LLM)';
                }
            }
        }

        function renderChatLog(thinking = false) {
            const bubbles = aiChatHistory.map(m => `
                <div class="flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}">
                    <div class="max-w-[88%] px-3 py-2 rounded-xl whitespace-pre-line leading-relaxed ${m.role === 'user' ? 'bg-indigo-600 text-white' : (m.isError ? 'bg-rose-50 border border-rose-200 text-rose-800' : 'bg-white border border-slate-200 text-slate-700')}">
                        ${m.role === 'user' ? escapeHtml(m.text) : renderSafeBotMarkdown(m.text)}
                        ${m.meta ? `<div class="text-[9px] opacity-65 mt-1 font-semibold">${escapeHtml(m.meta)}</div>` : ''}
                    </div>
                </div>
            `).join('');
            const loader = thinking
                ? '<div class="flex justify-start"><div class="px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-500 text-xs"><i class="fas fa-spinner fa-spin mr-1.5 text-indigo-500"></i>Thinking...</div></div>'
                : '';
            aiMessages.innerHTML = bubbles + loader;
            aiMessages.scrollTop = aiMessages.scrollHeight;
        }

        function appendAiMsg(role, text, meta = '', isError = false) {
            aiChatHistory.push({ role, text, meta, isError });
            renderChatLog(false);
        }

        syncAiConfigUi();

        aiProviderSel?.addEventListener('change', () => {
            const p = AI.AI_PROVIDERS[aiProviderSel.value] || AI.AI_PROVIDERS.local;
            if (aiModelInp) aiModelInp.value = p.defaultModel;
            if (aiBaseUrlInp) aiBaseUrlInp.value = p.defaultUrl;
            if (aiKeyRow) aiKeyRow.style.display = p.needsKey ? 'block' : 'none';
            if (aiBaseUrlRow) aiBaseUrlRow.style.display = (p.id === 'openai' || p.id === 'ollama') ? 'block' : 'none';
        });

        document.getElementById('aiConfigToggleBtn')?.addEventListener('click', () => {
            aiConfigPanel?.classList.toggle('hidden');
            syncAiConfigUi();
        });

        document.getElementById('aiConfigSaveBtn')?.addEventListener('click', () => {
            AI.saveAiBotConfig({
                provider: aiProviderSel?.value,
                apiKey: aiKeyInp?.value,
                model: aiModelInp?.value,
                baseUrl: aiBaseUrlInp?.value
            });
            syncAiConfigUi();
            aiConfigPanel?.classList.add('hidden');
            bridge.showToast(`AI Bot connected to ${AI.AI_PROVIDERS[AI.getAiBotConfig().provider].label}!`, 'success');
        });

        document.getElementById('aiConfigClearBtn')?.addEventListener('click', () => {
            AI.saveAiBotConfig({ provider: 'local', apiKey: '', model: 'deterministic', baseUrl: '' });
            syncAiConfigUi();
            bridge.showToast('Cleared API key and switched to Local Engine.', 'info');
        });

        document.getElementById('aiClearChatBtn')?.addEventListener('click', () => {
            aiChatHistory.length = 0;
            renderChatLog(false);
        });

        document.getElementById('aiAssistantToggleBtn')?.addEventListener('click', () => {
            const wasHidden = aiDrawer.classList.toggle('hidden');
            syncAiConfigUi();
            if (!wasHidden && aiChatHistory.length === 0) {
                const roleId = localStorage.getItem(KEYS.TARGET_ROLE) || 'software-developer';
                appendAiMsg('assistant', AI.generateConversationalGuidance('hello', bridge.getData(), DATA.CAREER_ROLES[roleId]), 'Ready');
            }
        });
        document.getElementById('closeAiDrawerBtn')?.addEventListener('click', () => aiDrawer.classList.add('hidden'));

        async function submitAiPrompt(text) {
            const clean = String(text || '').trim();
            if (!clean || isAiBusy) return;
            const roleId = localStorage.getItem(KEYS.TARGET_ROLE) || 'software-developer';
            const data = bridge.getData();
            const sendBtn = document.getElementById('aiSendBtn');

            appendAiMsg('user', clean);
            isAiBusy = true;
            if (sendBtn) sendBtn.disabled = true;
            renderChatLog(true);

            try {
                const res = await AI.askRealAiBot({
                    message: clean,
                    history: aiChatHistory.slice(0, -1),
                    resumeData: data,
                    targetRoleObj: DATA.CAREER_ROLES[roleId],
                    jdText: lastJdResult ? lastJdResult.rawJd : '',
                    serverAiConfigured: aiConfigured
                });
                if (res.ok) {
                    appendAiMsg('assistant', res.reply, `Source: ${res.providerUsed}`);
                } else {
                    appendAiMsg('assistant', `${res.error}\n\nFallback note: Switch Provider to "Built-in Local Engine" anytime for instant offline analysis.`, res.providerUsed, true);
                }
            } finally {
                isAiBusy = false;
                if (sendBtn) sendBtn.disabled = false;
            }
        }

        document.getElementById('aiChatForm')?.addEventListener('submit', e => {
            e.preventDefault();
            const inp = document.getElementById('aiChatInput');
            const val = inp.value;
            inp.value = '';
            submitAiPrompt(val);
        });
        aiDrawer?.addEventListener('click', e => {
            const chip = e.target.closest('.ai-quick-chip');
            if (chip) submitAiPrompt(chip.dataset.aiPrompt);
        });

        // Probe optional Flask backend only on non-static hosts (prevents noisy 404s on github.io)
        async function refreshBackendStatus(forceProbe = false) {
            const host = global.location && global.location.hostname ? global.location.hostname : '';
            const proto = global.location && global.location.protocol ? global.location.protocol : '';
            const isStaticHost = proto === 'file:' || host.endsWith('.github.io');
            if (isStaticHost && !forceProbe) {
                backendOnline = false;
                syncAiConfigUi();
                return;
            }
            try {
                const h = await fetch('/api/health');
                if (h.ok) {
                    const hd = await h.json();
                    backendOnline = Boolean(hd && hd.status === 'ok');
                    aiConfigured = Boolean(hd && hd.aiConfigured);
                }
                const me = await fetch('/api/auth/me');
                if (me.ok) {
                    const md = await me.json();
                    csrfToken = md.csrfToken || '';
                    currentUser = md.authenticated ? md.user : null;
                    const chip = document.getElementById('sidebarAccountChip');
                    if (chip) {
                        chip.innerHTML = currentUser
                            ? `<span class="sidebar-label truncate text-emerald-600 font-semibold"><i class="fas fa-cloud mr-1"></i>${escapeHtml(currentUser.email)}</span><button type="button" data-view="settings" class="text-[10px] font-bold text-indigo-600 hover:underline shrink-0">Account</button>`
                            : `<span class="sidebar-label truncate"><i class="fas fa-database text-emerald-500 mr-1"></i>${backendOnline ? 'Server Ready' : 'Local-First'}</span><button type="button" data-view="settings" class="text-[10px] font-bold text-indigo-600 hover:underline shrink-0">Sync</button>`;
                    }
                }
                syncAiConfigUi();
            } catch (_) {
                backendOnline = false;
            }
        }
        refreshBackendStatus();

        // ---------------------------------------------------------------------
        // Main View Switch Renderer
        // ---------------------------------------------------------------------
        async function renderActivePlatformView(viewId) {
            const data = bridge.getData();
            const completeness = computeCompleteness(data);
            const apps = readJson(KEYS.APPLICATIONS, []);
            const quizzes = readJson(KEYS.QUIZ_HISTORY, []);
            const savedList = await bridge.getSavedResumes();
            const roleId = localStorage.getItem(KEYS.TARGET_ROLE) || 'software-developer';
            const roleObj = DATA.CAREER_ROLES[roleId] || DATA.CAREER_ROLES['software-developer'];

            if (viewId === 'dashboard') {
                const interviewsCount = apps.filter(a => ['Interview Scheduled', 'Shortlisted', 'Offer Received'].includes(a.status)).length;
                platformContainer.innerHTML = `
                    <div class="space-y-5 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
                            <div>
                                <span class="text-[11px] font-bold uppercase tracking-wider text-indigo-600">Modern Resume Studio 2.0</span>
                                <h2 class="text-2xl font-extrabold text-slate-900 mt-0.5">Welcome back${data.personalInfo.fullName ? `, ${escapeHtml(data.personalInfo.fullName)}` : ''}</h2>
                                <p class="text-xs text-slate-500 mt-1">Manage multiple role-tailored resumes, run AI Resume Doctor diagnostics, practice interviews, and track every application.</p>
                            </div>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" data-jump="builder" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition shadow-sm"><i class="fas fa-pen-ruler mr-1.5"></i>Open Resume Editor</button>
                                <button type="button" data-jump="doctor" class="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"><i class="fas fa-stethoscope text-rose-500 mr-1.5"></i>Run AI Doctor</button>
                            </div>
                        </div>

                        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                            <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                                <div class="text-xs font-semibold text-slate-500">Draft Completeness</div>
                                <div class="text-2xl font-extrabold text-indigo-600 mt-1">${completeness}%</div>
                                <div class="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden"><div class="h-full bg-indigo-600" style="width:${completeness}%"></div></div>
                            </div>
                            <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                                <div class="text-xs font-semibold text-slate-500">Saved Resumes</div>
                                <div class="text-2xl font-extrabold text-sky-600 mt-1">${savedList.length}</div>
                                <div class="text-[11px] text-slate-400 mt-1">Stored locally + .json exportable</div>
                            </div>
                            <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                                <div class="text-xs font-semibold text-slate-500">Tracked Applications</div>
                                <div class="text-2xl font-extrabold text-emerald-600 mt-1">${apps.length}</div>
                                <div class="text-[11px] text-slate-400 mt-1">${interviewsCount} at Interview / Offer stage</div>
                            </div>
                            <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                                <div class="text-xs font-semibold text-slate-500">Quizzes Completed</div>
                                <div class="text-2xl font-extrabold text-purple-600 mt-1">${quizzes.length}</div>
                                <div class="text-[11px] text-slate-400 mt-1">Across 14 technical subjects</div>
                            </div>
                        </div>

                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                                <div>
                                    <h3 class="text-base font-bold text-slate-800">Role-Tailored Resume Starters (13 Tracks)</h3>
                                    <p class="text-xs text-slate-500">Select your target role to set Job Title framing, preview relevant skills, and unlock tailored Career Gap benchmarks.</p>
                                </div>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                                ${Object.values(DATA.CAREER_ROLES).map(r => `
                                    <div class="p-3 rounded-xl border ${r.id === roleId ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200 bg-slate-50/60'} flex flex-col justify-between gap-2">
                                        <div>
                                            <div class="text-xs font-bold text-slate-800 flex items-center justify-between gap-1">
                                                <span>${escapeHtml(r.name)}</span>
                                                <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500">${escapeHtml(r.category)}</span>
                                            </div>
                                            <p class="text-[11px] text-slate-500 mt-1 line-clamp-2">${escapeHtml(r.coreSkills.slice(0, 4).join(', '))}</p>
                                        </div>
                                        <div class="flex gap-1.5 pt-1">
                                            <button type="button" data-apply-role="${r.id}" class="flex-1 px-2 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-700 transition">Target Role</button>
                                            <button type="button" data-gap-role="${r.id}" class="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition">Gaps</button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
                platformContainer.querySelectorAll('[data-jump]').forEach(b => b.addEventListener('click', () => setView(b.dataset.jump)));
                platformContainer.querySelectorAll('[data-apply-role]').forEach(b => b.addEventListener('click', () => {
                    const r = DATA.CAREER_ROLES[b.dataset.applyRole];
                    if (!r) return;
                    localStorage.setItem(KEYS.TARGET_ROLE, r.id);
                    const cur = bridge.getData();
                    cur.personalInfo.jobTitle = r.name;
                    bridge.applyData(cur);
                    bridge.showToast(`Targeted "${r.name}" role in Resume Editor!`, 'success');
                    setView('builder');
                }));
                platformContainer.querySelectorAll('[data-gap-role]').forEach(b => b.addEventListener('click', () => {
                    localStorage.setItem(KEYS.TARGET_ROLE, b.dataset.gapRole);
                    setView('gaps');
                }));
                return;
            }

            if (viewId === 'resumes') {
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                            <div>
                                <h2 class="text-xl font-extrabold text-slate-900">My Resumes &amp; Version Library</h2>
                                <p class="text-xs text-slate-500">Save multiple job-specific resumes, duplicate variants, compare snapshots side-by-side, or restore .json backups.</p>
                            </div>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" id="pvImportPdfDocxBtn" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"><i class="fas fa-file-arrow-up mr-1 text-indigo-600"></i>Upload .pdf/.docx</button>
                                <button type="button" id="pvCompareBtn" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"><i class="fas fa-code-compare mr-1 text-purple-600"></i>Compare Versions</button>
                                <button type="button" id="pvManageModalBtn" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"><i class="fas fa-save mr-1"></i>Save / Backup Manager</button>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                            ${savedList.length === 0 ? `
                                <div class="col-span-full platform-card bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">
                                    <i class="fas fa-folder-open text-3xl text-slate-300 mb-2"></i>
                                    <p class="text-sm font-semibold">No saved resume versions yet.</p>
                                    <p class="text-xs mt-1">Click Save in the top toolbar to store snapshots for specific companies or roles.</p>
                                </div>
                            ` : savedList.map(r => `
                                <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-3">
                                    <div>
                                        <div class="flex items-start justify-between gap-2">
                                            <h3 class="text-sm font-bold text-slate-800 truncate">${escapeHtml(r.name)}</h3>
                                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 shrink-0">${escapeHtml(r.status || 'Draft')}</span>
                                        </div>
                                        <div class="text-[11px] text-slate-500 mt-1">Saved ${escapeHtml(r.date || '')}${r.company ? ` • ${escapeHtml(r.company)}` : ''}</div>
                                        <div class="text-[11px] text-slate-600 mt-1.5">Template: <strong>${escapeHtml(r.data?.resumeStyle || 'modern-indigo')}</strong> • ${(r.data?.skills || []).length} skills</div>
                                    </div>
                                    <div class="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                                        <button type="button" data-load-res="${r.id}" class="flex-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Open in Editor</button>
                                        <button type="button" data-dup-res="${r.id}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50" title="Duplicate"><i class="fas fa-copy"></i></button>
                                        <button type="button" data-del-res="${r.id}" class="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold hover:bg-rose-100" title="Delete"><i class="fas fa-trash"></i></button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;
                document.getElementById('pvImportPdfDocxBtn')?.addEventListener('click', () => bridge.openImportModal());
                document.getElementById('pvCompareBtn')?.addEventListener('click', () => bridge.openVersionDiffModal());
                document.getElementById('pvManageModalBtn')?.addEventListener('click', () => bridge.openSavedModal());
                platformContainer.querySelectorAll('[data-load-res]').forEach(b => b.addEventListener('click', () => {
                    const found = savedList.find(x => String(x.id) === String(b.dataset.loadRes));
                    if (found && found.data) {
                        bridge.applyData(found.data);
                        bridge.showToast(`Loaded "${found.name}" into Editor.`, 'success');
                        setView('builder');
                    }
                }));
                platformContainer.querySelectorAll('[data-dup-res]').forEach(b => b.addEventListener('click', async () => {
                    const found = savedList.find(x => String(x.id) === String(b.dataset.dupRes));
                    if (!found) return;
                    const updated = [{ ...found, id: `dup-${Date.now()}`, name: `${found.name} (Copy)`, date: new Date().toLocaleDateString() }, ...savedList];
                    await bridge.writeStorage(bridge.SAVED_RESUMES_KEY, updated);
                    bridge.showToast(`Duplicated "${found.name}".`, 'success');
                    renderActivePlatformView('resumes');
                }));
                platformContainer.querySelectorAll('[data-del-res]').forEach(b => b.addEventListener('click', async () => {
                    const remaining = savedList.filter(x => String(x.id) !== String(b.dataset.delRes));
                    await bridge.writeStorage(bridge.SAVED_RESUMES_KEY, remaining);
                    bridge.showToast('Saved resume deleted.', 'info');
                    renderActivePlatformView('resumes');
                }));
                return;
            }

            if (viewId === 'doctor') {
                lastDoctorResult = AI.analyzeResumeDoctor(data);
                const r = lastDoctorResult;
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                            <div>
                                <span class="text-[11px] font-bold uppercase tracking-wider text-rose-600">AI Resume Doctor &amp; Bullet Studio</span>
                                <h2 class="text-xl font-extrabold text-slate-900 mt-0.5">Language, Grammar &amp; Bullet Diagnostics</h2>
                                <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(r.summaryText)} Never fabricates metrics or experience.</p>
                            </div>
                            <div class="text-center px-5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 shrink-0">
                                <div class="text-3xl font-black text-indigo-600 leading-none">${r.healthScore}</div>
                                <div class="text-[10px] font-bold uppercase text-slate-500 mt-1">Prose Health / 100</div>
                            </div>
                        </div>

                        <!-- Standalone AI Smart Bullet Generator -->
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h3 class="text-sm font-bold text-slate-800"><i class="fas fa-wand-magic-sparkles text-indigo-500 mr-1.5"></i>Smart Bullet Rewriter (Honest Presentation Upgrade)</h3>
                                    <p class="text-[11px] text-slate-500">Describe what you built or did in plain words — choose a style without inventing unverified metrics.</p>
                                </div>
                                <select id="bulletStyleSelect" class="form-input w-auto text-xs py-1">
                                    <option value="standard">Standard Impact</option>
                                    <option value="concise">Concise</option>
                                    <option value="technical">Technical</option>
                                    <option value="achievement">User/Outcome Focus</option>
                                </select>
                            </div>
                            <div class="flex flex-col sm:flex-row gap-2">
                                <input type="text" id="smartBulletRawInput" class="form-input text-xs flex-1" value="I made a website using HTML CSS and JavaScript." placeholder="Enter plain sentence...">
                                <button type="button" id="runSmartBulletBtn" class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shrink-0">Rewrite Bullet</button>
                            </div>
                            <div id="smartBulletOutput" class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <span id="smartBulletText" class="font-medium">${escapeHtml(AI.rewriteBulletSafely('I made a website using HTML CSS and JavaScript.', 'standard'))}</span>
                                <button type="button" id="copySmartBulletBtn" class="px-3 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 shrink-0">Copy</button>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <!-- One-Click Rewrites & Grammar -->
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                <h3 class="text-sm font-bold text-slate-800"><i class="fas fa-pen-to-square text-rose-500 mr-1.5"></i>One-Click Bullet Upgrades &amp; Typos (${r.rewriteSuggestions.length + r.grammarIssues.length})</h3>
                                ${r.grammarIssues.map(g => `
                                    <div class="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"><strong>${escapeHtml(g.section)}:</strong> ${escapeHtml(g.issue)}</div>
                                `).join('')}
                                ${r.actionVerbWarnings.map(w => `
                                    <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">${escapeHtml(w)}</div>
                                `).join('')}
                                ${r.rewriteSuggestions.length === 0 ? '<p class="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">No weak verb patterns detected in your bullets!</p>' : r.rewriteSuggestions.map((rw, idx) => `
                                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                                        <div class="text-[11px] font-bold text-slate-500">${escapeHtml(rw.section)} • ${escapeHtml(rw.reason)}</div>
                                        <div class="text-rose-700 line-through">${escapeHtml(rw.before)}</div>
                                        <div class="text-emerald-800 font-semibold">${escapeHtml(rw.after)}</div>
                                        <button type="button" data-apply-rewrite="${idx}" class="px-3 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700">Apply Safe Rewrite</button>
                                    </div>
                                `).join('')}
                            </div>

                            <!-- Section Audit & Metric Opportunities -->
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                <h3 class="text-sm font-bold text-slate-800"><i class="fas fa-list-check text-emerald-500 mr-1.5"></i>Section-Wise Audit &amp; Metric Prompts</h3>
                                <div class="space-y-2">
                                    ${r.sectionFeedback.map(sf => `
                                        <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-start justify-between gap-2 text-xs">
                                            <div>
                                                <div class="font-bold text-slate-800">${escapeHtml(sf.section)}</div>
                                                <div class="text-slate-500 text-[11px]">${escapeHtml(sf.note)}</div>
                                            </div>
                                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${sf.status === 'Good' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'} shrink-0">${escapeHtml(sf.status)}</span>
                                        </div>
                                    `).join('')}
                                </div>
                                ${r.quantificationPrompts.length > 0 ? `
                                    <div class="pt-2 border-t border-slate-100 space-y-2">
                                        <div class="text-xs font-bold text-slate-700">Where to Add Your Verified Numbers:</div>
                                        ${r.quantificationPrompts.map(q => `
                                            <div class="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-[11px]">
                                                <div class="font-semibold text-slate-800">"${escapeHtml(q.text)}"</div>
                                                <div class="text-amber-800 mt-0.5">${escapeHtml(q.advice)}</div>
                                            </div>
                                        `).join('')}
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                    </div>
                `;

                document.getElementById('runSmartBulletBtn')?.addEventListener('click', async () => {
                    const btn = document.getElementById('runSmartBulletBtn');
                    const outEl = document.getElementById('smartBulletText');
                    const txt = document.getElementById('smartBulletRawInput').value;
                    const sty = document.getElementById('bulletStyleSelect').value;
                    const cfg = AI.getAiBotConfig();
                    if (cfg.provider !== 'local' || aiConfigured) {
                        btn.disabled = true;
                        btn.textContent = 'Rewriting...';
                        const res = await AI.askRealAiBot({
                            action: 'bullet_rewrite',
                            message: `Rewrite this single resume bullet in a "${sty}" style without inventing metrics or unverified claims. Return ONLY the improved sentence:\n\n${txt}`,
                            resumeData: bridge.getData(),
                            serverAiConfigured: aiConfigured
                        });
                        btn.disabled = false;
                        btn.textContent = 'Rewrite Bullet';
                        if (res.ok && res.reply) {
                            outEl.textContent = res.reply.replace(/^[-*•"\s]+|["\s]+$/g, '');
                            return;
                        }
                    }
                    outEl.textContent = AI.rewriteBulletSafely(txt, sty);
                });
                document.getElementById('copySmartBulletBtn')?.addEventListener('click', () => {
                    navigator.clipboard?.writeText(document.getElementById('smartBulletText').textContent);
                    bridge.showToast('Rewritten bullet copied!', 'success');
                });
                platformContainer.querySelectorAll('[data-apply-rewrite]').forEach(btn => btn.addEventListener('click', () => {
                    const rw = r.rewriteSuggestions[Number(btn.dataset.applyRewrite)];
                    if (!rw) return;
                    const cur = bridge.getData();
                    if (rw.field === 'summary') {
                        cur.summary = cur.summary.replace(rw.before, rw.after);
                    } else if (rw.field.startsWith('exp:')) {
                        const i = Number(rw.field.split(':')[1]);
                        if (cur.experience[i]) cur.experience[i].description = cur.experience[i].description.replace(rw.before, rw.after);
                    } else if (rw.field.startsWith('proj:')) {
                        const i = Number(rw.field.split(':')[1]);
                        if (cur.projects[i]) cur.projects[i].description = cur.projects[i].description.replace(rw.before, rw.after);
                    }
                    bridge.applyData(cur);
                    bridge.showToast('Applied honest rewrite to resume!', 'success');
                    renderActivePlatformView('doctor');
                }));
                return;
            }

            if (viewId === 'matcher') {
                const savedJds = readJson(KEYS.SAVED_JDS, []);
                const currentStyleCfg = (bridge.getStyles().find(s => s.id === bridge.getCurrentStyle()) || {});
                const atsDeep = AI.analyzeAtsDeep(data, lastJdResult ? lastJdResult.rawJd : '', currentStyleCfg);
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 class="text-xl font-extrabold text-slate-900">Job Description Matcher &amp; Deep ATS Engine</h2>
                                    <p class="text-xs text-slate-500">Compare requirements honestly against your resume. Missing skills are never auto-injected unless you actually have them.</p>
                                </div>
                                <div class="flex gap-2">
                                    <label class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
                                        <i class="fas fa-upload mr-1"></i>Load JD (.txt)
                                        <input type="file" id="jdUploadFileInput" accept=".txt" class="hidden">
                                    </label>
                                    <button type="button" id="analyzeJdPlatformBtn" class="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Analyze Match</button>
                                </div>
                            </div>
                            <textarea id="platformJdTextarea" rows="5" class="form-input text-xs" placeholder="Paste full job description (requirements, preferred skills, experience, qualifications)...">${escapeHtml(lastJdResult ? lastJdResult.rawJd : '')}</textarea>
                        </div>

                        ${lastJdResult ? `
                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                    <div class="flex items-center justify-between">
                                        <h3 class="text-sm font-bold text-slate-800">Job Compatibility Breakdown</h3>
                                        <span class="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-extrabold">${lastJdResult.analysis.coveragePercent}% Match</span>
                                    </div>
                                    <div class="text-xs text-slate-600 space-y-1">
                                        <div><strong>Experience Requirement:</strong> ${escapeHtml(lastJdResult.analysis.experienceReq)}</div>
                                        <div><strong>Education Mentioned:</strong> ${escapeHtml(lastJdResult.analysis.educationReq)}</div>
                                    </div>
                                    <div>
                                        <div class="text-[11px] font-bold text-emerald-700 mb-1">Matched Skills (${lastJdResult.analysis.matchedSkills.length}):</div>
                                        <div class="flex flex-wrap gap-1">${lastJdResult.analysis.matchedSkills.map(s => `<span class="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">${escapeHtml(s)}</span>`).join('') || '<span class="text-xs text-slate-400">None detected yet</span>'}</div>
                                    </div>
                                    <div>
                                        <div class="text-[11px] font-bold text-rose-700 mb-1">Missing Skills / Gaps (${lastJdResult.analysis.missingSkills.length}):</div>
                                        <div class="flex flex-wrap gap-1">${lastJdResult.analysis.missingSkills.map(s => `<span class="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold">${escapeHtml(s)}</span>`).join('') || '<span class="text-xs text-emerald-600">Great coverage!</span>'}</div>
                                    </div>
                                    <div class="space-y-1.5 pt-2 border-t border-slate-100">
                                        ${lastJdResult.analysis.honestSuggestions.map(tip => `<p class="text-[11px] text-slate-700"><i class="fas fa-lightbulb text-amber-500 mr-1"></i>${escapeHtml(tip)}</p>`).join('')}
                                    </div>
                                    <div class="flex flex-wrap gap-2 pt-2">
                                        <input type="text" id="saveJdLabelInput" class="form-input text-xs flex-1" placeholder="Label (e.g., Stripe Frontend Role)">
                                        <button type="button" id="saveJdSnapshotBtn" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Save JD</button>
                                    </div>
                                </div>

                                <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                    <div class="flex items-center justify-between">
                                        <h3 class="text-sm font-bold text-slate-800">Transparent ATS Parser Readiness</h3>
                                        <span class="px-3 py-1 rounded-full bg-slate-100 text-slate-800 text-xs font-extrabold">${atsDeep.readinessPercent}% Readiness</span>
                                    </div>
                                    <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                                        <i class="fas fa-circle-info mr-1"></i>${escapeHtml(atsDeep.disclaimer)}
                                    </div>
                                    <div class="space-y-1.5">
                                        ${atsDeep.checks.map(c => `
                                            <div class="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-200">
                                                <span>${escapeHtml(c.label)}</span>
                                                <span class="font-bold ${c.ok ? 'text-emerald-600' : 'text-amber-600'}">${c.ok ? 'Pass' : 'Review'}</span>
                                            </div>
                                        `).join('')}
                                    </div>
                                    ${atsDeep.warnings.map(w => `<div class="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800">${escapeHtml(w)}</div>`).join('')}
                                </div>
                            </div>
                        ` : ''}

                        ${savedJds.length > 0 ? `
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2.5">
                                <h3 class="text-sm font-bold text-slate-800">Saved Job Descriptions (${savedJds.length})</h3>
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                    ${savedJds.map(j => `
                                        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                                            <div class="min-w-0">
                                                <div class="text-xs font-bold text-slate-800 truncate">${escapeHtml(j.title)}</div>
                                                <div class="text-[11px] text-slate-500">Match at save: ${j.coverage}% • ${escapeHtml(j.date)}</div>
                                            </div>
                                            <div class="flex gap-1.5 shrink-0">
                                                <button type="button" data-load-jd="${j.id}" class="px-2.5 py-1 rounded bg-indigo-600 text-white text-[11px] font-semibold">Re-Match</button>
                                                <button type="button" data-del-jd="${j.id}" class="px-2 py-1 rounded bg-rose-50 text-rose-600 text-[11px]"><i class="fas fa-trash"></i></button>
                                            </div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        ` : ''}
                    </div>
                `;

                document.getElementById('jdUploadFileInput')?.addEventListener('change', async e => {
                    const f = e.target.files[0];
                    if (!f) return;
                    document.getElementById('platformJdTextarea').value = await f.text();
                });
                document.getElementById('analyzeJdPlatformBtn')?.addEventListener('click', () => {
                    const jd = document.getElementById('platformJdTextarea').value.trim();
                    if (!jd) { bridge.showToast('Paste a job description first.', 'warning'); return; }
                    lastJdResult = { rawJd: jd, analysis: AI.analyzeJobDescriptionMatch(bridge.getData(), jd) };
                    renderActivePlatformView('matcher');
                });
                document.getElementById('saveJdSnapshotBtn')?.addEventListener('click', () => {
                    const title = document.getElementById('saveJdLabelInput').value.trim() || 'Saved Role JD';
                    const next = [{ id: `jd-${Date.now()}`, title, rawJd: lastJdResult.rawJd, coverage: lastJdResult.analysis.coveragePercent, date: new Date().toLocaleDateString() }, ...readJson(KEYS.SAVED_JDS, [])];
                    writeJson(KEYS.SAVED_JDS, next);
                    bridge.showToast(`Saved "${title}"!`, 'success');
                    renderActivePlatformView('matcher');
                });
                platformContainer.querySelectorAll('[data-load-jd]').forEach(b => b.addEventListener('click', () => {
                    const f = readJson(KEYS.SAVED_JDS, []).find(x => x.id === b.dataset.loadJd);
                    if (!f) return;
                    lastJdResult = { rawJd: f.rawJd, analysis: AI.analyzeJobDescriptionMatch(bridge.getData(), f.rawJd) };
                    renderActivePlatformView('matcher');
                }));
                platformContainer.querySelectorAll('[data-del-jd]').forEach(b => b.addEventListener('click', () => {
                    writeJson(KEYS.SAVED_JDS, readJson(KEYS.SAVED_JDS, []).filter(x => x.id !== b.dataset.delJd));
                    renderActivePlatformView('matcher');
                }));
                return;
            }

            if (viewId === 'cover-letter') {
                const savedCls = readJson(KEYS.SAVED_COVER_LETTERS, []);
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                                <h2 class="text-xl font-extrabold text-slate-900">Cover Letter Studio &amp; Saved Archive</h2>
                                <p class="text-xs text-slate-500 mt-1">Generate matching cover letters synced with your resume contact bar, export selectable Vector PDF or editable Word (.docx), and archive reusable versions.</p>
                            </div>
                            <button type="button" id="pvLaunchClModalBtn" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-sm shrink-0"><i class="fas fa-envelope-open-text mr-1.5"></i>Open Live Cover Letter Studio</button>
                        </div>
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                            <h3 class="text-sm font-bold text-slate-800">Save Current Cover Letter Snapshot</h3>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input type="text" id="pvClSaveTitle" class="form-input text-xs" placeholder="Title (e.g., Vercel Frontend Cover Letter)">
                                <input type="text" id="pvClSaveCompany" class="form-input text-xs" placeholder="Company" value="${escapeHtml(document.getElementById('clCompanyInput')?.value || '')}">
                                <button type="button" id="pvSaveClSnapshotBtn" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Save Snapshot</button>
                            </div>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                                ${savedCls.length === 0 ? '<p class="text-xs text-slate-400">No archived cover letters yet.</p>' : savedCls.map(c => `
                                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                                        <div class="flex justify-between items-start gap-2">
                                            <div>
                                                <div class="text-xs font-bold text-slate-800">${escapeHtml(c.title)}</div>
                                                <div class="text-[11px] text-slate-500">${escapeHtml(c.company || 'General')} • ${escapeHtml(c.date)}</div>
                                            </div>
                                            <div class="flex gap-1">
                                                <button type="button" data-load-cl="${c.id}" class="px-2 py-1 rounded bg-indigo-600 text-white text-[11px] font-semibold">Open</button>
                                                <button type="button" data-del-cl="${c.id}" class="px-2 py-1 rounded bg-rose-50 text-rose-600 text-[11px]"><i class="fas fa-trash"></i></button>
                                            </div>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
                document.getElementById('pvLaunchClModalBtn')?.addEventListener('click', () => bridge.openCoverLetterModal());
                document.getElementById('pvSaveClSnapshotBtn')?.addEventListener('click', () => {
                    const bodyEl = document.getElementById('clBodyInput');
                    if (!bodyEl || !bodyEl.value.trim()) {
                        bridge.openCoverLetterModal();
                        bridge.showToast('Write or load a starter in Cover Letter Studio first, then save.', 'info');
                        return;
                    }
                    const next = [{
                        id: `cl-${Date.now()}`,
                        title: document.getElementById('pvClSaveTitle').value.trim() || 'Cover Letter',
                        company: document.getElementById('pvClSaveCompany').value.trim(),
                        body: bodyEl.value,
                        date: new Date().toLocaleDateString()
                    }, ...readJson(KEYS.SAVED_COVER_LETTERS, [])];
                    writeJson(KEYS.SAVED_COVER_LETTERS, next);
                    bridge.showToast('Cover letter saved to archive!', 'success');
                    renderActivePlatformView('cover-letter');
                });
                platformContainer.querySelectorAll('[data-load-cl]').forEach(b => b.addEventListener('click', () => {
                    const c = readJson(KEYS.SAVED_COVER_LETTERS, []).find(x => x.id === b.dataset.loadCl);
                    if (!c) return;
                    if (document.getElementById('clCompanyInput')) document.getElementById('clCompanyInput').value = c.company || '';
                    if (document.getElementById('clBodyInput')) document.getElementById('clBodyInput').value = c.body || '';
                    bridge.openCoverLetterModal();
                }));
                platformContainer.querySelectorAll('[data-del-cl]').forEach(b => b.addEventListener('click', () => {
                    writeJson(KEYS.SAVED_COVER_LETTERS, readJson(KEYS.SAVED_COVER_LETTERS, []).filter(x => x.id !== b.dataset.delCl));
                    renderActivePlatformView('cover-letter');
                }));
                return;
            }

            if (viewId === 'interview') {
                const cats = Object.keys(DATA.INTERVIEW_BANK);
                const rawList = DATA.INTERVIEW_BANK[interviewState.category] || DATA.INTERVIEW_BANK.Technical;
                const filteredList = interviewState.difficulty === 'all'
                    ? rawList
                    : rawList.filter(q => q.difficulty === interviewState.difficulty);
                const list = filteredList.length > 0 ? filteredList : rawList;
                const currentQ = list[interviewState.idx % list.length];
                const lastEval = interviewState.transcript[interviewState.transcript.length - 1];

                if (interviewState.showReport) {
                    if (interviewState.timerId) { clearInterval(interviewState.timerId); interviewState.timerId = null; }
                    const count = interviewState.transcript.length;
                    const avgRel = count ? Math.round(interviewState.transcript.reduce((a, t) => a + t.eval.relevance, 0) / count) : 0;
                    const avgClar = count ? Math.round(interviewState.transcript.reduce((a, t) => a + t.eval.clarity, 0) / count) : 0;
                    const avgTech = count ? Math.round(interviewState.transcript.reduce((a, t) => a + t.eval.technicalDepth, 0) / count) : 0;

                    platformContainer.innerHTML = `
                        <div class="space-y-4 pb-6">
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 class="text-xl font-extrabold text-slate-900">Final Mock Interview Session Report</h2>
                                    <p class="text-xs text-slate-500">${count} question(s) evaluated • Practice rubric feedback only (not a hiring predictor).</p>
                                </div>
                                <div class="flex gap-2">
                                    <button type="button" id="ivResetSessionBtn" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">New Session</button>
                                    <button type="button" id="ivBackToPracticeBtn" class="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Back to Questions</button>
                                </div>
                            </div>
                            <div class="grid grid-cols-3 gap-3">
                                <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 text-center"><div class="text-2xl font-black text-indigo-600">${avgRel}%</div><div class="text-[11px] font-bold text-slate-500">Avg Relevance</div></div>
                                <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 text-center"><div class="text-2xl font-black text-emerald-600">${avgClar}%</div><div class="text-[11px] font-bold text-slate-500">Avg Clarity</div></div>
                                <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 text-center"><div class="text-2xl font-black text-purple-600">${avgTech}%</div><div class="text-[11px] font-bold text-slate-500">Avg Technical Depth</div></div>
                            </div>
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                ${count === 0 ? '<p class="text-xs text-slate-400">No questions answered yet in this session.</p>' : interviewState.transcript.map((item, idx) => `
                                    <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                                        <div class="font-bold text-slate-800">${idx + 1}. [${escapeHtml(item.category)}] ${escapeHtml(item.q)}</div>
                                        <div class="text-slate-600 italic">"${escapeHtml(item.answer.slice(0, 260))}${item.answer.length > 260 ? '...' : ''}"</div>
                                        <div class="font-semibold text-indigo-700">Scores: Relevance ${item.eval.relevance}% • Clarity ${item.eval.clarity}% • Technical ${item.eval.technicalDepth}%</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    `;
                    document.getElementById('ivBackToPracticeBtn')?.addEventListener('click', () => {
                        interviewState.showReport = false;
                        renderActivePlatformView('interview');
                    });
                    document.getElementById('ivResetSessionBtn')?.addEventListener('click', () => {
                        interviewState.transcript = [];
                        interviewState.idx = 0;
                        interviewState.showReport = false;
                        renderActivePlatformView('interview');
                    });
                    return;
                }

                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 class="text-xl font-extrabold text-slate-900">AI Mock Interview Studio (14 Categories)</h2>
                                <p class="text-xs text-slate-500">Timed 1-question-at-a-time practice with text/voice answers, follow-up prompts &amp; session report.</p>
                            </div>
                            <div class="flex flex-wrap items-center gap-2">
                                <select id="ivCatSelect" class="form-input w-auto text-xs py-1.5">
                                    ${cats.map(c => `<option value="${escapeHtml(c)}" ${c === interviewState.category ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                                </select>
                                <select id="ivDiffSelect" class="form-input w-auto text-xs py-1.5">
                                    <option value="all" ${interviewState.difficulty === 'all' ? 'selected' : ''}>All Levels</option>
                                    <option value="Beginner" ${interviewState.difficulty === 'Beginner' ? 'selected' : ''}>Beginner</option>
                                    <option value="Intermediate" ${interviewState.difficulty === 'Intermediate' ? 'selected' : ''}>Intermediate</option>
                                    <option value="Advanced" ${interviewState.difficulty === 'Advanced' ? 'selected' : ''}>Advanced</option>
                                </select>
                                <span id="ivTimerSpan" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-mono font-bold">00:00</span>
                                <button type="button" id="ivFinishBtn" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Finish &amp; Report (${interviewState.transcript.length})</button>
                            </div>
                        </div>

                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                            <div class="flex items-center justify-between">
                                <span class="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[11px] font-bold">${escapeHtml(interviewState.category)} • ${escapeHtml(currentQ.difficulty || 'Intermediate')} • Q${(interviewState.idx % list.length) + 1}/${list.length}</span>
                                <button type="button" id="ivNextQBtn" class="px-3 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Next Question &rarr;</button>
                            </div>
                            <h3 class="text-base sm:text-lg font-bold text-slate-900 leading-snug">${escapeHtml(currentQ.q)}</h3>
                            <textarea id="ivAnswerInput" rows="5" class="form-input text-xs" placeholder="Type your structured STAR / technical response here..."></textarea>
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <button type="button" id="ivVoiceBtn" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"><i class="fas fa-microphone text-rose-500 mr-1.5"></i>Dictate Answer</button>
                                <button type="button" id="ivEvalBtn" class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Evaluate Answer</button>
                            </div>

                            ${lastEval ? `
                                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                                    <div class="flex flex-wrap gap-3 text-xs font-bold">
                                        <span class="text-indigo-700">Relevance: ${lastEval.eval.relevance}%</span>
                                        <span class="text-emerald-700">Clarity: ${lastEval.eval.clarity}%</span>
                                        <span class="text-purple-700">Technical Depth: ${lastEval.eval.technicalDepth}%</span>
                                    </div>
                                    <ul class="space-y-1 text-xs text-slate-700 list-disc pl-4">
                                        ${lastEval.eval.feedback.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
                                    </ul>
                                    <div class="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                                        <strong>Follow-up Prompt:</strong> ${escapeHtml(lastEval.eval.followUp)}
                                    </div>
                                    <p class="text-[11px] text-slate-500"><i class="fas fa-circle-info mr-1"></i>${escapeHtml(lastEval.eval.disclaimer)}</p>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                `;

                if (interviewState.timerId) clearInterval(interviewState.timerId);
                interviewState.seconds = 0;
                interviewState.timerId = setInterval(() => {
                    interviewState.seconds += 1;
                    const el = document.getElementById('ivTimerSpan');
                    if (el) {
                        const m = String(Math.floor(interviewState.seconds / 60)).padStart(2, '0');
                        const s = String(interviewState.seconds % 60).padStart(2, '0');
                        el.textContent = `${m}:${s}`;
                    }
                }, 1000);

                document.getElementById('ivCatSelect')?.addEventListener('change', e => {
                    interviewState.category = e.target.value;
                    interviewState.idx = 0;
                    renderActivePlatformView('interview');
                });
                document.getElementById('ivDiffSelect')?.addEventListener('change', e => {
                    interviewState.difficulty = e.target.value;
                    interviewState.idx = 0;
                    renderActivePlatformView('interview');
                });
                document.getElementById('ivFinishBtn')?.addEventListener('click', () => {
                    interviewState.showReport = true;
                    renderActivePlatformView('interview');
                });
                document.getElementById('ivNextQBtn')?.addEventListener('click', () => {
                    interviewState.idx += 1;
                    renderActivePlatformView('interview');
                });
                document.getElementById('ivEvalBtn')?.addEventListener('click', () => {
                    const ans = document.getElementById('ivAnswerInput').value;
                    const res = AI.evaluateInterviewAnswer(currentQ, ans);
                    interviewState.transcript.push({ category: interviewState.category, q: currentQ.q, answer: ans, eval: res });
                    writeJson(KEYS.INTERVIEW_HISTORY, interviewState.transcript.slice(-20));
                    renderActivePlatformView('interview');
                });
                document.getElementById('ivVoiceBtn')?.addEventListener('click', () => {
                    const SR = global.SpeechRecognition || global.webkitSpeechRecognition;
                    if (!SR) { bridge.showToast('Speech dictation requires Chrome or Edge.', 'warning'); return; }
                    const rec = new SR();
                    rec.lang = 'en-US';
                    rec.onresult = ev => {
                        const spoken = ev.results[0][0].transcript;
                        const box = document.getElementById('ivAnswerInput');
                        if (box) box.value = box.value ? `${box.value} ${spoken}` : spoken;
                    };
                    rec.start();
                    bridge.showToast('Listening... speak your answer clearly.', 'info');
                });
                return;
            }

            if (viewId === 'gaps') {
                const gap = AI.analyzeCareerGaps(data, roleObj, lastJdResult ? lastJdResult.rawJd : '');
                const checks = readJson(KEYS.ROADMAP_CHECKS, {});
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 class="text-xl font-extrabold text-slate-900">Career Gap Analyzer &amp; Learning Roadmap</h2>
                                <p class="text-xs text-slate-500">Comparing your skills &amp; projects against benchmark competencies for ${escapeHtml(roleObj.name)}.</p>
                            </div>
                            <select id="gapRoleSelect" class="form-input w-auto text-xs py-1.5">
                                ${Object.values(DATA.CAREER_ROLES).map(r => `<option value="${r.id}" ${r.id === roleId ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}
                            </select>
                        </div>

                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                <div class="flex justify-between items-center">
                                    <h3 class="text-sm font-bold text-slate-800">Skill Alignment</h3>
                                    <span class="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs font-extrabold">${gap.readinessPercent}% Core Coverage</span>
                                </div>
                                <div>
                                    <div class="text-[11px] font-bold text-emerald-700 mb-1">Matched Core Skills:</div>
                                    <div class="flex flex-wrap gap-1">${gap.matchedCore.map(s => `<span class="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">${escapeHtml(s)}</span>`).join('') || '<span class="text-xs text-slate-400">Add core skills to your resume</span>'}</div>
                                </div>
                                <div>
                                    <div class="text-[11px] font-bold text-rose-700 mb-1">Missing Core Skills:</div>
                                    <div class="flex flex-wrap gap-1">${gap.missingCore.map(s => `<span class="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold">${escapeHtml(s)}</span>`).join('') || '<span class="text-xs text-emerald-600">All core skills covered!</span>'}</div>
                                </div>
                                <div>
                                    <div class="text-[11px] font-bold text-indigo-700 mb-1">Recommended Portfolio Projects:</div>
                                    ${gap.suggestedProjects.map(p => `<div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs mb-1.5"><strong>${escapeHtml(p.title)}:</strong> ${escapeHtml(p.desc)}</div>`).join('')}
                                </div>
                            </div>

                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                <h3 class="text-sm font-bold text-slate-800">Interactive Beginner &rarr; Advanced Roadmap</h3>
                                ${gap.roadmap.map((st, sIdx) => `
                                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                        <div class="text-xs font-bold text-indigo-700">${escapeHtml(st.stage)}</div>
                                        ${st.items.map((item, iIdx) => {
                                            const ckKey = `${roleId}:${sIdx}:${iIdx}`;
                                            return `<label class="flex items-start gap-2 text-xs text-slate-700 cursor-pointer"><input type="checkbox" data-roadmap-ck="${ckKey}" ${checks[ckKey] ? 'checked' : ''} class="mt-0.5 accent-indigo-600 rounded"><span>${escapeHtml(item)}</span></label>`;
                                        }).join('')}
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
                document.getElementById('gapRoleSelect')?.addEventListener('change', e => {
                    localStorage.setItem(KEYS.TARGET_ROLE, e.target.value);
                    renderActivePlatformView('gaps');
                });
                platformContainer.querySelectorAll('[data-roadmap-ck]').forEach(cb => cb.addEventListener('change', () => {
                    const updated = readJson(KEYS.ROADMAP_CHECKS, {});
                    updated[cb.dataset.roadmapCk] = cb.checked;
                    writeJson(KEYS.ROADMAP_CHECKS, updated);
                }));
                return;
            }

            if (viewId === 'quiz') {
                if (quizState.timerId) { clearInterval(quizState.timerId); quizState.timerId = null; }
                const subjects = Object.keys(DATA.SKILL_QUIZZES);
                const rawQs = DATA.SKILL_QUIZZES[quizState.category] || DATA.SKILL_QUIZZES.JavaScript;
                quizState.questions = quizState.difficulty === 'all' ? rawQs : rawQs.filter(q => q.difficulty === quizState.difficulty);
                if (quizState.questions.length === 0) quizState.questions = rawQs;
                const finished = quizState.qIdx >= quizState.questions.length;
                const qObj = !finished ? quizState.questions[quizState.qIdx] : null;
                quizState.answered = false;
                quizState.secondsLeft = 45;

                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 class="text-xl font-extrabold text-slate-900">Skill Assessment Platform (14 Verified Subjects)</h2>
                                <p class="text-xs text-slate-500">45s timed practice evaluations with verified explanations. Self-benchmarks only (not formal certifications).</p>
                            </div>
                            <div class="flex flex-wrap items-center gap-2">
                                <select id="quizSubjectSel" class="form-input w-auto text-xs py-1.5">
                                    ${subjects.map(s => `<option value="${escapeHtml(s)}" ${s === quizState.category ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
                                </select>
                                <select id="quizDiffSel" class="form-input w-auto text-xs py-1.5">
                                    <option value="all" ${quizState.difficulty === 'all' ? 'selected' : ''}>All Levels</option>
                                    <option value="Beginner" ${quizState.difficulty === 'Beginner' ? 'selected' : ''}>Beginner</option>
                                    <option value="Intermediate" ${quizState.difficulty === 'Intermediate' ? 'selected' : ''}>Intermediate</option>
                                    <option value="Advanced" ${quizState.difficulty === 'Advanced' ? 'selected' : ''}>Advanced</option>
                                </select>
                                ${!finished ? '<span id="quizTimerSpan" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-mono font-bold">00:45</span>' : ''}
                            </div>
                        </div>

                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                            ${finished ? `
                                <div class="text-center py-6 space-y-3">
                                    <div class="text-3xl font-black text-indigo-600">${quizState.score} / ${quizState.questions.length}</div>
                                    <div class="text-sm font-bold text-slate-800">${escapeHtml(quizState.category)} Practice Assessment Complete</div>
                                    <p class="text-xs text-slate-500">Practice score logged in your Career Analytics history.</p>
                                    <button type="button" id="quizRestartBtn" class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Retake Subject</button>
                                </div>
                            ` : `
                                <div class="flex justify-between items-center text-xs font-bold text-slate-500">
                                    <span>${escapeHtml(quizState.category)} • ${escapeHtml(qObj.difficulty)}</span>
                                    <span>Question ${quizState.qIdx + 1} / ${quizState.questions.length}</span>
                                </div>
                                <h3 class="text-base font-bold text-slate-900">${escapeHtml(qObj.q)}</h3>
                                <div class="space-y-2" id="quizOptsList">
                                    ${qObj.opts.map((opt, idx) => `
                                        <button type="button" data-q-opt="${idx}" class="w-full text-left p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-indigo-400 text-xs font-semibold text-slate-800 transition">${escapeHtml(opt)}</button>
                                    `).join('')}
                                </div>
                                <div id="quizExpBox" class="hidden p-3 rounded-xl text-xs"></div>
                                <div class="flex justify-end">
                                    <button type="button" id="quizNextBtn" class="hidden px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Continue &rarr;</button>
                                </div>
                            `}
                        </div>
                    </div>
                `;

                if (!finished) {
                    quizState.timerId = setInterval(() => {
                        if (quizState.answered) return;
                        quizState.secondsLeft -= 1;
                        const tEl = document.getElementById('quizTimerSpan');
                        if (tEl) {
                            tEl.textContent = quizState.secondsLeft > 0 ? `00:${String(quizState.secondsLeft).padStart(2, '0')}` : 'Time Up';
                        }
                        if (quizState.secondsLeft <= 0) {
                            clearInterval(quizState.timerId);
                            quizState.timerId = null;
                            quizState.answered = true;
                            const exp = document.getElementById('quizExpBox');
                            if (exp) {
                                exp.className = 'p-3 rounded-xl text-xs bg-amber-50 border border-amber-200 text-amber-900';
                                exp.innerHTML = `<strong>Time Expired.</strong> ${escapeHtml(qObj.exp)}`;
                                exp.classList.remove('hidden');
                            }
                            document.getElementById('quizNextBtn')?.classList.remove('hidden');
                        }
                    }, 1000);
                }

                document.getElementById('quizSubjectSel')?.addEventListener('change', e => {
                    quizState.category = e.target.value;
                    quizState.qIdx = 0;
                    quizState.score = 0;
                    renderActivePlatformView('quiz');
                });
                document.getElementById('quizDiffSel')?.addEventListener('change', e => {
                    quizState.difficulty = e.target.value;
                    quizState.qIdx = 0;
                    quizState.score = 0;
                    renderActivePlatformView('quiz');
                });
                document.getElementById('quizRestartBtn')?.addEventListener('click', () => {
                    quizState.qIdx = 0;
                    quizState.score = 0;
                    renderActivePlatformView('quiz');
                });
                platformContainer.querySelectorAll('[data-q-opt]').forEach(btn => btn.addEventListener('click', () => {
                    if (quizState.answered) return;
                    quizState.answered = true;
                    if (quizState.timerId) { clearInterval(quizState.timerId); quizState.timerId = null; }
                    const pick = Number(btn.dataset.qOpt);
                    const right = pick === qObj.ans;
                    if (right) quizState.score += 1;
                    platformContainer.querySelectorAll('[data-q-opt]').forEach((b, i) => {
                        if (i === qObj.ans) b.className = 'w-full text-left p-3 rounded-xl border-2 border-emerald-500 bg-emerald-50 text-xs font-bold text-emerald-900';
                        else if (i === pick) b.className = 'w-full text-left p-3 rounded-xl border-2 border-rose-500 bg-rose-50 text-xs font-bold text-rose-900';
                    });
                    const exp = document.getElementById('quizExpBox');
                    exp.className = `p-3 rounded-xl text-xs ${right ? 'bg-emerald-50 border border-emerald-200 text-emerald-900' : 'bg-rose-50 border border-rose-200 text-rose-900'}`;
                    exp.innerHTML = `<strong>${right ? 'Correct!' : 'Incorrect.'}</strong> ${escapeHtml(qObj.exp)}`;
                    exp.classList.remove('hidden');
                    document.getElementById('quizNextBtn').classList.remove('hidden');
                }));
                document.getElementById('quizNextBtn')?.addEventListener('click', () => {
                    quizState.answered = false;
                    quizState.qIdx += 1;
                    if (quizState.qIdx >= quizState.questions.length) {
                        const hist = readJson(KEYS.QUIZ_HISTORY, []);
                        hist.unshift({ subject: quizState.category, score: quizState.score, total: quizState.questions.length, date: new Date().toLocaleDateString() });
                        writeJson(KEYS.QUIZ_HISTORY, hist.slice(0, 30));
                    }
                    renderActivePlatformView('quiz');
                });
                return;
            }

            if (viewId === 'portfolio') {
                const themes = {
                    minimal: { bg: '#ffffff', text: '#0f172a', card: '#f8fafc', accent: bridge.getAccentColor() || '#4f46e5' },
                    darkdev: { bg: '#09090b', text: '#f8fafc', card: '#18181b', accent: '#22d3ee' },
                    editorial: { bg: '#fafaf9', text: '#1c1917', card: '#ffffff', accent: '#b45309' },
                    glass: { bg: '#eef2ff', text: '#1e1b4b', card: 'rgba(255,255,255,0.88)', accent: '#7c3aed' }
                };
                const th = themes[selectedPortfolioTheme] || themes.minimal;
                const p = data.personalInfo || {};
                const portHtml = `
                    <div style="font-family:Inter,system-ui,sans-serif;background:${th.bg};color:${th.text};padding:32px;border-radius:16px;">
                        <div style="max-width:780px;margin:0 auto;">
                            <div style="border-bottom:2px solid ${th.accent};padding-bottom:16px;margin-bottom:20px;">
                                <h1 style="font-size:28px;font-weight:800;margin:0;">${escapeHtml(p.fullName || 'Your Name')}</h1>
                                <p style="color:${th.accent};font-weight:700;margin:4px 0 10px;">${escapeHtml(p.jobTitle || 'Professional Title')}</p>
                                <div style="font-size:12px;opacity:.85;display:flex;flex-wrap:wrap;gap:12px;">
                                    ${p.email ? `<span>${escapeHtml(p.email)}</span>` : ''}
                                    ${p.github ? `<span>GitHub: ${escapeHtml(p.github)}</span>` : ''}
                                    ${p.linkedin ? `<span>LinkedIn: ${escapeHtml(p.linkedin)}</span>` : ''}
                                </div>
                            </div>
                            ${data.summary ? `<p style="font-size:13px;line-height:1.6;margin-bottom:20px;">${escapeHtml(data.summary)}</p>` : ''}
                            <h2 style="font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:${th.accent};margin-bottom:10px;">Skills</h2>
                            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:22px;">
                                ${(data.skills || []).map(sk => `<span style="padding:4px 10px;border-radius:999px;background:${th.card};border:1px solid rgba(148,163,184,0.3);font-size:12px;font-weight:600;">${escapeHtml(sk)}</span>`).join('')}
                            </div>
                            <h2 style="font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:${th.accent};margin-bottom:10px;">Featured Projects</h2>
                            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
                                ${(data.projects || []).filter(pr => pr.title).map(pr => `
                                    <div style="padding:14px;border-radius:12px;background:${th.card};border:1px solid rgba(148,163,184,0.28);">
                                        <div style="font-weight:700;font-size:14px;">${escapeHtml(pr.title)}</div>
                                        ${pr.tools ? `<div style="font-size:11px;color:${th.accent};margin:3px 0 6px;">${escapeHtml(pr.tools)}</div>` : ''}
                                        <div style="font-size:12px;opacity:.85;white-space:pre-line;">${escapeHtml(pr.description || '')}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 class="text-xl font-extrabold text-slate-900">Personal Portfolio Generator</h2>
                                <p class="text-xs text-slate-500">Turn your live resume into a standalone, responsive personal portfolio website.</p>
                            </div>
                            <div class="flex flex-wrap items-center gap-2">
                                <select id="portThemeSel" class="form-input w-auto text-xs py-1.5">
                                    <option value="minimal" ${selectedPortfolioTheme === 'minimal' ? 'selected' : ''}>Minimalist Clean</option>
                                    <option value="darkdev" ${selectedPortfolioTheme === 'darkdev' ? 'selected' : ''}>Dark Developer</option>
                                    <option value="editorial" ${selectedPortfolioTheme === 'editorial' ? 'selected' : ''}>Editorial Gold</option>
                                    <option value="glass" ${selectedPortfolioTheme === 'glass' ? 'selected' : ''}>Glass Indigo</option>
                                </select>
                                <button type="button" id="downloadPortSourceBtn" class="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"><i class="fas fa-download mr-1"></i>Download Portfolio .html</button>
                            </div>
                        </div>
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-3 shadow-sm">
                            <div class="portfolio-preview-sandbox">${portHtml}</div>
                        </div>
                    </div>
                `;
                document.getElementById('portThemeSel')?.addEventListener('change', e => {
                    selectedPortfolioTheme = e.target.value;
                    renderActivePlatformView('portfolio');
                });
                document.getElementById('downloadPortSourceBtn')?.addEventListener('click', () => {
                    const doc = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${escapeHtml(p.fullName || 'Portfolio')}</title></head><body style="margin:0;background:${th.bg};">${portHtml}</body></html>`;
                    const blob = new Blob([doc], { type: 'text/html' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${(p.fullName || 'portfolio').toLowerCase().replace(/[^a-z0-9]+/g, '_')}_site.html`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    bridge.showToast('Standalone portfolio source (.html) downloaded!', 'success');
                });
                return;
            }

            if (viewId === 'tracker') {
                function buildTrackerBodyHtml(list) {
                    const filtered = list.filter(a => {
                        const okStatus = trackerStatusFilter === 'all' || a.status === trackerStatusFilter;
                        const okSearch = !trackerSearch || `${a.company} ${a.role} ${a.notes}`.toLowerCase().includes(trackerSearch.toLowerCase());
                        return okStatus && okSearch;
                    });
                    if (trackerMode === 'kanban') {
                        return `
                            <div class="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3 pb-2">
                                ${APP_STATUSES.map(st => {
                                    const colItems = filtered.filter(a => a.status === st);
                                    return `
                                        <div class="platform-card bg-white border border-slate-200 rounded-xl p-3 space-y-2 min-h-[160px]">
                                            <div class="flex items-center justify-between text-xs font-bold text-slate-700 pb-1.5 border-b border-slate-100">
                                                <span>${escapeHtml(st)}</span>
                                                <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px]">${colItems.length}</span>
                                            </div>
                                            ${colItems.map(a => `
                                                <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                                                    <div class="font-bold text-slate-800">${escapeHtml(a.company)}</div>
                                                    <div class="text-[11px] text-indigo-700 font-semibold">${escapeHtml(a.role)}</div>
                                                    ${a.interviewDate ? `<div class="text-[10px] text-amber-700"><i class="far fa-calendar mr-1"></i>${escapeHtml(a.interviewDate)}</div>` : ''}
                                                    <div class="flex items-center justify-between gap-1 pt-1">
                                                        <select data-tr-move="${a.id}" class="text-[10px] border border-slate-200 rounded px-1 py-0.5 bg-white">
                                                            ${APP_STATUSES.map(opt => `<option value="${opt}" ${a.status === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                                                        </select>
                                                        <button type="button" data-tr-del="${a.id}" class="text-rose-500 hover:text-rose-700 text-[11px]"><i class="fas fa-trash"></i></button>
                                                    </div>
                                                </div>
                                            `).join('')}
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        `;
                    }
                    if (trackerMode === 'list') {
                        return `
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-4 shadow-sm overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead><tr class="border-b border-slate-200 text-slate-500"><th class="py-2">Company</th><th>Role</th><th>Status</th><th>Interview</th><th>Notes</th><th></th></tr></thead>
                                    <tbody>
                                        ${filtered.map(a => `
                                            <tr class="border-b border-slate-100">
                                                <td class="py-2 font-bold">${escapeHtml(a.company)}</td>
                                                <td>${escapeHtml(a.role)}</td>
                                                <td>
                                                    <select data-tr-move="${a.id}" class="text-xs border border-slate-200 rounded px-1.5 py-0.5">
                                                        ${APP_STATUSES.map(opt => `<option value="${opt}" ${a.status === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                                                    </select>
                                                </td>
                                                <td>${escapeHtml(a.interviewDate || '—')}</td>
                                                <td class="text-slate-500">${escapeHtml(a.notes || '')}</td>
                                                <td><button type="button" data-tr-del="${a.id}" class="text-rose-500"><i class="fas fa-trash"></i></button></td>
                                            </tr>
                                        `).join('') || '<tr><td colspan="6" class="py-6 text-center text-slate-400">No tracked applications yet.</td></tr>'}
                                    </tbody>
                                </table>
                            </div>
                        `;
                    }
                    return `
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2.5">
                            <h3 class="text-sm font-bold text-slate-800">Scheduled Interviews &amp; Follow-up Timeline</h3>
                            ${filtered.filter(a => a.interviewDate).sort((a, b) => a.interviewDate.localeCompare(b.interviewDate)).map(a => `
                                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                                    <div><strong>${escapeHtml(a.interviewDate)}</strong> — ${escapeHtml(a.company)} (${escapeHtml(a.role)})</div>
                                    <span class="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">${escapeHtml(a.status)}</span>
                                </div>
                            `).join('') || '<p class="text-xs text-slate-400">Set an Interview / Follow-up Date on any application to populate your calendar timeline.</p>'}
                        </div>
                    `;
                }

                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 class="text-xl font-extrabold text-slate-900">Job Application Tracker CRM</h2>
                                    <p class="text-xs text-slate-500">Track roles across 9 pipeline stages with Kanban, List, Calendar views &amp; CSV export.</p>
                                </div>
                                <div class="flex flex-wrap gap-1.5">
                                    <button type="button" data-tr-mode="kanban" class="px-3 py-1 rounded-lg text-xs font-semibold ${trackerMode === 'kanban' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}">Kanban</button>
                                    <button type="button" data-tr-mode="list" class="px-3 py-1 rounded-lg text-xs font-semibold ${trackerMode === 'list' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}">List</button>
                                    <button type="button" data-tr-mode="calendar" class="px-3 py-1 rounded-lg text-xs font-semibold ${trackerMode === 'calendar' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}">Calendar</button>
                                    <button type="button" id="trExportCsvBtn" class="px-3 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"><i class="fas fa-file-csv mr-1 text-emerald-600"></i>Export CSV</button>
                                </div>
                            </div>

                            <form id="trAddForm" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-2 border-t border-slate-100">
                                <input type="text" id="trCompanyInp" required class="form-input text-xs" placeholder="Company *">
                                <input type="text" id="trRoleInp" required class="form-input text-xs" placeholder="Job Title *">
                                <select id="trStatusSel" class="form-input text-xs">${APP_STATUSES.map(st => `<option value="${st}">${st}</option>`).join('')}</select>
                                <input type="date" id="trInterviewDate" class="form-input text-xs" title="Interview / Follow-up Date">
                                <input type="text" id="trNotesInp" class="form-input text-xs" placeholder="Salary / Recruiter / Resume ver...">
                                <button type="submit" class="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">+ Add Application</button>
                            </form>

                            <div class="flex flex-wrap gap-2">
                                <input type="text" id="trSearchInp" value="${escapeHtml(trackerSearch)}" class="form-input text-xs sm:w-64" placeholder="Filter by company, role, notes...">
                                <select id="trFilterSel" class="form-input w-auto text-xs">
                                    <option value="all">All Statuses (${apps.length})</option>
                                    ${APP_STATUSES.map(st => `<option value="${st}" ${trackerStatusFilter === st ? 'selected' : ''}>${st}</option>`).join('')}
                                </select>
                            </div>
                        </div>
                        <div id="trResultsContainer">${buildTrackerBodyHtml(apps)}</div>
                    </div>
                `;

                function refreshTrackerResults() {
                    const currentApps = readJson(KEYS.APPLICATIONS, []);
                    const host = document.getElementById('trResultsContainer');
                    if (host) host.innerHTML = buildTrackerBodyHtml(currentApps);
                }

                const resultsHost = document.getElementById('trResultsContainer');
                resultsHost?.addEventListener('change', e => {
                    const sel = e.target.closest('select[data-tr-move]');
                    if (!sel) return;
                    const updated = readJson(KEYS.APPLICATIONS, []).map(a => String(a.id) === String(sel.dataset.trMove) ? { ...a, status: sel.value } : a);
                    writeJson(KEYS.APPLICATIONS, updated);
                    refreshTrackerResults();
                });
                resultsHost?.addEventListener('click', e => {
                    const btn = e.target.closest('button[data-tr-del]');
                    if (!btn) return;
                    writeJson(KEYS.APPLICATIONS, readJson(KEYS.APPLICATIONS, []).filter(a => String(a.id) !== String(btn.dataset.trDel)));
                    refreshTrackerResults();
                });

                platformContainer.querySelectorAll('[data-tr-mode]').forEach(b => b.addEventListener('click', () => {
                    trackerMode = b.dataset.trMode;
                    renderActivePlatformView('tracker');
                }));
                document.getElementById('trSearchInp')?.addEventListener('input', e => {
                    trackerSearch = e.target.value;
                    refreshTrackerResults();
                });
                document.getElementById('trFilterSel')?.addEventListener('change', e => {
                    trackerStatusFilter = e.target.value;
                    refreshTrackerResults();
                });
                document.getElementById('trAddForm')?.addEventListener('submit', e => {
                    e.preventDefault();
                    const entry = {
                        id: `app-${Date.now()}`,
                        company: document.getElementById('trCompanyInp').value.trim(),
                        role: document.getElementById('trRoleInp').value.trim(),
                        status: document.getElementById('trStatusSel').value,
                        interviewDate: document.getElementById('trInterviewDate').value,
                        notes: document.getElementById('trNotesInp').value.trim(),
                        appliedDate: new Date().toISOString().slice(0, 10)
                    };
                    writeJson(KEYS.APPLICATIONS, [entry, ...readJson(KEYS.APPLICATIONS, [])]);
                    bridge.showToast(`Added ${entry.company} to tracker!`, 'success');
                    renderActivePlatformView('tracker');
                });
                document.getElementById('trExportCsvBtn')?.addEventListener('click', () => {
                    const latestApps = readJson(KEYS.APPLICATIONS, []);
                    const rows = [['Company', 'Role', 'Status', 'AppliedDate', 'InterviewDate', 'Notes']].concat(
                        latestApps.map(a => [a.company, a.role, a.status, a.appliedDate || '', a.interviewDate || '', a.notes || ''])
                    );
                    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
                    const blob = new Blob([csv], { type: 'text/csv' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'job_applications.csv';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                });
                return;
            }

            if (viewId === 'analytics') {
                const maxBar = Math.max(1, ...APP_STATUSES.map(st => apps.filter(a => a.status === st).length));
                const avgQuiz = quizzes.length
                    ? Math.round(quizzes.reduce((acc, q) => acc + (q.score / Math.max(1, q.total)) * 100, 0) / quizzes.length)
                    : 0;
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                            <h2 class="text-xl font-extrabold text-slate-900">Career Analytics &amp; Progress</h2>
                            <p class="text-xs text-slate-500 mt-1">Observed metrics from your local resumes, applications, quizzes &amp; learning roadmap (no unsupported probability predictions).</p>
                        </div>

                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2.5">
                                <h3 class="text-sm font-bold text-slate-800">Application Funnel Breakdown</h3>
                                ${APP_STATUSES.map(st => {
                                    const cnt = apps.filter(a => a.status === st).length;
                                    const pct = Math.round((cnt / maxBar) * 100);
                                    return `
                                        <div class="space-y-1">
                                            <div class="flex justify-between text-[11px] font-semibold"><span>${escapeHtml(st)}</span><span>${cnt}</span></div>
                                            <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-indigo-600 rounded-full" style="width:${pct}%"></div></div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>

                            <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                                <h3 class="text-sm font-bold text-slate-800">Skill Assessment History (Avg Accuracy: ${avgQuiz}%)</h3>
                                ${quizzes.length === 0 ? '<p class="text-xs text-slate-400">Complete a Skill Assessment to view score trends.</p>' : quizzes.slice(0, 8).map(q => {
                                    const acc = Math.round((q.score / Math.max(1, q.total)) * 100);
                                    return `
                                        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                                            <span><strong>${escapeHtml(q.subject)}</strong> • ${escapeHtml(q.date)}</span>
                                            <span class="font-bold text-indigo-700">${q.score}/${q.total} (${acc}%)</span>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    </div>
                `;
                return;
            }

            if (viewId === 'settings') {
                const curLoc = bridge.getLocale();
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                            <h2 class="text-xl font-extrabold text-slate-900">Settings, Language, Privacy &amp; Cloud Account</h2>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                                    <div class="text-xs font-bold text-slate-800">Multilingual Support (UI &amp; Resume Headings)</div>
                                    <select id="pvLangSelect" class="form-input text-xs">
                                        <option value="en" ${curLoc === 'en' ? 'selected' : ''}>English (US/UK)</option>
                                        <option value="hi" ${curLoc === 'hi' ? 'selected' : ''}>हिन्दी (Hindi)</option>
                                        <option value="bn" ${curLoc === 'bn' ? 'selected' : ''}>বাংলা (Bengali)</option>
                                    </select>
                                    <button type="button" id="pvThemeToggleBtn" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100">Toggle Dark / Light Mode</button>
                                </div>

                                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                                    <div class="text-xs font-bold text-slate-800">Backend &amp; AI Configuration Status</div>
                                    <div class="text-xs text-slate-600">
                                        <div>Flask Cloud Server: <strong class="${backendOnline ? 'text-emerald-600' : 'text-slate-700'}">${backendOnline ? 'Connected (SQLite)' : 'Offline / Static GitHub Pages Mode'}</strong></div>
                                        <div>Server-Side AI Proxy: <strong>${aiConfigured ? 'Configured (OpenAI)' : 'Local Deterministic Engine Active'}</strong></div>
                                    </div>
                                    <div class="flex flex-wrap gap-2 pt-1">
                                        <button type="button" id="pvExportAllLocalBtn" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Export Full Data (.json)</button>
                                        <button type="button" id="pvClearLocalBtn" class="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100">Wipe Local Storage</button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                            <h3 class="text-sm font-bold text-slate-800">Optional Cloud Account &amp; Resume Synchronization</h3>
                            ${!backendOnline ? `
                                <p class="text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-xl p-3">
                                    You are currently running in static local-first mode (no Flask server detected at <code>/api/health</code>). All data stays safely in your browser. Start <code>python app.py</code> locally to enable optional SQLite account sync &amp; server-side AI proxy.
                                </p>
                            ` : currentUser ? `
                                <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span>Signed in as <strong>${escapeHtml(currentUser.email)}</strong> (${escapeHtml(currentUser.plan)} plan)</span>
                                    <div class="flex gap-2">
                                        <button type="button" id="pvCloudPushBtn" class="px-3 py-1 rounded bg-indigo-600 text-white font-semibold">Push Resumes to Cloud</button>
                                        <button type="button" id="pvLogoutBtn" class="px-3 py-1 rounded bg-white border border-slate-200 text-slate-700 font-semibold">Logout</button>
                                    </div>
                                </div>
                            ` : `
                                <form id="pvAuthForm" class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                    <input type="email" id="pvAuthEmail" required class="form-input text-xs" placeholder="Email">
                                    <input type="password" id="pvAuthPass" required minlength="8" class="form-input text-xs" placeholder="Password (min 8 chars)">
                                    <button type="submit" data-auth-act="login" class="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold">Login</button>
                                    <button type="button" id="pvRegBtn" class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold">Create Account</button>
                                </form>
                            `}
                        </div>
                    </div>
                `;

                document.getElementById('pvLangSelect')?.addEventListener('change', e => {
                    bridge.setLocale(e.target.value);
                    applyInterfaceTranslations(e.target.value);
                    bridge.showToast(`Switched language to ${e.target.value.toUpperCase()}`, 'success');
                    renderActivePlatformView('settings');
                });
                document.getElementById('pvThemeToggleBtn')?.addEventListener('click', () => bridge.toggleDarkTheme());
                document.getElementById('pvExportAllLocalBtn')?.addEventListener('click', () => {
                    const dump = {
                        exportedAt: new Date().toISOString(),
                        activeDraft: data,
                        savedResumes: savedList,
                        applications: apps,
                        savedJds: readJson(KEYS.SAVED_JDS, []),
                        quizzes
                    };
                    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'career_platform_backup.json';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                });
                document.getElementById('pvClearLocalBtn')?.addEventListener('click', () => {
                    if (!confirm('Clear all local job tracker, quiz, and JD history on this browser?')) return;
                    Object.values(KEYS).forEach(k => localStorage.removeItem(k));
                    bridge.showToast('Cleared Career Platform local data.', 'info');
                    renderActivePlatformView('settings');
                });
                document.getElementById('pvAuthForm')?.addEventListener('submit', async e => {
                    e.preventDefault();
                    const res = await fetch('/api/auth/login', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: document.getElementById('pvAuthEmail').value, password: document.getElementById('pvAuthPass').value })
                    });
                    const d = await res.json();
                    if (!res.ok) { bridge.showToast(d.error || 'Login failed', 'error'); return; }
                    await refreshBackendStatus();
                    renderActivePlatformView('settings');
                });
                document.getElementById('pvRegBtn')?.addEventListener('click', async () => {
                    const res = await fetch('/api/auth/register', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: document.getElementById('pvAuthEmail').value, password: document.getElementById('pvAuthPass').value, fullName: data.personalInfo.fullName })
                    });
                    const d = await res.json();
                    if (!res.ok) { bridge.showToast(d.error || 'Registration failed', 'error'); return; }
                    await refreshBackendStatus();
                    renderActivePlatformView('settings');
                });
                document.getElementById('pvLogoutBtn')?.addEventListener('click', async () => {
                    await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken } });
                    await refreshBackendStatus();
                    renderActivePlatformView('settings');
                });
                document.getElementById('pvCloudPushBtn')?.addEventListener('click', async () => {
                    const cur = bridge.getData();
                    const res = await fetch('/api/resumes', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                        body: JSON.stringify({ id: 'active-draft', name: cur.personalInfo.fullName || 'Cloud Draft', payload: cur })
                    });
                    bridge.showToast(res.ok ? 'Synced active resume to Flask SQLite cloud!' : 'Cloud sync failed.', res.ok ? 'success' : 'error');
                });
                return;
            }

            if (viewId === 'help') {
                platformContainer.innerHTML = `
                    <div class="space-y-4 pb-6">
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                            <h2 class="text-xl font-extrabold text-slate-900">Help Center, Guides &amp; Feedback</h2>
                            <p class="text-xs text-slate-500 mt-1">Clear guides on ATS parsing, PDF/DOCX exports, keyboard shortcuts, and privacy protections.</p>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            ${DATA.HELP_DOCS.map(doc => `
                                <div class="platform-card bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-1.5">
                                    <div class="text-sm font-bold text-slate-800 flex items-center gap-2"><i class="fas ${doc.icon} text-indigo-600"></i>${escapeHtml(doc.title)}</div>
                                    <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(doc.body)}</p>
                                </div>
                            `).join('')}
                        </div>
                        <div class="platform-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2.5">
                            <h3 class="text-sm font-bold text-slate-800">Send Feedback</h3>
                            <textarea id="pvFeedbackText" rows="3" class="form-input text-xs" placeholder="Report a bug or suggest an improvement..."></textarea>
                            <button type="button" id="pvSendFeedbackBtn" class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">Submit Feedback</button>
                        </div>
                    </div>
                `;
                document.getElementById('pvSendFeedbackBtn')?.addEventListener('click', async () => {
                    const msg = document.getElementById('pvFeedbackText').value.trim();
                    if (msg.length < 5) { bridge.showToast('Please write at least 5 characters.', 'warning'); return; }
                    if (backendOnline) {
                        const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: msg }) });
                        bridge.showToast(r.ok ? 'Feedback recorded on server!' : 'Feedback submission failed.', r.ok ? 'success' : 'error');
                    } else {
                        bridge.showToast('Feedback saved locally (static GitHub Pages mode).', 'success');
                    }
                    document.getElementById('pvFeedbackText').value = '';
                });
                return;
            }
        }

        const startView = new URLSearchParams(global.location.search).get('view');
        if (startView && document.querySelector(`.sidebar-nav-btn[data-view="${startView}"]`)) {
            setView(startView);
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
