// ==========================================
// TRACKER DE DESEMPENHO E MÉTRICAS DO ALUNO
// ==========================================

const Tracker = (function() {
    const STORAGE_KEY_STATS = 'jamiranatomy_user_stats_v1';
    const RETENTION_PERIOD_MS = 90 * 24 * 60 * 60 * 1000; // 90 dias (3 meses de retenção máxima)
    let studyTimer = null;
    let localSecondsCounter = 0;

    // Obter identificador da semana atual (ex: 2026-W33) para zerar semanalmente o ranking
    function getWeekId(d = new Date()) {
        const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const dayNum = date.getUTCDay() || 7;
        date.setUTCDate(date.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
        return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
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
            weekly: {
                weekId: getWeekId(),
                simuladosTotalDone: 0,
                simuladosCorrect: 0,
                simuladosWrong: 0,
                simuladosTotalTimeSeconds: 0,
                flashcardsCorrect: 0,
                flashcardsWrong: 0
            },
            last_activity_timestamp: Date.now(),
            // Rastreamento por módulos (ex: sist_cardiovascular/face-diafragmatica)
            modules: {
                'sist_cardiovascular/face-diafragmatica': {
                    title: 'Face Diafragmática (Cardiovascular)',
                    system: 'Cardiovascular',
                    completed: false,
                    flashcardsUsed: 0,
                    simuladosDone: 0,
                    bestSimuladoPct: 0,
                    lastSimuladoDate: null
                }
            }
        };
    }

    // Função de limpeza de histórico antigo (preserva estatísticas acumuladas do aluno)
    function cleanExpiredStats(stats) {
        if (!stats) return stats;
        const now = Date.now();

        // 1. Corrigir timestamp se inválido ou em segundos
        if (!stats.last_activity_timestamp || stats.last_activity_timestamp < 1000000000000) {
            stats.last_activity_timestamp = now;
        }

        // 2. Limpar apenas itens de histórico cronológico individual com mais de 90 dias (sem apagar os totais)
        if (stats.modules) {
            Object.keys(stats.modules).forEach(modKey => {
                const mod = stats.modules[modKey];
                if (mod.simuladoHistory && Array.isArray(mod.simuladoHistory)) {
                    mod.simuladoHistory = mod.simuladoHistory.filter(item => {
                        if (!item.timestamp) item.timestamp = now;
                        return (now - item.timestamp) <= RETENTION_PERIOD_MS;
                    });
                }
            });
        }

        stats.last_activity_timestamp = now;
        return stats;
    }

    function getStorageKey() {
        if (typeof Auth !== 'undefined' && Auth.isLoggedIn()) {
            const u = Auth.getCurrentUser();
            if (u && u.id) {
                return STORAGE_KEY_STATS + '_' + u.id;
            }
        }
        return STORAGE_KEY_STATS;
    }

    // Obter dados de estatísticas acumulados (com migração de chave e mesclagem segura)
    function getStats() {
        const key = getStorageKey();
        let raw = localStorage.getItem(key);
        
        // Se não encontrar na chave específica do usuário, tentar migrar os dados acumulados da chave legada
        if (!raw && key !== STORAGE_KEY_STATS) {
            const legacyRaw = localStorage.getItem(STORAGE_KEY_STATS);
            if (legacyRaw) {
                raw = legacyRaw;
                localStorage.setItem(key, legacyRaw); // Migração automática para o ID do usuário
            }
        }

        if (!raw) {
            const initial = getDefaultStats();
            saveStatsLocally(initial);
            return initial;
        }
        try {
            const data = JSON.parse(raw);
            const defaults = getDefaultStats();
            let merged = {
                ...defaults,
                ...data,
                flashcards: { ...defaults.flashcards, ...(data.flashcards || {}) },
                simulados: { ...defaults.simulados, ...(data.simulados || {}) },
                modules: { ...defaults.modules, ...(data.modules || {}) }
            };
            const currentWeek = getWeekId();
            if (!merged.weekly || merged.weekly.weekId !== currentWeek) {
                merged.weekly = {
                    weekId: currentWeek,
                    simuladosTotalDone: 0,
                    simuladosCorrect: 0,
                    simuladosWrong: 0,
                    simuladosTotalTimeSeconds: 0,
                    flashcardsCorrect: 0,
                    flashcardsWrong: 0
                };
            }
            merged = cleanExpiredStats(merged);
            return merged;
        } catch (e) {
            console.error("Erro ao ler estatísticas:", e);
            return getDefaultStats();
        }
    }

    function saveStatsLocally(stats) {
        if (stats) stats.last_activity_timestamp = Date.now();
        const key = getStorageKey();
        localStorage.setItem(key, JSON.stringify(stats));
    }

    // Carregar e mesclar estatísticas gravadas no Supabase
    async function loadStatsFromSupabase() {
        if (typeof Auth !== 'undefined' && Auth.isLoggedIn() && typeof supabaseClient !== 'undefined' && supabaseClient) {
            try {
                const user = Auth.getCurrentUser();
                if (!user) return getStats();

                const { data, error } = await supabaseClient
                    .from('user_stats')
                    .select('*')
                    .eq('user_id', user.id)
                    .single();

                if (data && !error) {
                    const stats = getStats();
                    // Preservar estritamente o maior valor entre a nuvem e o dispositivo local
                    stats.studyTimeSeconds = Math.max(stats.studyTimeSeconds || 0, data.study_time_seconds || 0);
                    stats.flashcards.totalUsed = Math.max(stats.flashcards.totalUsed || 0, data.flashcards_total_used || 0);
                    stats.flashcards.totalCorrect = Math.max(stats.flashcards.totalCorrect || 0, data.flashcards_correct || 0);
                    stats.flashcards.totalWrong = Math.max(stats.flashcards.totalWrong || 0, data.flashcards_wrong || 0);
                    stats.simulados.totalDone = Math.max(stats.simulados.totalDone || 0, data.simulados_total_done || 0);
                    stats.simulados.totalCorrect = Math.max(stats.simulados.totalCorrect || 0, data.simulados_correct || 0);
                    stats.simulados.totalWrong = Math.max(stats.simulados.totalWrong || 0, data.simulados_wrong || 0);
                    stats.simulados.totalTimeSeconds = Math.max(stats.simulados.totalTimeSeconds || 0, data.simulados_total_time_seconds || 0);

                    const currentWeek = getWeekId();
                    if (data.weekly_week_id === currentWeek) {
                        if (!stats.weekly || stats.weekly.weekId !== currentWeek) {
                            stats.weekly = {
                                weekId: currentWeek,
                                simuladosTotalDone: 0,
                                simuladosCorrect: 0,
                                simuladosWrong: 0,
                                simuladosTotalTimeSeconds: 0,
                                flashcardsCorrect: 0,
                                flashcardsWrong: 0
                            };
                        }
                        stats.weekly.simuladosTotalDone = Math.max(stats.weekly.simuladosTotalDone || 0, data.weekly_simulados_total_done || 0);
                        stats.weekly.simuladosCorrect = Math.max(stats.weekly.simuladosCorrect || 0, data.weekly_simulados_correct || 0);
                        stats.weekly.simuladosWrong = Math.max(stats.weekly.simuladosWrong || 0, data.weekly_simulados_wrong || 0);
                        stats.weekly.simuladosTotalTimeSeconds = Math.max(stats.weekly.simuladosTotalTimeSeconds || 0, data.weekly_simulados_total_time_seconds || 0);
                        stats.weekly.flashcardsCorrect = Math.max(stats.weekly.flashcardsCorrect || 0, data.weekly_flashcards_correct || 0);
                        stats.weekly.flashcardsWrong = Math.max(stats.weekly.flashcardsWrong || 0, data.weekly_flashcards_wrong || 0);
                    }

                    if (data.modules_progress) {
                        stats.modules = {
                            ...stats.modules,
                            ...data.modules_progress
                        };
                    }

                    saveStatsLocally(stats);
                    return stats;
                }
            } catch (err) {
                console.warn("Aviso ao carregar estatísticas da nuvem:", err);
            }
        }
        return getStats();
    }

    // Sincronizar dados com o Supabase se logado
    async function syncToSupabase(stats) {
        if (typeof Auth !== 'undefined' && Auth.isLoggedIn() && typeof supabaseClient !== 'undefined' && supabaseClient) {
            try {
                const user = Auth.getCurrentUser();
                if (!user) return;

                const userMatricula = user.user_metadata?.matricula || user.matricula || '';
                const rawName = user.user_metadata?.full_name || user.name || user.email.split('@')[0];
                const currentWeek = getWeekId();
                const weeklyData = (stats.weekly && stats.weekly.weekId === currentWeek) ? stats.weekly : {
                    weekId: currentWeek,
                    simuladosTotalDone: 0,
                    simuladosCorrect: 0,
                    simuladosWrong: 0,
                    simuladosTotalTimeSeconds: 0,
                    flashcardsCorrect: 0,
                    flashcardsWrong: 0
                };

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
                    console.warn("Aviso na sincronização completa do Supabase (tentando fallback):", error.message);
                    // Payload fallback para bancos Supabase sem as novas colunas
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
                    await supabaseClient.from('user_stats').upsert(safePayload, { onConflict: 'user_id' });
                }
            } catch (err) {
                console.warn("Falha na sincronização cloud:", err);
            }
        }
    }

    // Inicializar Cronômetro Ativo de Estudo
    function initTimeTracker() {
        if (studyTimer) clearInterval(studyTimer);

        studyTimer = setInterval(() => {
            if (document.visibilityState === 'visible') {
                localSecondsCounter++;
                if (localSecondsCounter >= 10) { // Salva a cada 10 segundos ativos
                    addStudyTime(localSecondsCounter);
                    localSecondsCounter = 0;
                }
            }
        }, 1000);

        // Salvar ao fechar/sair da página
        window.addEventListener('beforeunload', () => {
            if (localSecondsCounter > 0) {
                addStudyTime(localSecondsCounter);
                localSecondsCounter = 0;
            }
        });
    }

    function addStudyTime(seconds) {
        const stats = getStats();
        stats.studyTimeSeconds += seconds;
        saveStatsLocally(stats);
        syncToSupabase(stats);
    }

    // Registrar sessão de Flashcard
    function recordFlashcardSession(correct, wrong, moduleKey = 'sist_cardiovascular/face-diafragmatica', moduleTitle = 'Face Diafragmática', structureDetails = null) {
        const stats = getStats();
        stats.flashcards.totalUsed += 1;
        stats.flashcards.totalCorrect += correct;
        stats.flashcards.totalWrong += wrong;

        if (!stats.weekly || stats.weekly.weekId !== getWeekId()) {
            stats.weekly = { weekId: getWeekId(), simuladosTotalDone: 0, simuladosCorrect: 0, simuladosWrong: 0, simuladosTotalTimeSeconds: 0, flashcardsCorrect: 0, flashcardsWrong: 0 };
        }
        stats.weekly.flashcardsCorrect += correct;
        stats.weekly.flashcardsWrong += wrong;

        if (!stats.modules[moduleKey]) {
            stats.modules[moduleKey] = {
                title: moduleTitle,
                system: 'Cardiovascular',
                completed: false,
                flashcardsUsed: 0,
                bestFlashcardPct: 0,
                simuladosDone: 0,
                bestSimuladoPct: 0,
                lastSimuladoDate: null,
                structureStats: {}
            };
        }

        const mod = stats.modules[moduleKey];
        mod.flashcardsUsed += 1;
        const total = correct + wrong;
        const flashPct = total > 0 ? Math.round((correct / total) * 100) : 0;

        // Só marca 100% se o aluno preencheu TODAS as 7 caixas juntas e acertou TODAS as 7
        if (total >= 7 && correct === total) {
            mod.bestFlashcardPct = 100;
        } else {
            // Se não preencheu/gabaritou as 7 juntas, registra a porcentagem real da rodada (limitada a 99% máximo parcial)
            const partialPct = Math.min(99, flashPct);
            if (partialPct > (mod.bestFlashcardPct || 0)) {
                mod.bestFlashcardPct = partialPct;
            }
        }

        // Atualizar acertos individuais por estrutura anatômica
        if (!mod.structureStats) mod.structureStats = {};
        if (structureDetails && typeof structureDetails === 'object') {
            Object.keys(structureDetails).forEach(name => {
                if (!mod.structureStats[name]) {
                    mod.structureStats[name] = { name: name, correct: 0, total: 0, pct: 0 };
                }
                const st = mod.structureStats[name];
                st.total += 1;
                if (structureDetails[name] === true || structureDetails[name] === 100) {
                    st.correct += 1;
                }
                st.pct = Math.round((st.correct / st.total) * 100);
            });
        }

        // Módulo só é considerado 100% CONCLUÍDO se acertar TODAS as estruturas nos Flashcards (100%) E no Simulado (100%)
        mod.completed = ((mod.bestFlashcardPct || 0) === 100 && (mod.bestSimuladoPct || 0) === 100);

        saveStatsLocally(stats);
        syncToSupabase(stats);
    }

    // Registrar resultado de Simulado com o tempo exato gasto
    function recordSimuladoResult(correct, wrong, pct, moduleKey = 'sist_cardiovascular/face-diafragmatica', moduleTitle = 'Face Diafragmática', timeSpentSeconds = 0) {
        const stats = getStats();
        if (!stats.simulados.totalTimeSeconds) stats.simulados.totalTimeSeconds = 0;
        stats.simulados.totalDone += 1;
        stats.simulados.totalCorrect += correct;
        stats.simulados.totalWrong += wrong;
        stats.simulados.totalTimeSeconds += timeSpentSeconds;

        if (!stats.weekly || stats.weekly.weekId !== getWeekId()) {
            stats.weekly = { weekId: getWeekId(), simuladosTotalDone: 0, simuladosCorrect: 0, simuladosWrong: 0, simuladosTotalTimeSeconds: 0, flashcardsCorrect: 0, flashcardsWrong: 0 };
        }
        stats.weekly.simuladosTotalDone += 1;
        stats.weekly.simuladosCorrect += correct;
        stats.weekly.simuladosWrong += wrong;
        stats.weekly.simuladosTotalTimeSeconds += timeSpentSeconds;

        if (!stats.modules[moduleKey]) {
            stats.modules[moduleKey] = {
                title: moduleTitle,
                system: 'Cardiovascular',
                completed: false,
                flashcardsUsed: 0,
                bestFlashcardPct: 0,
                simuladosDone: 0,
                bestSimuladoPct: 0,
                lastSimuladoDate: null,
                simuladoHistory: []
            };
        }

        const mod = stats.modules[moduleKey];
        mod.simuladosDone += 1;
        mod.lastSimuladoDate = new Date().toLocaleDateString('pt-BR');
        if (pct > (mod.bestSimuladoPct || 0)) {
            mod.bestSimuladoPct = pct;
        }

        // Armazenar tentativa real no histórico cronológico completo com o tempo de conclusão
        if (!mod.simuladoHistory) mod.simuladoHistory = [];
        mod.simuladoHistory.push({
            attempt: mod.simuladosDone,
            pct: pct,
            correct: correct,
            wrong: wrong,
            durationSeconds: timeSpentSeconds,
            date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
            time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        });

        // Módulo só é considerado 100% CONCLUÍDO se acertar TODAS as estruturas nos Flashcards (100%) E no Simulado (100%)
        mod.completed = ((mod.bestFlashcardPct || 0) === 100 && (mod.bestSimuladoPct || 0) === 100);

        saveStatsLocally(stats);
        syncToSupabase(stats);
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

    function resetLocalStats() {
        localStorage.removeItem(STORAGE_KEY_STATS);
    }

    // Iniciar tracker de tempo automaticamente
    document.addEventListener('DOMContentLoaded', initTimeTracker);

    return {
        getStats: getStats,
        getWeekId: getWeekId,
        loadStatsFromSupabase: loadStatsFromSupabase,
        recordFlashcardSession: recordFlashcardSession,
        recordSimuladoResult: recordSimuladoResult,
        formatTime: formatTime,
        syncToSupabase: syncToSupabase,
        resetLocalStats: resetLocalStats
    };
})();
