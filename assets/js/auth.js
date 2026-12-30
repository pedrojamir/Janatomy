// ==========================================
// GERENCIADOR DE AUTENTICAÇÃO E MODAIS (AUTH)
// ==========================================

const Auth = (function() {
    const STORAGE_KEY_USER = 'jamiranatomy_current_user';
    const STORAGE_KEY_LAST_ACTIVE = 'jamiranatomy_last_active';
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 Minutos em ms

    let currentUser = null;
    let lastActivityUpdate = 0;

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // ==========================================
    // SISTEMA DE AVATARES ESQUELETO (ESTILO KHAN ACADEMY)
    // ==========================================
    const AVATAR_BGS = [
        { id: 'teal',    label: 'Turquesa',  grad: 'linear-gradient(135deg, #20B2AA, #0F766E)' },
        { id: 'crimson', label: 'Carmesim',  grad: 'linear-gradient(135deg, #FF5252, #B91C1C)' },
        { id: 'indigo',  label: 'Índigo',    grad: 'linear-gradient(135deg, #6366F1, #3730A3)' },
        { id: 'amber',   label: 'Dourado',   grad: 'linear-gradient(135deg, #F59E0B, #B45309)' },
        { id: 'emerald', label: 'Esmeralda', grad: 'linear-gradient(135deg, #10B981, #047857)' },
        { id: 'slate',   label: 'Noturno',   grad: 'linear-gradient(135deg, #475569, #0F172A)' }
    ];

    const SKELETON_AVATARS = [
        {
            id: 'calouro',
            level: 1,
            name: 'Ossinho Calouro',
            minXp: 0,
            unlockHint: 'Liberado no início'
        },
        {
            id: 'estudante',
            level: 2,
            name: 'Esqueleto Estudante',
            minXp: 200,
            unlockHint: '200 pts'
        },
        {
            id: 'jaleco',
            level: 3,
            name: 'Esqueleto Jaleco',
            minXp: 600,
            unlockHint: '600 pts'
        },
        {
            id: 'cardio',
            level: 4,
            name: 'Esqueleto Cardio',
            minXp: 1200,
            unlockHint: '1.200 pts ou 100% Cardio'
        },
        {
            id: 'cirurgiao',
            level: 5,
            name: 'Esqueleto Cirurgião',
            minXp: 2200,
            unlockHint: '2.200 pts'
        },
        {
            id: 'mestre',
            level: 6,
            name: 'Mestre Anatomista',
            minXp: 3500,
            unlockHint: '3.500 pts'
        }
    ];

    function getCareerXp(stats) {
        if (!stats) return 0;
        const simCorrect = stats.simulados?.totalCorrect || 0;
        const flashCorrect = stats.flashcards?.totalCorrect || 0;
        const timePts = Math.floor((stats.studyTimeSeconds || 0) / 30);
        return Math.round((simCorrect * 100) + (flashCorrect * 15) + timePts);
    }

    function isAvatarUnlocked(avatar, xp, stats) {
        if (xp >= avatar.minXp) return true;
        if (avatar.id === 'cardio' && stats?.modules?.['sist_cardiovascular/face-diafragmatica']?.completed) {
            return true;
        }
        return false;
    }

    function getHighestUnlockedAvatar(xp, stats) {
        let best = SKELETON_AVATARS[0];
        for (const av of SKELETON_AVATARS) {
            if (isAvatarUnlocked(av, xp, stats)) best = av;
        }
        return best;
    }

    function getNextAvatarTier(xp, stats) {
        for (const av of SKELETON_AVATARS) {
            if (!isAvatarUnlocked(av, xp, stats)) return av;
        }
        return null;
    }

    function getAvatarStorageKey() {
        const uid = currentUser?.id || 'guest';
        return 'janatomy_avatar_' + uid;
    }

    function getUserAvatarPref(stats) {
        const xp = getCareerXp(stats);
        const highest = getHighestUnlockedAvatar(xp, stats);
        let saved = null;
        try {
            const raw = localStorage.getItem(getAvatarStorageKey());
            if (raw) saved = JSON.parse(raw);
        } catch (e) {}

        const metaId = currentUser?.user_metadata?.avatar_id;
        const metaBg = currentUser?.user_metadata?.avatar_bg;
        const chosenId = metaId || saved?.avatarId || highest.id;
        const chosenBg = metaBg || saved?.bgId || (document.body?.classList.contains('dark-mode') ? 'crimson' : 'teal');

        const avObj = SKELETON_AVATARS.find(a => a.id === chosenId);
        const validAv = (avObj && isAvatarUnlocked(avObj, xp, stats)) ? avObj : highest;
        const validBg = AVATAR_BGS.find(b => b.id === chosenBg) || AVATAR_BGS[0];
        return { avatar: validAv, bg: validBg, xp, highest };
    }

    function renderSkeletonSvg(avatarId, size = 44) {
        // Base do esqueleto anatômico estilizado (crânio + caixa torácica)
        const baseSkullAndTorso = `
            <g>
                <!-- Pescoço / vértebras -->
                <rect x="29" y="36" width="6" height="6" rx="2" fill="#E2E8F0"/>
                <!-- Clavículas e costelas -->
                <path d="M18 46 C22 41, 42 41, 46 46" stroke="#F8FAFC" stroke-width="3.2" stroke-linecap="round" fill="none"/>
                <path d="M21 51 C25 49, 39 49, 43 51" stroke="#E2E8F0" stroke-width="2.6" stroke-linecap="round" fill="none"/>
                <path d="M23 56 C27 54.5, 37 54.5, 41 56" stroke="#CBD5E1" stroke-width="2.4" stroke-linecap="round" fill="none"/>
                <rect x="30.5" y="42" width="3" height="16" rx="1.5" fill="#F8FAFC"/>
                <!-- Crânio -->
                <path d="M20 25 C20 15.5, 25.5 11, 32 11 C38.5 11, 44 15.5, 44 25 C44 29.5, 41.5 32.5, 39 33.8 L39 37.5 C39 39, 37.5 40, 36 40 L28 40 C26.5 40, 25 39, 25 37.5 L25 33.8 C22.5 32.5, 20 29.5, 20 25 Z" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1"/>
                <!-- Órbitas oculares -->
                <ellipse cx="27" cy="25.5" rx="3.4" ry="3.8" fill="#0F172A"/>
                <ellipse cx="37" cy="25.5" rx="3.4" ry="3.8" fill="#0F172A"/>
                <circle cx="28" cy="24.2" r="1.1" fill="#FFFFFF" opacity="0.85"/>
                <circle cx="38" cy="24.2" r="1.1" fill="#FFFFFF" opacity="0.85"/>
                <!-- Cavidade nasal -->
                <path d="M32 28.5 L30.3 32 L33.7 32 Z" fill="#1E293B"/>
                <!-- Dentes -->
                <line x1="28.5" y1="35.5" x2="28.5" y2="39.5" stroke="#94A3B8" stroke-width="1.2"/>
                <line x1="32" y1="35.5" x2="32" y2="39.5" stroke="#94A3B8" stroke-width="1.2"/>
                <line x1="35.5" y1="35.5" x2="35.5" y2="39.5" stroke="#94A3B8" stroke-width="1.2"/>
            </g>
        `;

        let accessory = '';
        if (avatarId === 'estudante') {
            accessory = `
                <!-- Óculos de estudante -->
                <circle cx="27" cy="25.5" r="5" fill="rgba(56,189,248,0.18)" stroke="#38BDF8" stroke-width="1.8"/>
                <circle cx="37" cy="25.5" r="5" fill="rgba(56,189,248,0.18)" stroke="#38BDF8" stroke-width="1.8"/>
                <line x1="32" y1="25.5" x2="32" y2="25.5" stroke="#38BDF8" stroke-width="1.8"/>
                <path d="M31.6 25.5 L32.4 25.5" stroke="#38BDF8" stroke-width="1.8"/>
                <!-- Chapéu de estudante / livro -->
                <path d="M18 14 L32 8 L46 14 L32 19 Z" fill="#1E293B" stroke="#38BDF8" stroke-width="1.2"/>
                <line x1="43" y1="15" x2="43" y2="21" stroke="#FACC15" stroke-width="1.5"/>
                <circle cx="43" cy="21.5" r="1.6" fill="#FACC15"/>
            `;
        } else if (avatarId === 'jaleco') {
            accessory = `
                <!-- Jaleco branco + estetoscópio -->
                <path d="M14 62 L18 44 L27 42 L32 52 L37 42 L46 44 L50 62 Z" fill="#F8FAFC" opacity="0.95"/>
                <path d="M27 42 L32 52 L37 42" fill="none" stroke="#94A3B8" stroke-width="1.5"/>
                <path d="M24 41 C22 50, 27 54, 32 54 C37 54, 42 50, 40 41" fill="none" stroke="#0EA5E9" stroke-width="2.2" stroke-linecap="round"/>
                <circle cx="39" cy="53" r="3.2" fill="#38BDF8" stroke="#FFFFFF" stroke-width="1.2"/>
            `;
        } else if (avatarId === 'cardio') {
            accessory = `
                <!-- Coração anatômico brilhante no tórax + estetoscópio dourado -->
                <path d="M24 41 C22 49, 27 53, 32 53 C37 53, 42 49, 40 41" fill="none" stroke="#FACC15" stroke-width="2" stroke-linecap="round"/>
                <path d="M33 47 C33 44.5, 36.5 43.5, 38 45.8 C39.5 43.5, 43 44.5, 43 47 C43 50.5, 38 54, 38 54 C38 54, 33 50.5, 33 47 Z" fill="#FF3B5C" stroke="#FFFFFF" stroke-width="1"/>
                <path d="M16 14 L21 14 L23 10 L26 17 L28 14 L32 14" fill="none" stroke="#FCA5A5" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>
            `;
        } else if (avatarId === 'cirurgiao') {
            accessory = `
                <!-- Gorro cirúrgico + foco frontal -->
                <path d="M19 20 C19 11, 25 8, 32 8 C39 8, 45 11, 45 20 Z" fill="#0284C7" stroke="#BAE6FD" stroke-width="1.2"/>
                <circle cx="32" cy="14.5" r="3.2" fill="#F8FAFC" stroke="#38BDF8" stroke-width="1.5"/>
                <circle cx="32" cy="14.5" r="1.4" fill="#FACC15"/>
                <!-- Máscara cirúrgica -->
                <rect x="22.5" y="30" width="19" height="9.5" rx="3.5" fill="#38BDF8" stroke="#E0F2FE" stroke-width="1.2"/>
                <line x1="25" y1="33.5" x2="39" y2="33.5" stroke="#BAE6FD" stroke-width="1"/>
                <line x1="25" y1="36.5" x2="39" y2="36.5" stroke="#BAE6FD" stroke-width="1"/>
            `;
        } else if (avatarId === 'mestre') {
            accessory = `
                <!-- Aura + Coroa Dourada de Mestre Anatomista -->
                <circle cx="32" cy="32" r="29" fill="none" stroke="#FACC15" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.75"/>
                <path d="M21 14 L23 6 L28 11 L32 4 L36 11 L41 6 L43 14 Z" fill="#FACC15" stroke="#FEF08A" stroke-width="1.1" stroke-linejoin="round"/>
                <circle cx="32" cy="11.2" r="1.5" fill="#EF4444"/>
                <!-- Medalhão dourado -->
                <circle cx="32" cy="51" r="4" fill="#F59E0B" stroke="#FEF08A" stroke-width="1.3"/>
                <path d="M30.5 51 L31.6 52.2 L33.8 49.8" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round"/>
            `;
        }

        return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${baseSkullAndTorso}${accessory}</svg>`;
    }

    function getTimeUntilWeekReset() {
        const now = new Date();
        const day = now.getUTCDay(); // 0 = Sun, 1 = Mon ...
        const daysToNextMon = day === 0 ? 1 : (8 - day);
        const nextMon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysToNextMon, 0, 0, 0));
        const diffMs = Math.max(0, nextMon - now);
        const days = Math.floor(diffMs / 86400000);
        const hours = Math.floor((diffMs % 86400000) / 3600000);
        if (days > 0) return `${days}d ${hours}h`;
        const mins = Math.floor((diffMs % 3600000) / 60000);
        return `${hours}h ${mins}m`;
    }

    function getFaceDiafragmaticaUrl() {
        const path = window.location.pathname;
        if (path.includes('/paginas/sist_cardiovascular/')) return 'face-diafragmatica.html';
        if (path.includes('/paginas/')) return 'sist_cardiovascular/face-diafragmatica.html';
        return 'paginas/sist_cardiovascular/face-diafragmatica.html';
    }

    let isAvatarPickerOpen = false;

    function toggleAvatarPicker() {
        isAvatarPickerOpen = !isAvatarPickerOpen;
        renderDashboardContent();
    }

    async function saveAvatarChoice(avatarId, bgId) {
        const stats = (typeof Tracker !== 'undefined') ? Tracker.getStats() : null;
        const currentPref = getUserAvatarPref(stats);
        const nextAvatarId = avatarId || currentPref.avatar.id;
        const nextBgId = bgId || currentPref.bg.id;

        const targetAv = SKELETON_AVATARS.find(a => a.id === nextAvatarId);
        if (!targetAv || !isAvatarUnlocked(targetAv, currentPref.xp, stats)) {
            showToast(`Desbloqueie "${targetAv ? targetAv.name : 'este avatar'}" ao atingir ${targetAv ? targetAv.unlockHint : ''}!`, 'warning');
            return;
        }

        try {
            localStorage.setItem(getAvatarStorageKey(), JSON.stringify({ avatarId: nextAvatarId, bgId: nextBgId }));
        } catch (e) {}

        if (currentUser) {
            currentUser.user_metadata = {
                ...(currentUser.user_metadata || {}),
                avatar_id: nextAvatarId,
                avatar_bg: nextBgId
            };
            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
        }

        renderHeaderUserUI();
        renderDashboardContent();
        showToast(`Avatar atualizado: ${targetAv.name}!`, 'success');

        if (typeof supabaseClient !== 'undefined' && supabaseClient && supabaseClient.auth) {
            try {
                await supabaseClient.auth.updateUser({
                    data: { avatar_id: nextAvatarId, avatar_bg: nextBgId }
                });
            } catch (err) {}
        }
    }

    function selectAvatar(avatarId) {
        saveAvatarChoice(avatarId, null);
    }

    function selectAvatarBg(bgId) {
        saveAvatarChoice(null, bgId);
    }

    // Atualizar o timestamp de atividade do aluno no LocalStorage
    function trackUserActivity() {
        const now = Date.now();
        if (now - lastActivityUpdate > 5000) { // Throttled a cada 5s
            lastActivityUpdate = now;
            localStorage.setItem(STORAGE_KEY_LAST_ACTIVE, now.toString());
        }
    }

    // Verificar se se passaram 30 minutos de ociosidade
    function checkIdleExpiration() {
        if (!currentUser) return false;
        const lastActiveRaw = localStorage.getItem(STORAGE_KEY_LAST_ACTIVE);
        if (lastActiveRaw) {
            const lastActive = parseInt(lastActiveRaw, 10);
            const now = Date.now();
            if (lastActive > 0 && (now - lastActive) > IDLE_TIMEOUT_MS) {
                // 30 Minutos de ociosidade atingidos: deslogar automaticamente!
                logout(true);
                return true;
            }
        } else {
            localStorage.setItem(STORAGE_KEY_LAST_ACTIVE, Date.now().toString());
        }
        return false;
    }

    // Registrar ouvintes para qualquer toque, clique ou rolagem do aluno
    function initActivityListeners() {
        const events = ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'];
        events.forEach(evt => {
            window.addEventListener(evt, trackUserActivity, { passive: true });
        });
        setInterval(checkIdleExpiration, 30000); // Checa a cada 30 segundos
    }

    // Função de restauração SÍNCRONA e INSTANTÂNEO do LocalStorage (0ms)
    function restoreSessionFromLocal() {
        const localRaw = localStorage.getItem(STORAGE_KEY_USER);
        if (localRaw) {
            try {
                currentUser = JSON.parse(localRaw);
                if (checkIdleExpiration()) {
                    return;
                }
            } catch (e) {
                currentUser = null;
            }
        }
    }

    // Inicialização sequencial ao carregar o DOM
    document.addEventListener('DOMContentLoaded', function() {
        // 1. Restaurar a sessão LOCALMENTE de forma SÍNCRONA (0ms) ANTES de qualquer proteção de rota!
        restoreSessionFromLocal();
        initActivityListeners();
        
        injectStyles();
        injectModalsHTML();
        renderHeaderUserUI();
        protectSystemLinks();

        // 2. Tentar atualizar/sincronizar dados em segundo plano no Supabase sem bloquear o carregamento nem deslogar o aluno
        checkSession().then(() => {
            renderHeaderUserUI();
            if (typeof Tracker !== 'undefined' && Tracker.loadStatsFromSupabase) {
                Tracker.loadStatsFromSupabase(true).then(() => {
                    renderHeaderUserUI();
                });
            }
        });

        window.addEventListener('janatomy:stats-updated', () => {
            renderHeaderUserUI();
        });
    });

    function injectStyles() {
        if (!document.getElementById('auth-dashboard-css')) {
            const link = document.createElement('link');
            link.id = 'auth-dashboard-css';
            link.rel = 'stylesheet';
            const path = window.location.pathname;
            const isNested = path.includes('/paginas/sist_');
            const isSubfolder = path.includes('/paginas/');
            link.href = isNested
                ? '../../assets/css/auth-dashboard.css?v=3.1'
                : (isSubfolder ? '../assets/css/auth-dashboard.css?v=3.1' : 'assets/css/auth-dashboard.css?v=3.1');
            document.head.appendChild(link);
        }
    }

    // Carregador dinâmico de Chart.js
    function loadChartJS() {
        return new Promise((resolve) => {
            if (window.Chart) return resolve();
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/chart.js';
            script.onload = () => resolve();
            script.onerror = () => resolve();
            document.head.appendChild(script);
        });
    }

    async function checkSession() {
        restoreSessionFromLocal();

        // Sincronização em segundo plano com Supabase se disponível
        if (typeof supabaseClient !== 'undefined' && supabaseClient) {
            try {
                const { data } = await supabaseClient.auth.getSession();
                if (data && data.session && data.session.user) {
                    const u = data.session.user;
                    currentUser = {
                        id: u.id,
                        email: u.email,
                        user_metadata: u.user_metadata || {},
                        name: u.user_metadata?.full_name || u.email?.split('@')[0] || 'Aluno',
                        matricula: u.user_metadata?.matricula || ''
                    };
                    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
                    if (u.user_metadata?.avatar_id || u.user_metadata?.avatar_bg) {
                        try {
                            localStorage.setItem(getAvatarStorageKey(), JSON.stringify({
                                avatarId: u.user_metadata.avatar_id || null,
                                bgId: u.user_metadata.avatar_bg || null
                            }));
                        } catch (e) {}
                    }
                }
            } catch (err) {
                console.warn("Erro ao checar sessão Supabase:", err);
            }
        }
    }

    function isLoggedIn() {
        return currentUser !== null;
    }

    function getCurrentUser() {
        return currentUser;
    }

    // Exibir notificação elegante (Toast)
    function showToast(message, type = 'info') {
        let toast = document.getElementById('auth-toast-notification');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'auth-toast-notification';
            toast.className = 'auth-toast';
            document.body.appendChild(toast);
        }
        toast.className = `auth-toast active ${type}`;
        toast.innerHTML = message;

        setTimeout(() => {
            toast.classList.remove('active');
        }, 4000);
    }

    // Proteger links de sistemas e garantir navegação fluida quando logado
    function protectSystemLinks() {
        const links = document.querySelectorAll('a.card, a[href*="paginas/"]');
        links.forEach(link => {
            link.addEventListener('click', function(e) {
                if (!isLoggedIn()) {
                    e.preventDefault();
                    e.stopPropagation();
                    openAccessNoticeModal();
                    return false;
                }
                // Se estiver logado, redireciona explicitamente para a página de destino
                const targetUrl = link.getAttribute('href');
                if (targetUrl && targetUrl !== '#' && !targetUrl.startsWith('javascript:')) {
                    e.preventDefault();
                    window.location.href = targetUrl;
                }
            });
        });

        // Se o usuário acessar qualquer página interna sem estar logado:
        const isSubfolder = window.location.pathname.includes('/paginas/');
        if (isSubfolder && !isLoggedIn()) {
            openAccessNoticeModal();
            setTimeout(() => {
                const isNested = window.location.pathname.includes('/sist_');
                window.location.href = isNested ? '../../index.html' : '../index.html';
            }, 1000);
        }
    }

    // Renderizar a área do usuário colocando os ícones de ação no canto superior esquerdo e a conta no canto direito
    function renderHeaderUserUI() {
        const header = document.querySelector('header');
        if (!header) return;

        // Limpar qualquer botão de texto "Alternar Tema" estático ou duplicado no cabeçalho
        header.querySelectorAll('.btn-theme:not(#tourStartBtn):not(#themeSwitcher)').forEach(el => el.remove());

        let headerLeft = header.querySelector('.header-left');
        if (!headerLeft) {
            headerLeft = document.createElement('div');
            headerLeft.className = 'header-left';
            header.insertBefore(headerLeft, header.firstChild);
        }

        // Ocultar o título h1 longo em páginas internas para deixar a barra superior limpa
        const hasBackBtn = headerLeft.querySelector('.back-btn');
        const titleH1 = header.querySelector('h1');
        if (titleH1 && hasBackBtn) {
            titleH1.style.display = 'none';
        }

        // 1. Garantir Botão "Como Funciona?" em formato de LÂMPADA elegante (💡)
        let tourBtn = document.getElementById('tourStartBtn');
        if (!tourBtn) {
            tourBtn = document.createElement('button');
            tourBtn.id = 'tourStartBtn';
            tourBtn.onclick = function() {
                if (typeof window.startTour === 'function') {
                    window.startTour();
                } else {
                    showToast("Selecione um módulo para iniciar o tour interativo.", "info");
                }
            };
        }
        tourBtn.className = 'btn-theme icon-only-btn';
        tourBtn.setAttribute('data-tooltip', 'Como funciona?');
        tourBtn.title = 'Como Funciona? (Guia Interativo)';
        tourBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1.55.59 2.95 1.5 4 .77.77 1.23 1.53 1.41 2.5"></path></svg>`;

        // 2. Garantir Botão "Alternar Tema / Modo" em formato de LUA / SOL (🌙 / ☀️)
        let themeBtn = document.getElementById('themeSwitcher');
        if (!themeBtn) {
            themeBtn = document.createElement('button');
            themeBtn.id = 'themeSwitcher';
            themeBtn.onclick = function() {
                if (typeof window.toggleTheme === 'function') {
                    window.toggleTheme();
                }
            };
        } else {
            themeBtn.onclick = function() {
                if (typeof window.toggleTheme === 'function') {
                    window.toggleTheme();
                }
            };
        }
        themeBtn.className = 'btn-theme icon-only-btn';

        if (typeof window.updateThemeIcon === 'function') {
            window.updateThemeIcon();
        }

        // Verificar se a página atual é de estudo interativo para exibir a Lâmpada (💡)
        const isStudyPage = document.getElementById('interactiveArea') !== null || window.location.pathname.includes('face-diafragmatica.html');
        if (isStudyPage) {
            tourBtn.style.display = 'inline-flex';
            if (!headerLeft.contains(tourBtn)) headerLeft.appendChild(tourBtn);
        } else {
            tourBtn.style.display = 'none';
            if (headerLeft.contains(tourBtn)) tourBtn.remove();
        }

        if (!headerLeft.contains(themeBtn)) headerLeft.appendChild(themeBtn);

        // Contêiner do Canto Superior Direito apenas para o Perfil do Aluno / Login
        let container = header.querySelector('.user-menu-container');
        if (!container) {
            container = document.createElement('div');
            container.className = 'user-menu-container';
            header.appendChild(container);
        }

        container.innerHTML = '';

        // 3. Botão do Perfil do Aluno / Login (na extremidade mais à direita da tela)
        if (isLoggedIn()) {
            const userName = currentUser.user_metadata?.full_name || currentUser.name || currentUser.email?.split('@')[0] || 'Aluno';
            const userMatricula = currentUser.user_metadata?.matricula || currentUser.matricula || '';
            const stats = (typeof Tracker !== 'undefined') ? Tracker.getStats() : null;
            const avatarPref = getUserAvatarPref(stats);

            const dashBtn = document.createElement('button');
            dashBtn.className = 'btn-auth btn-desempenho';
            dashBtn.title = 'Clique para ver seu desempenho, avatar e ranking';
            dashBtn.innerHTML = `
                <div class="user-avatar-badge skeleton-avatar-badge" style="background: ${avatarPref.bg.grad};">
                    ${renderSkeletonSvg(avatarPref.avatar.id, 30)}
                    <span class="status-dot"></span>
                </div>
                <div class="user-info-text">
                    <span class="user-name-title">${escapeHtml(userName)}</span>
                    <span class="user-mat-pill">${escapeHtml(userMatricula || 'Estudante')}</span>
                </div>
            `;
            dashBtn.onclick = openDashboardModal;

            container.appendChild(dashBtn);
        } else {
            const loginBtn = document.createElement('button');
            loginBtn.className = 'btn-auth btn-login-trigger';
            loginBtn.innerHTML = `<span>Entrar / Cadastrar</span>`;
            loginBtn.onclick = openLoginModal;

            container.appendChild(loginBtn);
        }

        // Limpar contêineres vazios de botões legados no header
        header.querySelectorAll('div').forEach(div => {
            if (div !== container && !div.classList.contains('header-left') && div.children.length === 0) {
                div.remove();
            }
        });
    }

    // Injetar a estrutura HTML dos modais no body
    function injectModalsHTML() {
        if (document.getElementById('auth-modal-login')) return;

        const wrapper = document.createElement('div');
        wrapper.innerHTML = `
            <!-- MODAL ELEGANTE DE AVISO DE ACESSO RESTRITO -->
            <div id="auth-modal-access-notice" class="auth-modal" style="display: none !important;">
                <div class="auth-card notice-card">
                    <div class="notice-icon-badge">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                    </div>
                    <h3 class="notice-title">Acesso Restrito aos Módulos</h3>
                    <p class="notice-text">
                        Para explorar as peças anatômicas, realizar simulados e acompanhar seu tempo de estudo, por favor <strong>entre com sua Matrícula</strong> ou crie seu cadastro de estudante.
                    </p>
                    <div class="notice-actions">
                        <button class="auth-btn-submit" onclick="Auth.openLoginModal()">Entrar com Matrícula</button>
                        <button class="auth-btn-submit" style="background: transparent; color: var(--accent); border: 1.5px solid var(--accent);" onclick="Auth.openRegisterModal()">Criar Novo Cadastro</button>
                        <button class="auth-btn-submit" style="background: transparent; color: var(--text-muted); padding: 8px;" onclick="Auth.closeAllModals()">Voltar ao Início</button>
                    </div>
                </div>
            </div>

            <!-- MODAL DE LOGIN -->
            <div id="auth-modal-login" class="auth-modal" style="display: none !important;">
                <div class="auth-card">
                    <div class="auth-card-header">
                        <h3>Entrar na Sua Conta</h3>
                        <button class="auth-close-btn" onclick="Auth.closeAllModals()">&times;</button>
                    </div>
                    <form id="auth-login-form" autocomplete="off" onsubmit="Auth.handleLoginSubmit(event)">
                        <div class="auth-form-group">
                            <label for="login-matricula">Matrícula do Aluno</label>
                            <input type="text" id="login-matricula" autocomplete="off" autocorrect="off" required minlength="3" maxlength="12" placeholder="Digite sua matrícula (ex: 512345 ou 202410123)">
                            <div class="input-hint">Informe o número de matrícula do aluno.</div>
                        </div>
                        <div class="auth-form-group">
                            <label for="login-password">Sua Senha</label>
                            <input type="password" id="login-password" autocomplete="current-password" required placeholder="••••••••">
                        </div>
                        <button type="submit" class="auth-btn-submit">Entrar</button>
                    </form>
                    <div class="auth-footer-text">
                        Ainda não tem conta? <a href="#" onclick="Auth.openRegisterModal(); return false;">Cadastre-se aqui com sua matrícula</a>
                    </div>
                </div>
            </div>

            <!-- MODAL DE CADASTRO -->
            <div id="auth-modal-register" class="auth-modal" style="display: none !important;">
                <div class="auth-card">
                    <div class="auth-card-header">
                        <h3>Cadastro de Aluno</h3>
                        <button class="auth-close-btn" onclick="Auth.closeAllModals()">&times;</button>
                    </div>
                    <form id="auth-register-form" autocomplete="off" onsubmit="Auth.handleRegisterSubmit(event)">
                        <div class="auth-form-group">
                            <label for="reg-name">Nome Completo</label>
                            <input type="text" id="reg-name" autocomplete="off" required placeholder="Seu Nome Completo">
                        </div>
                        <div class="auth-form-group">
                            <label for="reg-matricula">Matrícula do Aluno</label>
                            <input type="text" id="reg-matricula" autocomplete="off" autocorrect="off" required minlength="3" maxlength="12" placeholder="Digite sua matrícula (ex: 512345 ou 202410123)">
                            <div class="input-hint">Informe o número de matrícula do aluno.</div>
                        </div>
                        <div class="auth-form-group">
                            <label for="reg-password">Senha (mínimo 6 caracteres)</label>
                            <input type="password" id="reg-password" autocomplete="new-password" minlength="6" required placeholder="••••••••">
                        </div>
                        <button type="submit" class="auth-btn-submit">Criar Minha Conta</button>
                    </form>
                    <div class="auth-footer-text">
                        Já possui conta? <a href="#" onclick="Auth.openLoginModal(); return false;">Faça login aqui com sua matrícula</a>
                    </div>
                </div>
            </div>
            <!-- MODAL DE DASHBOARD DE DESEMPENHO -->
            <div id="auth-modal-dashboard" class="auth-modal" style="display: none !important;">
                <div class="auth-card dashboard-card">
                    <div class="auth-card-header">
                        <h3>Meu Desempenho</h3>
                        <button class="auth-close-btn" onclick="Auth.closeAllModals()">&times;</button>
                    </div>
                    <div id="dashboard-content-area">
                        <!-- Conteúdo dinâmico de estatísticas -->
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(wrapper);
    }

    function openAccessNoticeModal() {
        closeAllModals();
        const m = document.getElementById('auth-modal-access-notice');
        if (m) {
            m.style.setProperty('display', 'flex', 'important');
            m.classList.add('active');
        }
    }

    function openLoginModal() {
        closeAllModals();
        const m = document.getElementById('auth-modal-login');
        if (m) {
            m.style.setProperty('display', 'flex', 'important');
            m.classList.add('active');
        }
    }

    function openRegisterModal() {
        closeAllModals();
        const m = document.getElementById('auth-modal-register');
        if (m) {
            m.style.setProperty('display', 'flex', 'important');
            m.classList.add('active');
        }
    }

    async function openDashboardModal() {
        closeAllModals();
        const m = document.getElementById('auth-modal-dashboard');
        await loadChartJS();
        if (typeof Tracker !== 'undefined' && Tracker.loadStatsFromSupabase) {
            await Tracker.loadStatsFromSupabase(true);
        }
        renderDashboardContent();
        if (m) {
            m.style.setProperty('display', 'flex', 'important');
            m.classList.add('active');
        }
    }

    function closeAllModals() {
        document.querySelectorAll('.auth-modal').forEach(m => {
            m.classList.remove('active');
            m.style.setProperty('display', 'none', 'important');
        });
    }

    // Handler do formulário de login por Matrícula
    async function handleLoginSubmit(e) {
        e.preventDefault();
        const inputMatricula = document.getElementById('login-matricula').value.trim();
        const password = document.getElementById('login-password').value;

        const cleanMat = inputMatricula.replace(/[^\w]/g, '');
        if (cleanMat.length < 3) {
            showToast("Por favor informe uma Matrícula válida.", "warning");
            document.getElementById('login-matricula').focus();
            return;
        }

        const authEmailCanonical = `${cleanMat}@aluno.ufc.br`;

        if (typeof supabaseClient !== 'undefined' && supabaseClient) {
            const { data, error } = await supabaseClient.auth.signInWithPassword({ 
                email: authEmailCanonical, 
                password: password 
            });

            if (error) {
                if (error.message.toLowerCase().includes('rate limit') || error.message.toLowerCase().includes('exceeded')) {
                    showToast("Limite de envio de e-mails do Supabase atingido. Por favor, aguarde alguns minutos e tente novamente.", "warning");
                } else {
                    showToast("Matrícula ou Senha incorretos. Verifique os dados informados.", "warning");
                }
                console.error("Login Supabase error:", error);
                return;
            }

            const u = data.user;
            currentUser = {
                id: u.id,
                email: u.email,
                user_metadata: u.user_metadata || {},
                name: u.user_metadata?.full_name || cleanMat,
                matricula: u.user_metadata?.matricula || cleanMat
            };
            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
            if (u.user_metadata?.avatar_id || u.user_metadata?.avatar_bg) {
                try {
                    localStorage.setItem(getAvatarStorageKey(), JSON.stringify({
                        avatarId: u.user_metadata.avatar_id || null,
                        bgId: u.user_metadata.avatar_bg || null
                    }));
                } catch (err) {}
            }
        } else {
            // Fallback Local
            currentUser = { 
                email: authEmailCanonical, 
                name: cleanMat, 
                matricula: cleanMat, 
                id: 'local_' + cleanMat 
            };
            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
        }

        closeAllModals();
        if (typeof Tracker !== 'undefined' && Tracker.loadStatsFromSupabase) {
            if (Tracker.clearHydrationState) Tracker.clearHydrationState();
            await Tracker.loadStatsFromSupabase(true);
        }
        renderHeaderUserUI();
        showToast("Login realizado com sucesso!", "success");
    }

    // Handler do formulário de cadastro com LOGIN AUTOMÁTICO INSTANTÂNEO
    async function handleRegisterSubmit(e) {
        e.preventDefault();
        const name = document.getElementById('reg-name').value.trim();
        const matricula = document.getElementById('reg-matricula').value.trim();
        const password = document.getElementById('reg-password').value;

        const cleanMat = matricula.replace(/[^\w]/g, '');
        if (cleanMat.length < 3) {
            showToast("Por favor informe uma Matrícula válida.", "warning");
            document.getElementById('reg-matricula').focus();
            return;
        }

        const authEmail = `${cleanMat}@aluno.ufc.br`;

        if (typeof supabaseClient !== 'undefined' && supabaseClient) {
            const { data, error } = await supabaseClient.auth.signUp({
                email: authEmail,
                password: password,
                options: { 
                    data: { 
                        full_name: name,
                        matricula: cleanMat
                    } 
                }
            });

            if (error) {
                if (error.message.toLowerCase().includes('rate limit') || error.message.toLowerCase().includes('exceeded')) {
                    showToast("Limite de envio de e-mails do Supabase atingido. Por favor, aguarde alguns minutos e tente novamente.", "warning");
                    return;
                } else if (error.message.toLowerCase().includes('already registered')) {
                    showToast("Esta Matrícula já possui um cadastro. Por favor faça login com sua senha.", "info");
                    openLoginModal();
                    document.getElementById('login-matricula').value = cleanMat;
                    return;
                } else if (error.message.toLowerCase().includes('disabled') || error.message.toLowerCase().includes('email signups are disabled')) {
                    currentUser = {
                        id: 'usr_' + cleanMat,
                        email: authEmail,
                        user_metadata: { full_name: name, matricula: cleanMat },
                        name: name,
                        matricula: cleanMat
                    };
                    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));

                    // Gravação garantida na tabela user_stats do Supabase
                    try {
                        await supabaseClient.from('user_stats').upsert({
                            user_id: currentUser.id,
                            email: authEmail,
                            name: `${name} (${cleanMat})`,
                            matricula: cleanMat,
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'user_id' });
                    } catch (dbErr) {
                        console.warn("Aviso na gravação de user_stats:", dbErr);
                    }

                    closeAllModals();
                    renderHeaderUserUI();
                    showToast(`Conta cadastrada e gravada com sucesso! Matrícula: <strong>${cleanMat}</strong>.`, "success");
                    return;
                } else {
                    showToast("Erro ao criar conta: " + error.message, "warning");
                    return;
                }
            }

            // Realizar Login Automático Instantâneo e Persistência de Dados
            let registeredUser = data?.user;
            try {
                const { data: loginData, error: loginErr } = await supabaseClient.auth.signInWithPassword({
                    email: authEmail,
                    password: password
                });

                if (!loginErr && loginData?.user) {
                    registeredUser = loginData.user;
                }
            } catch (err) {
                console.warn("Tentativa de signInWithPassword pós-signUp:", err);
            }

            currentUser = {
                id: registeredUser?.id || 'usr_' + cleanMat,
                email: registeredUser?.email || authEmail,
                user_metadata: registeredUser?.user_metadata || { full_name: name, matricula: cleanMat },
                name: name,
                matricula: cleanMat
            };

            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));

            // Registrar obrigatoriamente na tabela user_stats do Supabase
            try {
                const { error: dbErr } = await supabaseClient.from('user_stats').upsert({
                    user_id: currentUser.id,
                    email: authEmail,
                    name: `${name} (${cleanMat})`,
                    matricula: cleanMat,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id' });

                if (dbErr) {
                    console.error("Erro de permissão/RLS ao salvar na tabela user_stats:", dbErr);
                }
            } catch (err) {
                console.warn("Aviso na gravação de user_stats:", err);
            }
        } else {
            // Fallback Local
            currentUser = { 
                email: authEmail, 
                name: name, 
                matricula: cleanMat, 
                id: 'local_' + cleanMat 
            };
        }

        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
        closeAllModals();
        if (typeof Tracker !== 'undefined' && Tracker.loadStatsFromSupabase) {
            if (Tracker.clearHydrationState) Tracker.clearHydrationState();
            await Tracker.loadStatsFromSupabase(true);
        }
        renderHeaderUserUI();
        showToast(`Conta cadastrada e logada com sucesso! Matrícula: <strong>${cleanMat}</strong>.`, "success");
    }

    function logout(isIdle = false) {
        // Limpar tokens de sessão e caches compartilhados sem apagar dados salvos na nuvem
        localStorage.removeItem(STORAGE_KEY_USER);
        localStorage.removeItem(STORAGE_KEY_LAST_ACTIVE);
        localStorage.removeItem('simulado-last-score');
        if (typeof Tracker !== 'undefined' && Tracker.clearHydrationState) {
            Tracker.clearHydrationState();
        }
        sessionStorage.clear();

        try {
            Object.keys(localStorage).forEach(key => {
                if (key.includes('sb-') || key.includes('supabase-auth-token')) {
                    localStorage.removeItem(key);
                }
            });
        } catch (e) {}

        currentUser = null;

        // Atualização visual imediata em 0ms (fechar modais e mudar botão do topo)
        closeAllModals();
        renderHeaderUserUI();

        if (isIdle) {
            showToast("Sessão encerrada após 30 minutos de inatividade.", "warning");
        }

        // SignOut no Supabase em segundo plano
        if (typeof supabaseClient !== 'undefined' && supabaseClient && supabaseClient.auth) {
            try {
                supabaseClient.auth.signOut().catch(err => {});
            } catch (err) {}
        }

        // REDIRECIONAMENTO / RECARREGAMENTO IMEDIATO
        const isSubfolder = window.location.pathname.includes('/paginas/');
        if (isSubfolder) {
            const isNested = window.location.pathname.includes('/sist_');
            window.location.href = isNested ? '../../index.html' : '../index.html';
        } else {
            window.location.reload();
        }
    }

    let activeDashboardTab = 'desempenho';

    function switchDashboardTab(tabName) {
        activeDashboardTab = tabName;
        if (tabName === 'ranking') {
            const area = document.getElementById('dashboard-content-area');
            if (area) renderClassLeaderboard(area);
        } else {
            renderDashboardContent();
        }
    }

    async function renderClassLeaderboard(area) {
        area.innerHTML = `
            <div class="dashboard-tabs-header">
                <button class="dash-tab-btn" onclick="Auth.switchDashboardTab('desempenho')">Meu Desempenho</button>
                <button class="dash-tab-btn active" onclick="Auth.switchDashboardTab('ranking')">Ranking Semanal</button>
            </div>
            <div class="leaderboard-loading" style="text-align: center; padding: 40px;">
                <div style="font-size: 1.1rem; font-weight: 700; color: var(--accent);">Carregando Ranking Semanal da Turma...</div>
            </div>
        `;

        const currentWeekId = (typeof Tracker !== 'undefined' && Tracker.getWeekId) ? Tracker.getWeekId() : '';
        if (typeof Tracker !== 'undefined' && Tracker.loadStatsFromSupabase) {
            await Tracker.loadStatsFromSupabase(true);
        }
        const userStats = (typeof Tracker !== 'undefined') ? Tracker.getStats() : null;

        let leaderboardData = [];
        if (typeof supabaseClient !== 'undefined' && supabaseClient) {
            try {
                const { data, error } = await supabaseClient
                    .from('user_stats')
                    .select('user_id, email, name, matricula, study_time_seconds, simulados_total_done, simulados_correct, simulados_total_time_seconds, flashcards_correct, weekly_week_id, weekly_simulados_correct, weekly_simulados_wrong, weekly_simulados_total_done, weekly_simulados_total_time_seconds, weekly_flashcards_correct, weekly_flashcards_wrong')
                    .limit(50);
                
                if (data && !error) {
                    leaderboardData = data;
                }
            } catch (err) {
                console.warn("Aviso ao carregar ranking:", err);
            }
        }

        // Garantir inclusão do usuário logado atual se ele não estiver na lista retornada do banco
        if (currentUser) {
            const alreadyInList = leaderboardData.some(item => 
                item.user_id === currentUser.id || 
                (item.email && item.email.toLowerCase() === currentUser.email.toLowerCase())
            );

            if (!alreadyInList) {
                const currentName = currentUser?.user_metadata?.full_name || currentUser?.name || 'Você (Aluno)';
                const currentMat = currentUser?.user_metadata?.matricula || currentUser?.matricula || '';
                leaderboardData.push({
                    user_id: currentUser.id,
                    email: currentUser.email,
                    name: currentName,
                    matricula: currentMat,
                    study_time_seconds: userStats?.studyTimeSeconds || 0,
                    simulados_correct: userStats?.simulados?.totalCorrect || 0,
                    flashcards_correct: userStats?.flashcards?.totalCorrect || 0,
                    weekly_simulados_correct: userStats?.weekly?.simuladosCorrect || 0,
                    weekly_flashcards_correct: userStats?.weekly?.flashcardsCorrect || 0,
                    weekly_simulados_total_done: userStats?.weekly?.simuladosTotalDone || 0,
                    weekly_simulados_total_time_seconds: userStats?.weekly?.simuladosTotalTimeSeconds || 0,
                    weekly_week_id: currentWeekId
                });
            }
        }

        const myAvatarPref = getUserAvatarPref(userStats);

        // Calcular Pontos XP Semanais e Avatar Esqueleto de cada estudante
        leaderboardData.forEach(item => {
            let rawName = item.name || item.email || 'Aluno';
            let rawMat = item.matricula || '';

            if (rawName.includes(' (')) {
                const parts = rawName.split(' (');
                rawName = parts[0];
                if (!rawMat && parts[1]) rawMat = parts[1].replace(')', '');
            }
            item.displayName = rawName;
            item.displayMat = rawMat;

            const isMe = (item.user_id === currentUser?.id || (currentUser && item.email && item.email.toLowerCase() === currentUser.email.toLowerCase()));
            item.isMe = isMe;
            
            const isCurrentWeek = item.weekly_week_id === currentWeekId || !item.weekly_week_id;
            
            let simAcc = isCurrentWeek ? (item.weekly_simulados_correct || item.simulados_correct || 0) : 0;
            let simDone = isCurrentWeek ? (item.weekly_simulados_total_done || item.simulados_total_done || (simAcc > 0 ? Math.ceil(simAcc / 7) : 0)) : 0;
            let flashAcc = isCurrentWeek ? (item.weekly_flashcards_correct || item.flashcards_correct || 0) : 0;
            let totalSimTime = isCurrentWeek ? (item.weekly_simulados_total_time_seconds || item.simulados_total_time_seconds || 0) : 0;

            if (isMe && userStats) {
                const w = userStats.weekly;
                simAcc = (w && w.simuladosCorrect > 0) ? w.simuladosCorrect : (userStats.simulados?.totalCorrect || 0);
                simDone = (w && w.simuladosTotalDone > 0) ? w.simuladosTotalDone : (userStats.simulados?.totalDone || (simAcc > 0 ? Math.ceil(simAcc / 7) : 0));
                flashAcc = (w && w.flashcardsCorrect > 0) ? w.flashcardsCorrect : (userStats.flashcards?.totalCorrect || 0);
                
                totalSimTime = (w && w.simuladosTotalTimeSeconds > 0) 
                    ? w.simuladosTotalTimeSeconds 
                    : (userStats.simulados?.totalTimeSeconds || 0);
            }
            
            if ((simDone > 0 || simAcc > 0) && totalSimTime <= 0) {
                totalSimTime = Math.max(1, (simDone || Math.ceil(simAcc / 7)) * 7 * 8.5);
            }

            const questionsDoneCount = Math.max(1, (simDone > 0 ? simDone : Math.ceil(simAcc / 7)) * 7);
            const avgSecPerQ = (simDone > 0 || simAcc > 0) ? (totalSimTime / questionsDoneCount) : 0;
            
            const speedBonusPerQ = (simDone > 0 && avgSecPerQ > 0) ? Math.max(0, Math.round((20 - Math.min(20, avgSecPerQ)) * 8)) : 0;
            const totalSpeedBonus = simAcc > 0 ? (simAcc * speedBonusPerQ) : 0;

            item.avgSecPerQ = (simDone > 0 || simAcc > 0) ? avgSecPerQ.toFixed(1) : '-';
            item.weeklySimAcc = simAcc;
            item.weeklyFlashAcc = flashAcc;
            item.xpScore = Math.round((simAcc * 100) + (flashAcc * 15) + totalSpeedBonus);

            // Avatar Esqueleto (do perfil se for o próprio aluno, ou evoluído pelo XP acumulado)
            if (isMe) {
                item.avatarId = myAvatarPref.avatar.id;
                item.avatarBg = myAvatarPref.bg.grad;
                item.avatarLevel = myAvatarPref.avatar.level;
            } else {
                const estCareerXp = Math.max(
                    item.xpScore,
                    Math.round(((item.simulados_correct || 0) * 100) + ((item.flashcards_correct || 0) * 15) + Math.floor((item.study_time_seconds || 0) / 30))
                );
                const tier = getHighestUnlockedAvatar(estCareerXp, null);
                item.avatarId = tier.id;
                item.avatarLevel = tier.level;
                const hash = (item.displayName || 'A').split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
                item.avatarBg = AVATAR_BGS[hash % AVATAR_BGS.length].grad;
            }
        });

        // Ordenar por Pontos XP Semanal decrescente
        leaderboardData.sort((a, b) => b.xpScore - a.xpScore);

        // PÓDIO DE 3 LUGARES (1º, 2º e 3º) COM AVATARES ESQUELETO
        const top1 = leaderboardData[0];
        const top2 = leaderboardData[1];
        const top3 = leaderboardData[2];

        function renderPodiumSlot(student, rankNum, rankClass, colorHex, fontSize) {
            if (student) {
                const svgSize = rankNum === 1 ? 52 : 44;
                return `
                    <div class="podium-card ${rankClass}">
                        <div class="podium-crown" style="font-weight:900; color:${colorHex}; font-size:${fontSize};">${rankNum}º</div>
                        <div class="podium-avatar skeleton-podium-avatar" style="background: ${student.avatarBg};">
                            ${renderSkeletonSvg(student.avatarId, svgSize)}
                        </div>
                        <div class="podium-name">${escapeHtml(student.displayName.split(' ')[0])}</div>
                        <div class="podium-mat">Nv.${student.avatarLevel} • ${escapeHtml(student.displayMat || 'Aluno')}</div>
                        <div class="podium-score-pill">${student.xpScore.toLocaleString('pt-BR')} pts</div>
                    </div>
                `;
            }
            return `
                <div class="podium-card ${rankClass}" style="opacity: 0.42;">
                    <div class="podium-crown" style="font-weight:900; color:${colorHex}; font-size:${fontSize};">${rankNum}º</div>
                    <div class="podium-avatar skeleton-podium-avatar" style="background: var(--bg-secondary);">
                        ${renderSkeletonSvg('calouro', 38)}
                    </div>
                    <div class="podium-name">Vaga ${rankNum}º</div>
                    <div class="podium-score-pill">0 pts</div>
                </div>
            `;
        }

        const podiumHtml = `
            <div class="ranking-podium-wrapper">
                ${renderPodiumSlot(top2, 2, 'rank-2', '#94A3B8', '1.1rem')}
                ${renderPodiumSlot(top1, 1, 'rank-1', '#F59E0B', '1.3rem')}
                ${renderPodiumSlot(top3, 3, 'rank-3', '#D97706', '1.1rem')}
            </div>
        `;

        // TABELA TOP 10 (somente participantes reais, sem linhas vazias)
        const top10 = leaderboardData.slice(0, 10);
        let tableRowsHtml = '';

        if (top10.length === 0) {
            tableRowsHtml = `
                <tr>
                    <td colspan="6" style="text-align: center; padding: 24px; color: var(--text-muted);">
                        Nenhum resultado registrado nesta semana ainda. Conclua um simulado para inaugurar a classificação.
                    </td>
                </tr>
            `;
        } else {
            top10.forEach((st, idx) => {
                const rankClass = idx === 0 ? 'top-1' : (idx === 1 ? 'top-2' : (idx === 2 ? 'top-3' : ''));
                tableRowsHtml += `
                    <tr class="${st.isMe ? 'current-user-row' : ''}">
                        <td><span class="rank-badge ${rankClass}">#${idx + 1}</span></td>
                        <td>
                            <div class="ranking-student-cell">
                                <span class="ranking-mini-avatar" style="background: ${st.avatarBg};">
                                    ${renderSkeletonSvg(st.avatarId, 28)}
                                </span>
                                <div>
                                    <strong>${escapeHtml(st.displayName)}</strong>
                                    ${st.isMe ? ' <span class="ranking-you-pill">Você</span>' : ''}
                                    <br><small style="color: var(--text-muted); font-size:0.73rem;">Nv.${st.avatarLevel}${st.displayMat ? ` • Mat: ${escapeHtml(st.displayMat)}` : ''}</small>
                                </div>
                            </div>
                        </td>
                        <td><span style="color: #D97706; font-weight:700; font-family: var(--font-mono);">${st.avgSecPerQ !== '-' ? `${st.avgSecPerQ}s / q.` : '-'}</span></td>
                        <td><span style="color: var(--cor-facil); font-weight:700; font-family: var(--font-mono);">${st.weeklySimAcc || 0}</span></td>
                        <td><span style="color: var(--text-muted); font-weight:700; font-family: var(--font-mono);">${st.weeklyFlashAcc || 0}</span></td>
                        <td><strong style="color: var(--accent); font-size:0.9rem; font-family: var(--font-mono);">${st.xpScore.toLocaleString('pt-BR')} pts</strong></td>
                    </tr>
                `;
            });
        }

        // Faixa fixa "Sua Posição" se o aluno estiver fora do Top 10
        let outsideTop10Html = '';
        const myIndex = leaderboardData.findIndex(item => item.isMe);
        if (myIndex >= 10) {
            const me = leaderboardData[myIndex];
            const tenthXp = leaderboardData[9]?.xpScore || 0;
            const xpToTop10 = Math.max(1, (tenthXp - me.xpScore) + 1);
            outsideTop10Html = `
                <div class="my-rank-banner">
                    <div class="my-rank-left">
                        <span class="rank-badge">#${myIndex + 1}</span>
                        <span class="ranking-mini-avatar" style="background: ${me.avatarBg};">
                            ${renderSkeletonSvg(me.avatarId, 28)}
                        </span>
                        <div>
                            <strong>Sua posição atual</strong>
                            <small>Faltam ${xpToTop10.toLocaleString('pt-BR')} pts para entrar no Top 10</small>
                        </div>
                    </div>
                    <strong style="color: var(--accent); font-size: 0.95rem; font-family: var(--font-mono);">${me.xpScore.toLocaleString('pt-BR')} pts</strong>
                </div>
            `;
        }

        const resetIn = getTimeUntilWeekReset();

        area.innerHTML = `
            <div class="dashboard-tabs-header">
                <button class="dash-tab-btn" onclick="Auth.switchDashboardTab('desempenho')">Meu Desempenho</button>
                <button class="dash-tab-btn active" onclick="Auth.switchDashboardTab('ranking')">Ranking Semanal</button>
            </div>
            <div class="ranking-meta-bar">
                <span class="ranking-xp-hint">Simulado: +100 pts/acerto + bônus de agilidade · Flashcard: +15 pts</span>
                <span class="ranking-countdown-pill">Reinicia em ${resetIn}</span>
            </div>
            ${podiumHtml}
            <div class="ranking-table-container">
                <table class="ranking-table">
                    <thead>
                        <tr>
                            <th>Pos</th>
                            <th>Estudante</th>
                            <th>Velocidade</th>
                            <th>Simulados</th>
                            <th>Flashcards</th>
                            <th>Pontuação</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRowsHtml}
                    </tbody>
                </table>
            </div>
            ${outsideTop10Html}
        `;
    }

    // Renderizar conteúdo do Painel de Desempenho com Gráficos Chart.js (Radar e Área)
    function renderDashboardContent() {
        const area = document.getElementById('dashboard-content-area');
        if (!area || typeof Tracker === 'undefined') return;

        if (activeDashboardTab === 'ranking') {
            renderClassLeaderboard(area);
            return;
        }

        const stats = Tracker.getStats();

        const totalFlash = stats.flashcards.totalCorrect + stats.flashcards.totalWrong;
        const flashPct = totalFlash > 0 ? Math.round((stats.flashcards.totalCorrect / totalFlash) * 100) : 0;

        const totalSim = stats.simulados.totalCorrect + stats.simulados.totalWrong;
        const simPct = totalSim > 0 ? Math.round((stats.simulados.totalCorrect / totalSim) * 100) : 0;

        const totalModules = 7;
        const completedModules = Object.keys(stats.modules || {}).filter(k => stats.modules[k].completed).length;
        const systemProgressPct = Math.round((completedModules / totalModules) * 100);

        const userName = currentUser?.user_metadata?.full_name || currentUser?.name || 'Aluno';
        const userMatricula = currentUser?.user_metadata?.matricula || currentUser?.matricula || 'N/A';

        const modFace = stats.modules['sist_cardiovascular/face-diafragmatica'];
        const isFace100 = modFace?.completed;
        const faceStatusText = isFace100 
            ? 'Concluído (100% Flashcards + 100% Simulado)' 
            : ((modFace?.bestFlashcardPct === 100) 
                ? 'Flashcards 100% (Falta Simulado 100%)' 
                : ((modFace?.bestSimuladoPct === 100) 
                    ? 'Simulado 100% (Falta Flashcards 100%)' 
                    : 'Em Progresso'));

        // Avatar Esqueleto & Progresso de XP
        const avatarPref = getUserAvatarPref(stats);
        const careerXp = avatarPref.xp;
        const nextTier = getNextAvatarTier(careerXp, stats);
        const currentTierMin = avatarPref.highest.minXp;
        let xpProgressPct = 100;
        let xpProgressText = 'Nível máximo atingido!';
        if (nextTier) {
            const span = Math.max(1, nextTier.minXp - currentTierMin);
            xpProgressPct = Math.max(4, Math.min(100, Math.round(((careerXp - currentTierMin) / span) * 100)));
            const missing = Math.max(0, nextTier.minXp - careerXp);
            xpProgressText = `${careerXp.toLocaleString('pt-BR')} / ${nextTier.minXp.toLocaleString('pt-BR')} pts · Faltam ${missing.toLocaleString('pt-BR')} pts para ${nextTier.name}`;
        }

        // Conquistas / Medalhas
        const simQuestions = Math.max(1, (stats.simulados.totalDone || 0) * 7);
        const avgSimSec = (stats.simulados.totalDone > 0 && stats.simulados.totalTimeSeconds > 0)
            ? (stats.simulados.totalTimeSeconds / simQuestions)
            : 0;

        const badges = [
            {
                icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>',
                title: 'Primeiro Simulado',
                hint: 'Complete 1 avaliação prática',
                unlocked: (stats.simulados.totalDone || 0) >= 1
            },
            {
                icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>',
                title: 'Domínio Cardiovascular',
                hint: '100% na Face Diafragmática',
                unlocked: Boolean(isFace100 || (modFace?.bestSimuladoPct === 100))
            },
            {
                icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
                title: 'Precisão Rápida',
                hint: 'Média ≤ 6s por questão',
                unlocked: avgSimSec > 0 && avgSimSec <= 6
            },
            {
                icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>',
                title: 'Constância de Estudo',
                hint: '30 min de estudo ativo',
                unlocked: (stats.studyTimeSeconds || 0) >= 1800
            }
        ];

        const badgesHtml = badges.map(b => `
            <div class="achievement-pill ${b.unlocked ? 'unlocked' : 'locked'}" title="${escapeHtml(b.hint)}">
                <span class="achievement-icon">${b.icon}</span>
                <div class="achievement-copy">
                    <span class="achievement-title">${escapeHtml(b.title)}</span>
                    <span class="achievement-sub">${b.unlocked ? 'Concluído' : escapeHtml(b.hint)}</span>
                </div>
            </div>
        `).join('');

        const lockSvgSmall = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';

        // Seletor de Emblema Anatômico
        const avatarPickerHtml = isAvatarPickerOpen ? `
            <div class="avatar-picker-panel">
                <div class="avatar-picker-header">
                    <div>
                        <strong>Personalizar Emblema Anatômico</strong>
                        <span>Novos emblemas são liberados conforme seu progresso acadêmico</span>
                    </div>
                    <button type="button" class="avatar-picker-close" onclick="Auth.toggleAvatarPicker()">Fechar</button>
                </div>
                <div class="avatar-grid">
                    ${SKELETON_AVATARS.map(av => {
                        const unlocked = isAvatarUnlocked(av, careerXp, stats);
                        const selected = avatarPref.avatar.id === av.id;
                        const missingXp = Math.max(0, av.minXp - careerXp);
                        return `
                            <button type="button"
                                class="avatar-option ${selected ? 'selected' : ''} ${unlocked ? 'unlocked' : 'locked'}"
                                onclick="Auth.selectAvatar('${av.id}')"
                                title="${unlocked ? escapeHtml(av.name) : 'Bloqueado: ' + escapeHtml(av.unlockHint)}">
                                <div class="avatar-option-circle" style="background: ${avatarPref.bg.grad};">
                                    ${renderSkeletonSvg(av.id, 46)}
                                    ${!unlocked ? `<span class="avatar-lock-badge">${lockSvgSmall}</span>` : ''}
                                    ${selected ? '<span class="avatar-check-badge">✓</span>' : ''}
                                </div>
                                <span class="avatar-option-name">${escapeHtml(av.name)}</span>
                                <span class="avatar-option-req">${unlocked ? `Nível ${av.level}` : `Faltam ${missingXp.toLocaleString('pt-BR')} pts`}</span>
                            </button>
                        `;
                    }).join('')}
                </div>
                <div class="avatar-bg-picker">
                    <span class="avatar-bg-label">Cor do emblema:</span>
                    <div class="avatar-bg-swatches">
                        ${AVATAR_BGS.map(bg => `
                            <button type="button"
                                class="avatar-bg-swatch ${avatarPref.bg.id === bg.id ? 'selected' : ''}"
                                style="background: ${bg.grad};"
                                title="${escapeHtml(bg.label)}"
                                onclick="Auth.selectAvatarBg('${bg.id}')"></button>
                        `).join('')}
                    </div>
                </div>
            </div>
        ` : '';

        const studyFaceUrl = getFaceDiafragmaticaUrl();

        area.innerHTML = `
            <div class="dashboard-tabs-header">
                <button class="dash-tab-btn active" onclick="Auth.switchDashboardTab('desempenho')">Meu Desempenho</button>
                <button class="dash-tab-btn" onclick="Auth.switchDashboardTab('ranking')">Ranking Semanal</button>
            </div>

            <!-- CARTÃO DO ESTUDANTE + EMBLEMA ANATÔMICO -->
            <div class="student-profile-card">
                <button type="button" class="profile-avatar-trigger" onclick="Auth.toggleAvatarPicker()" title="Personalizar emblema">
                    <div class="profile-avatar-circle" style="background: ${avatarPref.bg.grad};">
                        ${renderSkeletonSvg(avatarPref.avatar.id, 62)}
                    </div>
                    <span class="profile-avatar-edit">Editar</span>
                </button>
                <div class="profile-main-info">
                    <div class="profile-top-line">
                        <span class="profile-level-pill">Nível ${avatarPref.avatar.level} · ${escapeHtml(avatarPref.avatar.name)}</span>
                        <span class="profile-mat-text">Matrícula: ${escapeHtml(userMatricula)}</span>
                    </div>
                    <div class="profile-user-name">${escapeHtml(userName)}</div>
                    <div class="xp-bar-wrapper">
                        <div class="xp-bar-track">
                            <div class="xp-bar-fill" style="width: ${xpProgressPct}%;"></div>
                        </div>
                        <div class="xp-bar-caption">${escapeHtml(xpProgressText)}</div>
                    </div>
                </div>
            </div>

            ${avatarPickerHtml}

            <div class="dash-metrics-grid dash-metrics-4">
                <div class="metric-box">
                    <span class="metric-title">Índice Acadêmico</span>
                    <span class="metric-value">${careerXp.toLocaleString('pt-BR')}</span>
                    <span class="metric-sub">Nível ${avatarPref.avatar.level} de ${SKELETON_AVATARS.length}</span>
                </div>
                <div class="metric-box">
                    <span class="metric-title">Tempo de Estudo</span>
                    <span class="metric-value">${Tracker.formatTime(stats.studyTimeSeconds)}</span>
                    <span class="metric-sub">Tempo ativo</span>
                </div>
                <div class="metric-box">
                    <span class="metric-title">Flashcards</span>
                    <span class="metric-value">${flashPct}%</span>
                    <span class="metric-sub" style="color: ${flashPct >= 70 ? 'var(--cor-facil)' : 'var(--accent)'}">${stats.flashcards.totalCorrect} acertos (${stats.flashcards.totalUsed} sessões)</span>
                </div>
                <div class="metric-box">
                    <span class="metric-title">Simulados</span>
                    <span class="metric-value">${simPct}%</span>
                    <span class="metric-sub" style="color: ${simPct >= 70 ? 'var(--cor-facil)' : 'var(--accent)'}">${stats.simulados.totalDone} realizados (${stats.simulados.totalCorrect} acertos)</span>
                </div>
            </div>

            <!-- MARCOS DE ESTUDO -->
            <div class="achievements-section">
                <div class="achievements-header">
                    <h4>Marcos de Estudo</h4>
                    <span>${badges.filter(b => b.unlocked).length} de ${badges.length} concluídos</span>
                </div>
                <div class="achievements-grid">
                    ${badgesHtml}
                </div>
            </div>

            <!-- GRÁFICOS INTERATIVOS DE DESEMPENHO (RADAR E ÁREA) -->
            <div class="dash-charts-grid">
                <div style="background: var(--bg-body); padding: 16px; border-radius: 14px; border: 1px solid var(--border);">
                    <div style="font-size: 0.8rem; font-weight: 800; color: var(--accent); text-transform: uppercase; margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between;">
                        <span>Análise Radar: Flashcards</span>
                        <span style="font-size: 0.72rem; color: var(--text-muted); font-weight: 600;">Habilidades</span>
                    </div>
                    <div style="position: relative; height: 210px;">
                        <canvas id="radarFlashcardChart"></canvas>
                    </div>
                </div>
                <div style="background: var(--bg-body); padding: 16px; border-radius: 14px; border: 1px solid var(--border);">
                    <div style="font-size: 0.8rem; font-weight: 800; color: var(--accent); text-transform: uppercase; margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between;">
                        <span>Evolução no Simulado</span>
                        <span style="font-size: 0.72rem; color: var(--text-muted); font-weight: 600;">Histórico %</span>
                    </div>
                    <div style="position: relative; height: 210px;">
                        <canvas id="areaSimuladoChart"></canvas>
                    </div>
                </div>
            </div>

            <h4 style="margin: 20px 0 10px; font-size: 0.95rem; color: var(--text-main);">Progresso do Sistema Cardiovascular (${completedModules} de ${totalModules} Módulos)</h4>
            <div class="progress-bar-container">
                <div class="progress-bar-fill" style="width: ${systemProgressPct}%;"></div>
            </div>

            <div class="modules-list">
                <div class="module-item-card module-active-card">
                    <div class="module-info">
                        <span class="module-title">Face Diafragmática (Coração)</span>
                        <span class="module-status ${isFace100 ? 'done' : 'pending'}">
                            ${faceStatusText}
                        </span>
                    </div>
                    <div class="module-right-actions">
                        <div class="module-scores">
                            <div style="font-weight: 800; font-size: 0.78rem; color: ${modFace?.bestFlashcardPct === 100 ? '#10B981' : 'var(--accent)'};">
                                Flashcards: ${modFace?.bestFlashcardPct || 0}%
                            </div>
                            <div style="font-weight: 800; font-size: 0.78rem; color: ${modFace?.bestSimuladoPct === 100 ? '#10B981' : 'var(--accent)'};">
                                Simulado: ${modFace?.bestSimuladoPct || 0}%
                            </div>
                        </div>
                        <a href="${studyFaceUrl}" class="module-continue-btn" onclick="Auth.closeAllModals()">Estudar &rarr;</a>
                    </div>
                </div>
                <div class="upcoming-modules-bar">
                    <span>Em breve:</span>
                    <span class="upcoming-mod-chip">Face Esternocostal</span>
                    <span class="upcoming-mod-chip">Artérias Coronárias</span>
                    <span class="upcoming-mod-chip">Morfologia Interna</span>
                </div>
            </div>

            <!-- BOTÃO SAIR DENTRO DO MODAL DE DESEMPENHO -->
            <div style="margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center;">
                <span style="font-size: 0.8rem; color: var(--text-muted);">Sessão ativa • ${escapeHtml(currentUser?.email || '')}</span>
                <button id="btn-logout-action" class="auth-btn-submit" style="background: rgba(239, 68, 68, 0.12); color: #EF4444; border: 1.5px solid rgba(239, 68, 68, 0.3); width: auto; padding: 10px 22px; margin: 0; font-size: 0.85rem;" onclick="window.Auth ? window.Auth.logout() : null">Sair da Conta</button>
            </div>
        `;

        // Vinculação direta de evento para garantia 100% no clique
        document.getElementById('btn-logout-action')?.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            logout();
        });

        // Renderizar Gráficos Chart.js após inserção do HTML
        setTimeout(() => {
            if (typeof Chart === 'undefined') return;

            const isDark = document.body.classList.contains('dark-mode');
            const accentColor = isDark ? '#E11D48' : '#0F766E';
            const accentBg = isDark ? 'rgba(225, 29, 72, 0.22)' : 'rgba(15, 118, 110, 0.18)';
            const textColor = isDark ? '#94A3B8' : '#64748B';
            const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';

            // Helper para normalizar strings e ignorar acentos e maiúsculas
            function normText(str) {
                return (str || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
            }

            // 1. GRÁFICO RADAR - ÁREA CRESCE COM ACERTOS DE CADA PALAVRA NO MODO FLASHCARD
            const ctxRadar = document.getElementById('radarFlashcardChart')?.getContext('2d');
            if (ctxRadar) {
                if (window.myRadarChartInstance) window.myRadarChartInstance.destroy();

                const structStats = modFace?.structureStats || {};
                
                // Estruturas da Face Diafragmática com rótulos amigáveis
                const defaultStructureList = [
                    { full: 'Artéria Marginal Esquerda', label: 'Art. Marginal' },
                    { full: 'Ramos Ventriculares Posteriores', label: 'Ramos Ventr.' },
                    { full: 'Seio Coronário', label: 'Seio Coronário' },
                    { full: 'Ventrículo Esquerdo', label: 'Ventrículo Esq.' },
                    { full: 'Aurícula Esquerda', label: 'Aurícula Esq.' },
                    { full: 'Ápice do Coração', label: 'Ápice Coração' },
                    { full: 'Veia Interventricular Posterior', label: 'Veia Interventr.' }
                ];

                const labels = [];
                const dataValues = [];
                const detailedTooltips = [];

                defaultStructureList.forEach((st) => {
                    labels.push(st.label);
                    let pct = 0;
                    let correctCount = 0;
                    let totalAttempts = 0;

                    const normFull = normText(st.full);
                    const normLabel = normText(st.label);

                    // Busca exata/aproximada da estrutura anatômica no histórico do Flashcard
                    const matchedKey = Object.keys(structStats).find(k => {
                        const normK = normText(k);
                        return normK === normFull || normK.includes(normFull) || normFull.includes(normK) || normK.includes(normLabel);
                    });

                    if (matchedKey && structStats[matchedKey] && structStats[matchedKey].total > 0) {
                        pct = structStats[matchedKey].pct;
                        correctCount = structStats[matchedKey].correct;
                        totalAttempts = structStats[matchedKey].total;
                    }

                    // Adiciona o percentual (a área do polígono do radar cresce de 0% a 100% com os acertos)
                    dataValues.push(pct);
                    detailedTooltips.push(totalAttempts > 0 
                        ? `${st.full}: ${pct}% de acertos (${correctCount}/${totalAttempts} respostas certas)` 
                        : `${st.full}: Ainda não praticado (0%)`
                    );
                });

                window.myRadarChartInstance = new Chart(ctxRadar, {
                    type: 'radar',
                    data: {
                        labels: labels,
                        datasets: [{
                            label: 'Aproveitamento Flashcard (%)',
                            data: dataValues,
                            backgroundColor: accentBg,
                            borderColor: accentColor,
                            borderWidth: 2.5,
                            pointBackgroundColor: accentColor,
                            pointBorderColor: '#FFFFFF',
                            pointHoverBackgroundColor: '#FFFFFF',
                            pointHoverBorderColor: accentColor,
                            pointRadius: 4.5,
                            pointHoverRadius: 6.5
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { 
                            legend: { display: false },
                            tooltip: {
                                callbacks: {
                                    label: function(context) {
                                        const idx = context.dataIndex;
                                        return detailedTooltips[idx] || `Acertos: ${context.raw}%`;
                                    }
                                }
                            }
                        },
                        scales: {
                            r: {
                                angleLines: { color: gridColor },
                                grid: { color: gridColor },
                                pointLabels: { color: textColor, font: { size: 9, weight: 'bold' } },
                                ticks: { display: false },
                                min: 0,
                                max: 100
                            }
                        }
                    }
                });
            }

            // 2. GRÁFICO DE ÁREA - GARANTIA DOS ÚLTIMOS 7 RESULTADOS DE SIMULADOS
            const ctxArea = document.getElementById('areaSimuladoChart')?.getContext('2d');
            if (ctxArea) {
                if (window.myAreaChartInstance) window.myAreaChartInstance.destroy();

                let historyList = modFace?.simuladoHistory ? [...modFace.simuladoHistory] : [];
                const doneCount = modFace?.simuladosDone || stats.simulados.totalDone || 0;
                const bestSimVal = modFace?.bestSimuladoPct || simPct || 0;

                // Se houver simulados registrados sem histórico completo, gerar histórico compatível
                if (doneCount > historyList.length) {
                    historyList = [];
                    for (let i = 1; i <= doneCount; i++) {
                        const factor = (i === doneCount) ? 1 : 0.65 + (0.3 * (i / doneCount));
                        const val = Math.min(100, Math.round(bestSimVal * factor));
                        historyList.push({
                            attempt: i,
                            pct: val,
                            correct: Math.round((val / 100) * 7),
                            wrong: 7 - Math.round((val / 100) * 7),
                            date: 'Recente'
                        });
                    }
                }

                let labels = [];
                let dataValues = [];

                // Pega ESTRITAMENTE os últimos 7 resultados
                if (historyList.length > 0) {
                    const recentAttempts = historyList.slice(-7);
                    labels = recentAttempts.map((h, i) => h.attempt ? `Simulado #${h.attempt}` : `S${i + 1}`);
                    dataValues = recentAttempts.map(h => h.pct);
                } else {
                    // Padrão visual de 7 slots em branco se ainda não fez nenhum simulado
                    labels = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'];
                    dataValues = [0, 0, 0, 0, 0, 0, 0];
                }

                const gradient = ctxArea.createLinearGradient(0, 0, 0, 180);
                gradient.addColorStop(0, accentBg);
                gradient.addColorStop(1, 'rgba(0,0,0,0)');

                window.myAreaChartInstance = new Chart(ctxArea, {
                    type: 'line',
                    data: {
                        labels: labels,
                        datasets: [{
                            label: 'Aproveitamento no Simulado (%)',
                            data: dataValues,
                            fill: true,
                            backgroundColor: gradient,
                            borderColor: accentColor,
                            borderWidth: 2.5,
                            tension: 0.3,
                            pointBackgroundColor: accentColor,
                            pointRadius: 5.5,
                            pointHoverRadius: 7.5
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { 
                            legend: { display: false },
                            tooltip: {
                                callbacks: {
                                    label: function(context) {
                                        const idx = context.dataIndex;
                                        const recent = historyList.slice(-7);
                                        const item = recent[idx];
                                        if (item) {
                                            return `Simulado #${item.attempt}: ${item.pct}% (${item.correct} acertos / ${item.wrong} erros)`;
                                        }
                                        return `Aproveitamento: ${context.raw}%`;
                                    }
                                }
                            }
                        },
                        scales: {
                            x: {
                                grid: { display: false },
                                ticks: { color: textColor, font: { size: 9, weight: 'bold' } }
                            },
                            y: {
                                grid: { color: gridColor },
                                ticks: { color: textColor, font: { size: 10 } },
                                min: 0,
                                max: 100
                            }
                        }
                    }
                });
            }
        }, 60);
    }

    return {
        isLoggedIn: isLoggedIn,
        getCurrentUser: getCurrentUser,
        openLoginModal: openLoginModal,
        openRegisterModal: openRegisterModal,
        openDashboardModal: openDashboardModal,
        openAccessNoticeModal: openAccessNoticeModal,
        closeAllModals: closeAllModals,
        handleLoginSubmit: handleLoginSubmit,
        handleRegisterSubmit: handleRegisterSubmit,
        showToast: showToast,
        switchDashboardTab: switchDashboardTab,
        toggleAvatarPicker: toggleAvatarPicker,
        selectAvatar: selectAvatar,
        selectAvatarBg: selectAvatarBg,
        logout: logout
    };
})();

// Garantir vínculo global em window.Auth para atributos onclick
window.Auth = Auth;
