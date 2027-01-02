// ==========================================
// TRACKER DE DESEMPENHO E MÉTRICAS DO ALUNO
// Arquitetura Cloud-First (Supabase como fonte de verdade)
// ==========================================

const Tracker = (function() {
    const STORAGE_KEY_STATS = 'jamiranatomy_user_stats_v1';
    const RETENTION_PERIOD_MS = 90 * 24 * 60 * 60 * 1000; // 90 dias de retenção para histórico detalhado
    let studyTimer = null;
    let localSecondsCounter = 0;

    // Controle de sincronização cloud-first (impede sobrescrever a nuvem com dados locais zerados)
    let cloudHydratedUserId = null;
    let pendingLoadPromise = null;
    let cloudOpQueue = Promise.resolve();
    const noteSaveTimers = {};

    // Obter identificador da semana atual (ex: 2026-W33) para zerar semanalmente o ranking
    function getWeekId(d = new Date()) {
        const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const dayNum = date.getUTCDay() || 7;
        date.setUTCDate(date.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
        return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
    }

    function getDefaultWeekly(weekId = getWeekId()) {
        return {
            weekId: weekId,
            simuladosTotalDone: 0,
            simuladosCorrect: 0,
            simuladosWrong: 0,
            simuladosTotalTimeSeconds: 0,
            flashcardsCorrect: 0,
            flashcardsWrong: 0
        };
    }

    function getDefaultModule(moduleKey = 'sist_cardiovascular/face-diafragmatica', moduleTitle = 'Face Diafragmática (Cardiovascular)') {
        return {
            title: moduleTitle,
            system: 'Cardiovascular',
            completed: false,
            flashcardsUsed: 0,
            bestFlashcardPct: 0,
            simuladosDone: 0,
            bestSimuladoPct: 0,
            lastSimuladoDate: null,
            lastSimulado: null,
            simuladoHistory: [],
            structureStats: {},
            notes: {}
        };
    }

    // Estrutura padrão de estatísticas
    function getDefaultStats() {
        return {
            studyTimeSeconds: 0,
            flashcards: {
                totalUsed: 0,
                totalCorrect: 0,
                totalWrong: 0
            },
            simulados: {
                totalDone: 0,
                totalCorrect: 0,
                totalWrong: 0,
                totalTimeSeconds: 0
            },
            weekly: getDefaultWeekly(),
            last_activity_timestamp: Date.now(),
            modules: {
                'sist_cardiovascular/face-diafragmatica': getDefaultModule()
            }
        };
    }

    function getLoggedUser() {
        if (typeof Auth !== 'undefined' && Auth.isLoggedIn()) {
            return Auth.getCurrentUser();
        }
        return null;
    }

    function canUseSupabase(user) {
        return Boolean(
            user &&
            user.id &&
            !String(user.id).startsWith('local_') &&
            typeof supabaseClient !== 'undefined' &&
            supabaseClient
        );
    }

    // Normaliza módulos garantindo campos opcionais sem apagar histórico ou anotações
    function normalizeModules(rawModules) {
        const defaults = getDefaultStats().modules;
        const result = {};
        const keys = new Set([...Object.keys(defaults), ...Object.keys(rawModules || {})]);

        keys.forEach((modKey) => {
            const base = defaults[modKey] || getDefaultModule(modKey, modKey);
            const incoming = (rawModules && rawModules[modKey] && typeof rawModules[modKey] === 'object')
                ? rawModules[modKey]
                : {};
            result[modKey] = {
                ...base,
                ...incoming,
                simuladoHistory: Array.isArray(incoming.simuladoHistory) ? [...incoming.simuladoHistory] : [],
                structureStats: (incoming.structureStats && typeof incoming.structureStats === 'object')
                    ? JSON.parse(JSON.stringify(incoming.structureStats))
                    : {},
                notes: (incoming.notes && typeof incoming.notes === 'object')
                    ? { ...incoming.notes }
                    : {}
            };
        });
        return result;
    }

    // Limpeza de histórico cronológico com mais de 90 dias (preservando totais acumulados)
    function cleanExpiredStats(stats) {
        if (!stats) return stats;
        const now = Date.now();

        if (!stats.last_activity_timestamp || stats.last_activity_timestamp < 1000000000000) {
            stats.last_activity_timestamp = now;
        }

        if (stats.modules) {
            Object.keys(stats.modules).forEach(modKey => {
                const mod = stats.modules[modKey];
                if (mod && Array.isArray(mod.simuladoHistory)) {
                    mod.simuladoHistory = mod.simuladoHistory.filter(item => {
                        if (!item) return false;
                        if (!item.timestamp) item.timestamp = now;
                        return (now - item.timestamp) <= RETENTION_PERIOD_MS;
                    });
                }
            });
        }

        stats.last_activity_timestamp = now;
        return stats;
    }

    function normalizeStats(data) {
        const defaults = getDefaultStats();
        const currentWeek = getWeekId();
        let merged = {
            ...defaults,
            ...(data || {}),
            flashcards: { ...defaults.flashcards, ...((data && data.flashcards) || {}) },
            simulados: { ...defaults.simulados, ...((data && data.simulados) || {}) },
            modules: normalizeModules(data && data.modules)
        };

        if (!merged.weekly || merged.weekly.weekId !== currentWeek) {
            merged.weekly = getDefaultWeekly(currentWeek);
        } else {
            merged.weekly = { ...getDefaultWeekly(currentWeek), ...merged.weekly };
        }

        return cleanExpiredStats(merged);
    }

    // Converte uma linha da tabela user_stats (Supabase) no objeto de estatísticas padronizado
    function rowToStats(row) {
        const currentWeek = getWeekId();
        const isCurrentWeek = row.weekly_week_id === currentWeek;
        const stats = {
            studyTimeSeconds: Number(row.study_time_seconds) || 0,
            flashcards: {
                totalUsed: Number(row.flashcards_total_used) || 0,
                totalCorrect: Number(row.flashcards_correct) || 0,
                totalWrong: Number(row.flashcards_wrong) || 0
            },
            simulados: {
                totalDone: Number(row.simulados_total_done) || 0,
                totalCorrect: Number(row.simulados_correct) || 0,
                totalWrong: Number(row.simulados_wrong) || 0,
                totalTimeSeconds: Number(row.simulados_total_time_seconds) || 0
            },
            weekly: isCurrentWeek ? {
                weekId: currentWeek,
                simuladosTotalDone: Number(row.weekly_simulados_total_done) || 0,
                simuladosCorrect: Number(row.weekly_simulados_correct) || 0,
                simuladosWrong: Number(row.weekly_simulados_wrong) || 0,
                simuladosTotalTimeSeconds: Number(row.weekly_simulados_total_time_seconds) || 0,
                flashcardsCorrect: Number(row.weekly_flashcards_correct) || 0,
                flashcardsWrong: Number(row.weekly_flashcards_wrong) || 0
            } : getDefaultWeekly(currentWeek),
            last_activity_timestamp: row.updated_at ? (Date.parse(row.updated_at) || Date.now()) : Date.now(),
            modules: normalizeModules(row.modules_progress)
        };
        return cleanExpiredStats(stats);
    }

    function getStorageKey(user = null) {
        const u = user || getLoggedUser();
        if (u && u.id) {
            return STORAGE_KEY_STATS + '_' + u.id;
        }
        return STORAGE_KEY_STATS;
    }

    function emitStatsUpdated(stats) {
        try {
            window.dispatchEvent(new CustomEvent('janatomy:stats-updated', { detail: stats }));
        } catch (e) {}
    }

    function saveStatsLocally(stats, user = null) {
        if (!stats) return;
        stats.last_activity_timestamp = Date.now();
        const key = getStorageKey(user);
        try {
            localStorage.setItem(key, JSON.stringify(stats));
        } catch (e) {
            console.warn("Aviso ao gravar cache local:", e);
        }
    }

    // Ler estatísticas em cache local (para renderização instantânea; sincronizadas pela nuvem)
    function getStats() {
        const key = getStorageKey();
        const raw = localStorage.getItem(key);

        if (!raw) {
            return getDefaultStats();
        }
        try {
            return normalizeStats(JSON.parse(raw));
        } catch (e) {
            console.error("Erro ao ler estatísticas locais:", e);
            return getDefaultStats();
        }
    }

    // Buscar linha atual do usuário no Supabase
    async function fetchCloudRow(userId) {
        const { data, error } = await supabaseClient
            .from('user_stats')
            .select('*')
            .eq('user_id', userId)
            .maybeSingle();
        return { row: data || null, error: error || null };
    }

    // Gravar estado consolidado no Supabase
    async function upsertCloudStats(user, stats) {
        const userMatricula = user.user_metadata?.matricula || user.matricula || '';
        const rawName = user.user_metadata?.full_name || user.name || (user.email ? user.email.split('@')[0] : 'Aluno');
        const currentWeek = getWeekId();
        const weeklyData = (stats.weekly && stats.weekly.weekId === currentWeek)
            ? stats.weekly
            : getDefaultWeekly(currentWeek);

        const payload = {
            user_id: user.id,
            email: user.email,
            name: rawName,
            matricula: userMatricula,
            study_time_seconds: stats.studyTimeSeconds || 0,
            flashcards_total_used: stats.flashcards?.totalUsed || 0,
            flashcards_correct: stats.flashcards?.totalCorrect || 0,
            flashcards_wrong: stats.flashcards?.totalWrong || 0,
            simulados_total_done: stats.simulados?.totalDone || 0,
            simulados_correct: stats.simulados?.totalCorrect || 0,
            simulados_wrong: stats.simulados?.totalWrong || 0,
            simulados_total_time_seconds: stats.simulados?.totalTimeSeconds || 0,
            weekly_week_id: weeklyData.weekId,
            weekly_simulados_correct: weeklyData.simuladosCorrect || 0,
            weekly_simulados_wrong: weeklyData.simuladosWrong || 0,
            weekly_simulados_total_done: weeklyData.simuladosTotalDone || 0,
            weekly_simulados_total_time_seconds: weeklyData.simuladosTotalTimeSeconds || 0,
            weekly_flashcards_correct: weeklyData.flashcardsCorrect || 0,
            weekly_flashcards_wrong: weeklyData.flashcardsWrong || 0,
            modules_progress: stats.modules,
            updated_at: new Date().toISOString()
        };

        const { error } = await supabaseClient
            .from('user_stats')
            .upsert(payload, { onConflict: 'user_id' });

        if (error) {
            console.warn("Aviso no upsert completo do Supabase (tentando fallback):", error.message);
            const safePayload = {
                user_id: user.id,
                email: user.email,
                name: rawName + (userMatricula ? ' (' + userMatricula + ')' : ''),
                study_time_seconds: stats.studyTimeSeconds || 0,
                flashcards_total_used: stats.flashcards?.totalUsed || 0,
                flashcards_correct: stats.flashcards?.totalCorrect || 0,
                flashcards_wrong: stats.flashcards?.totalWrong || 0,
                simulados_total_done: stats.simulados?.totalDone || 0,
                simulados_correct: stats.simulados?.totalCorrect || 0,
                simulados_wrong: stats.simulados?.totalWrong || 0,
                modules_progress: stats.modules,
                updated_at: new Date().toISOString()
            };
            const fallbackRes = await supabaseClient
                .from('user_stats')
                .upsert(safePayload, { onConflict: 'user_id' });
            return { error: fallbackRes.error || null };
        }
        return { error: null };
    }

    // Carregar estatísticas da nuvem (Supabase é a fonte única de verdade entre aparelhos)
    async function loadStatsFromSupabase(force = false) {
        const user = getLoggedUser();
        if (!canUseSupabase(user)) {
            return getStats();
        }

        if (pendingLoadPromise && !force) {
            return pendingLoadPromise;
        }

        const runLoad = (async () => {
            try {
                try { await cloudOpQueue; } catch (qErr) {}
                const { row, error } = await fetchCloudRow(user.id);
                if (error) {
                    console.warn("Aviso ao carregar estatísticas da nuvem:", error.message || error);
                    return getStats();
                }

                if (row) {
                    const cloudStats = rowToStats(row);
                    saveStatsLocally(cloudStats, user);
                    cloudHydratedUserId = user.id;
                    emitStatsUpdated(cloudStats);
                    return cloudStats;
                }

                // Conta nova sem linha em user_stats ainda: inicializar linha limpa na nuvem
                const freshStats = getDefaultStats();
                saveStatsLocally(freshStats, user);
                cloudHydratedUserId = user.id;
                await upsertCloudStats(user, freshStats);
                emitStatsUpdated(freshStats);
                return freshStats;
            } catch (err) {
                console.warn("Aviso ao carregar estatísticas da nuvem:", err);
                return getStats();
            } finally {
                pendingLoadPromise = null;
            }
        })();

        pendingLoadPromise = runLoad;
        return runLoad;
    }

    // Padrão atômico Pull -> Apply Delta -> Save Local + Push (evita conflitos entre dois dispositivos)
    function enqueueCloudMutation(applyDeltaFn, options = {}) {
        const { requireHydrated = false } = options;
        const user = getLoggedUser();

        // Atualização otimista local para resposta imediata na interface
        const localCurrent = getStats();
        applyDeltaFn(localCurrent);
        saveStatsLocally(localCurrent, user);
        emitStatsUpdated(localCurrent);

        if (!canUseSupabase(user)) {
            return Promise.resolve(localCurrent);
        }

        if (requireHydrated && cloudHydratedUserId !== user.id) {
            // Ainda não baixou a nuvem neste aparelho: evita enviar incremento prematuro
            return Promise.resolve(localCurrent);
        }

        cloudOpQueue = cloudOpQueue.then(async () => {
            const activeUser = getLoggedUser();
            if (!canUseSupabase(activeUser) || activeUser.id !== user.id) {
                return localCurrent;
            }
            try {
                const { row, error } = await fetchCloudRow(activeUser.id);
                if (error) {
                    console.warn("Sincronização adiada (falha ao ler estado atual da nuvem):", error.message || error);
                    return localCurrent;
                }

                const freshStats = row ? rowToStats(row) : getDefaultStats();
                applyDeltaFn(freshStats);

                const upsertRes = await upsertCloudStats(activeUser, freshStats);
                if (!upsertRes.error) {
                    cloudHydratedUserId = activeUser.id;
                    saveStatsLocally(freshStats, activeUser);
                    emitStatsUpdated(freshStats);
                } else {
                    console.warn("Falha ao gravar atualização na nuvem:", upsertRes.error.message || upsertRes.error);
                }
                return freshStats;
            } catch (err) {
                console.warn("Falha na sincronização cloud:", err);
                return localCurrent;
            }
        });

        return cloudOpQueue;
    }

    // Compatibilidade com chamadas externas: nunca sobrescreve a nuvem sem hidratação prévia
    async function syncToSupabase(stats) {
        const user = getLoggedUser();
        if (!canUseSupabase(user)) return;

        if (cloudHydratedUserId !== user.id) {
            await loadStatsFromSupabase(true);
            return;
        }

        cloudOpQueue = cloudOpQueue.then(async () => {
            const activeUser = getLoggedUser();
            if (!canUseSupabase(activeUser) || activeUser.id !== user.id) return;
            try {
                await upsertCloudStats(activeUser, stats || getStats());
            } catch (err) {
                console.warn("Falha na sincronização cloud:", err);
            }
        });
        return cloudOpQueue;
    }

    // Inicializar Cronômetro Ativo de Estudo
    function initTimeTracker() {
        if (studyTimer) clearInterval(studyTimer);

        studyTimer = setInterval(() => {
            if (document.visibilityState === 'visible') {
                const user = getLoggedUser();
                if (!user) return;
                localSecondsCounter++;
                if (localSecondsCounter >= 10) {
                    const delta = localSecondsCounter;
                    localSecondsCounter = 0;
                    addStudyTime(delta);
                }
            }
        }, 1000);

        const flushStudyTime = () => {
            const user = getLoggedUser();
            if (user && localSecondsCounter > 0) {
                const delta = localSecondsCounter;
                localSecondsCounter = 0;
                addStudyTime(delta);
            }
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                flushStudyTime();
            }
        });
        window.addEventListener('pagehide', flushStudyTime);
        window.addEventListener('beforeunload', flushStudyTime);
    }

    function addStudyTime(seconds) {
        const sec = Number(seconds) || 0;
        if (sec <= 0) return;
        const user = getLoggedUser();
        if (!user) return;

        // Só contabiliza e envia tempo se já hidratamos a nuvem (impede sobrescrever no boot)
        if (canUseSupabase(user) && cloudHydratedUserId !== user.id) {
            return;
        }

        enqueueCloudMutation((stats) => {
            stats.studyTimeSeconds = (stats.studyTimeSeconds || 0) + sec;
        }, { requireHydrated: true });
    }

    // Registrar sessão de Flashcard
    function recordFlashcardSession(correct, wrong, moduleKey = 'sist_cardiovascular/face-diafragmatica', moduleTitle = 'Face Diafragmática', structureDetails = null) {
        const c = Number(correct) || 0;
        const w = Number(wrong) || 0;
        const detailsCopy = (structureDetails && typeof structureDetails === 'object')
            ? { ...structureDetails }
            : null;
        const weekId = getWeekId();

        return enqueueCloudMutation((stats) => {
            stats.flashcards.totalUsed = (stats.flashcards.totalUsed || 0) + 1;
            stats.flashcards.totalCorrect = (stats.flashcards.totalCorrect || 0) + c;
            stats.flashcards.totalWrong = (stats.flashcards.totalWrong || 0) + w;

            if (!stats.weekly || stats.weekly.weekId !== weekId) {
                stats.weekly = getDefaultWeekly(weekId);
            }
            stats.weekly.flashcardsCorrect = (stats.weekly.flashcardsCorrect || 0) + c;
            stats.weekly.flashcardsWrong = (stats.weekly.flashcardsWrong || 0) + w;

            if (!stats.modules[moduleKey]) {
                stats.modules[moduleKey] = getDefaultModule(moduleKey, moduleTitle);
            }

            const mod = stats.modules[moduleKey];
            mod.flashcardsUsed = (mod.flashcardsUsed || 0) + 1;
            const total = c + w;
            const flashPct = total > 0 ? Math.round((c / total) * 100) : 0;

            // Só marca 100% se o aluno preencheu TODAS as 7 caixas juntas e acertou TODAS as 7
            if (total >= 7 && c === total) {
                mod.bestFlashcardPct = 100;
            } else {
                const partialPct = Math.min(99, flashPct);
                if (partialPct > (mod.bestFlashcardPct || 0)) {
                    mod.bestFlashcardPct = partialPct;
                }
            }

            // Atualizar acertos individuais por estrutura anatômica
            if (!mod.structureStats) mod.structureStats = {};
            if (detailsCopy) {
                Object.keys(detailsCopy).forEach(name => {
                    if (!mod.structureStats[name]) {
                        mod.structureStats[name] = { name: name, correct: 0, total: 0, pct: 0 };
                    }
                    const st = mod.structureStats[name];
                    st.total += 1;
                    if (detailsCopy[name] === true || detailsCopy[name] === 100) {
                        st.correct += 1;
                    }
                    st.pct = Math.round((st.correct / st.total) * 100);
                });
            }

            mod.completed = ((mod.bestFlashcardPct || 0) === 100 && (mod.bestSimuladoPct || 0) === 100);
        });
    }

    // Registrar cada carta de Flashcard respondida em tempo real (evita perda se o aluno sair antes do fim do baralho)
    function recordFlashcardAnswer(structureName, isCorrect, options = {}) {
        const {
            isFirstInSession = false,
            moduleKey = 'sist_cardiovascular/face-diafragmatica',
            moduleTitle = 'Face Diafragmática'
        } = options;
        const ok = Boolean(isCorrect);
        const weekId = getWeekId();

        return enqueueCloudMutation((stats) => {
            if (isFirstInSession) {
                stats.flashcards.totalUsed = (stats.flashcards.totalUsed || 0) + 1;
            }
            if (ok) {
                stats.flashcards.totalCorrect = (stats.flashcards.totalCorrect || 0) + 1;
            } else {
                stats.flashcards.totalWrong = (stats.flashcards.totalWrong || 0) + 1;
            }

            if (!stats.weekly || stats.weekly.weekId !== weekId) {
                stats.weekly = getDefaultWeekly(weekId);
            }
            if (ok) {
                stats.weekly.flashcardsCorrect = (stats.weekly.flashcardsCorrect || 0) + 1;
            } else {
                stats.weekly.flashcardsWrong = (stats.weekly.flashcardsWrong || 0) + 1;
            }

            if (!stats.modules[moduleKey]) {
                stats.modules[moduleKey] = getDefaultModule(moduleKey, moduleTitle);
            }
            const mod = stats.modules[moduleKey];
            if (isFirstInSession) {
                mod.flashcardsUsed = (mod.flashcardsUsed || 0) + 1;
            }

            if (structureName) {
                if (!mod.structureStats) mod.structureStats = {};
                if (!mod.structureStats[structureName]) {
                    mod.structureStats[structureName] = { name: structureName, correct: 0, total: 0, pct: 0 };
                }
                const st = mod.structureStats[structureName];
                st.total += 1;
                if (ok) st.correct += 1;
                st.pct = Math.round((st.correct / st.total) * 100);
            }
        });
    }

    // Atualizar o melhor aproveitamento/conclusão ao concluir um baralho completo gravado carta a carta
    function finalizeFlashcardSession(correct, wrong, moduleKey = 'sist_cardiovascular/face-diafragmatica', moduleTitle = 'Face Diafragmática') {
        const c = Number(correct) || 0;
        const w = Number(wrong) || 0;
        const total = c + w;
        if (total <= 0) return Promise.resolve(getStats());

        return enqueueCloudMutation((stats) => {
            if (!stats.modules[moduleKey]) {
                stats.modules[moduleKey] = getDefaultModule(moduleKey, moduleTitle);
            }
            const mod = stats.modules[moduleKey];
            const flashPct = Math.round((c / total) * 100);
            if (total >= 7 && c === total) {
                mod.bestFlashcardPct = 100;
            } else {
                const partialPct = Math.min(99, flashPct);
                if (partialPct > (mod.bestFlashcardPct || 0)) {
                    mod.bestFlashcardPct = partialPct;
                }
            }
            mod.completed = ((mod.bestFlashcardPct || 0) === 100 && (mod.bestSimuladoPct || 0) === 100);
        });
    }

    // Registrar resultado de Simulado com o tempo exato gasto
    function recordSimuladoResult(correct, wrong, pct, moduleKey = 'sist_cardiovascular/face-diafragmatica', moduleTitle = 'Face Diafragmática', timeSpentSeconds = 0) {
        const c = Number(correct) || 0;
        const w = Number(wrong) || 0;
        const p = Number(pct) || 0;
        const dur = Number(timeSpentSeconds) || 0;
        const weekId = getWeekId();
        const now = new Date();
        const nowMs = now.getTime();
        const fullDateStr = now.toLocaleDateString('pt-BR');
        const shortDateStr = now.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        const timeStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

        return enqueueCloudMutation((stats) => {
            stats.simulados.totalTimeSeconds = (stats.simulados.totalTimeSeconds || 0) + dur;
            stats.simulados.totalDone = (stats.simulados.totalDone || 0) + 1;
            stats.simulados.totalCorrect = (stats.simulados.totalCorrect || 0) + c;
            stats.simulados.totalWrong = (stats.simulados.totalWrong || 0) + w;

            if (!stats.weekly || stats.weekly.weekId !== weekId) {
                stats.weekly = getDefaultWeekly(weekId);
            }
            stats.weekly.simuladosTotalDone = (stats.weekly.simuladosTotalDone || 0) + 1;
            stats.weekly.simuladosCorrect = (stats.weekly.simuladosCorrect || 0) + c;
            stats.weekly.simuladosWrong = (stats.weekly.simuladosWrong || 0) + w;
            stats.weekly.simuladosTotalTimeSeconds = (stats.weekly.simuladosTotalTimeSeconds || 0) + dur;

            if (!stats.modules[moduleKey]) {
                stats.modules[moduleKey] = getDefaultModule(moduleKey, moduleTitle);
            }

            const mod = stats.modules[moduleKey];
            mod.simuladosDone = (mod.simuladosDone || 0) + 1;
            mod.lastSimuladoDate = fullDateStr;
            mod.lastSimulado = {
                corrects: c,
                wrongs: w,
                pct: p,
                date: fullDateStr
            };
            if (p > (mod.bestSimuladoPct || 0)) {
                mod.bestSimuladoPct = p;
            }

            if (!Array.isArray(mod.simuladoHistory)) mod.simuladoHistory = [];
            mod.simuladoHistory.push({
                attempt: mod.simuladosDone,
                pct: p,
                correct: c,
                wrong: w,
                durationSeconds: dur,
                timestamp: nowMs,
                date: shortDateStr,
                time: timeStr
            });

            mod.completed = ((mod.bestFlashcardPct || 0) === 100 && (mod.bestSimuladoPct || 0) === 100);
        });
    }

    // Obter o último simulado do módulo a partir dos dados sincronizados na nuvem
    function getLastSimulado(moduleKey = 'sist_cardiovascular/face-diafragmatica') {
        const stats = getStats();
        const mod = stats.modules && stats.modules[moduleKey];
        if (!mod) return null;

        if (mod.lastSimulado && typeof mod.lastSimulado.pct === 'number') {
            return mod.lastSimulado;
        }
        if (Array.isArray(mod.simuladoHistory) && mod.simuladoHistory.length > 0) {
            const last = mod.simuladoHistory[mod.simuladoHistory.length - 1];
            return {
                corrects: last.correct || 0,
                wrongs: last.wrong || 0,
                pct: last.pct || 0,
                date: mod.lastSimuladoDate || last.date || ''
            };
        }
        return null;
    }

    // Ler anotação de estudo sincronizada na nuvem
    function getNote(structureId, moduleKey = 'sist_cardiovascular/face-diafragmatica') {
        if (!structureId) return '';
        const stats = getStats();
        const mod = stats.modules && stats.modules[moduleKey];
        if (mod && mod.notes && typeof mod.notes[structureId] === 'string') {
            return mod.notes[structureId];
        }
        return '';
    }

    // Salvar anotação de estudo na nuvem (com debounce de 800ms para evitar excesso de requisições)
    function saveNote(structureId, text, moduleKey = 'sist_cardiovascular/face-diafragmatica', moduleTitle = 'Face Diafragmática') {
        if (!structureId) return;
        const val = String(text || '');
        const user = getLoggedUser();

        // Salvar imediatamente no cache local
        const localCurrent = getStats();
        if (!localCurrent.modules[moduleKey]) {
            localCurrent.modules[moduleKey] = getDefaultModule(moduleKey, moduleTitle);
        }
        if (!localCurrent.modules[moduleKey].notes) {
            localCurrent.modules[moduleKey].notes = {};
        }
        localCurrent.modules[moduleKey].notes[structureId] = val;
        saveStatsLocally(localCurrent, user);

        const timerKey = moduleKey + '::' + structureId;
        if (noteSaveTimers[timerKey]) clearTimeout(noteSaveTimers[timerKey]);

        noteSaveTimers[timerKey] = setTimeout(() => {
            delete noteSaveTimers[timerKey];
            if (!canUseSupabase(getLoggedUser())) return;
            enqueueCloudMutation((stats) => {
                if (!stats.modules[moduleKey]) {
                    stats.modules[moduleKey] = getDefaultModule(moduleKey, moduleTitle);
                }
                if (!stats.modules[moduleKey].notes) {
                    stats.modules[moduleKey].notes = {};
                }
                stats.modules[moduleKey].notes[structureId] = val;
            });
        }, 800);
    }

    // Formatar segundos em string amigável (ex: "1h 25min" ou "42 min")
    function formatTime(totalSeconds) {
        if (!totalSeconds || totalSeconds <= 0) return "0 min";
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        if (hours > 0) {
            return `${hours}h ${minutes}m`;
        } else if (minutes > 0) {
            return `${minutes} min ${seconds}s`;
        } else {
            return `${seconds} s`;
        }
    }

    function clearHydrationState() {
        cloudHydratedUserId = null;
        pendingLoadPromise = null;
        localSecondsCounter = 0;
    }

    function resetLocalStats() {
        clearHydrationState();
        localStorage.removeItem(getStorageKey());
        localStorage.removeItem(STORAGE_KEY_STATS);
    }

    // Iniciar tracker de tempo automaticamente
    document.addEventListener('DOMContentLoaded', initTimeTracker);

    return {
        getStats: getStats,
        getWeekId: getWeekId,
        loadStatsFromSupabase: loadStatsFromSupabase,
        recordFlashcardSession: recordFlashcardSession,
        recordFlashcardAnswer: recordFlashcardAnswer,
        finalizeFlashcardSession: finalizeFlashcardSession,
        recordSimuladoResult: recordSimuladoResult,
        getLastSimulado: getLastSimulado,
        getNote: getNote,
        saveNote: saveNote,
        formatTime: formatTime,
        syncToSupabase: syncToSupabase,
        clearHydrationState: clearHydrationState,
        resetLocalStats: resetLocalStats
    };
})();
