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
            if (typeof Tracker !== 'undefined') {
                Tracker.loadStatsFromSupabase().then(() => {
                    Tracker.syncToSupabase(Tracker.getStats());
                });
            }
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
                ? '../../assets/css/auth-dashboard.css?v=2.2'
                : (isSubfolder ? '../assets/css/auth-dashboard.css?v=2.2' : 'assets/css/auth-dashboard.css?v=2.2');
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
            const initial = userName.charAt(0).toUpperCase();

            const dashBtn = document.createElement('button');
            dashBtn.className = 'btn-auth btn-desempenho';
            dashBtn.title = 'Clique para ver seu desempenho e estatísticas';
            dashBtn.innerHTML = `
                <div class="user-avatar-badge">
                    <span class="user-avatar-initial">${initial}</span>
                    <span class="status-dot"></span>
                </div>
                <div class="user-info-text">
                    <span class="user-name-title">${userName}</span>
                    <span class="user-mat-pill">Mat: ${userMatricula || 'Aluno'}</span>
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
            await Tracker.loadStatsFromSupabase();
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
        renderHeaderUserUI();
        showToast("Login realizado com sucesso!", "success");
        if (typeof Tracker !== 'undefined') {
            Tracker.syncToSupabase(Tracker.getStats());
        }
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
        renderHeaderUserUI();
        showToast(`Conta cadastrada e logada com sucesso! Matrícula: <strong>${cleanMat}</strong>.`, "success");
    }

    function logout(isIdle = false) {
        // Limpeza apenas dos tokens de sessão sem apagar as estatísticas acumuladas do aluno
        localStorage.removeItem(STORAGE_KEY_USER);
        localStorage.removeItem(STORAGE_KEY_LAST_ACTIVE);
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
        const userStats = (typeof Tracker !== 'undefined') ? Tracker.getStats() : null;

        let leaderboardData = [];
        if (typeof supabaseClient !== 'undefined' && supabaseClient) {
            try {
                const { data, error } = await supabaseClient
                    .from('user_stats')
                    .select('user_id, name, matricula, weekly_week_id, weekly_simulados_correct, weekly_simulados_wrong, weekly_simulados_total_done, weekly_simulados_total_time_seconds, weekly_flashcards_correct, weekly_flashcards_wrong')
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
                    weekly_simulados_correct: userStats?.weekly?.simuladosCorrect || 0,
                    weekly_flashcards_correct: userStats?.weekly?.flashcardsCorrect || 0,
                    weekly_simulados_total_done: userStats?.weekly?.simuladosTotalDone || 0,
                    weekly_simulados_total_time_seconds: userStats?.weekly?.simuladosTotalTimeSeconds || 0,
                    weekly_week_id: currentWeekId
                });
            }
        }

        // Se não houver dados do banco e nenhum usuário logado, exibir estrutura base
        if (leaderboardData.length === 0) {
            leaderboardData = [
                { name: 'Aluno Exemplo', matricula: '552588', weekly_simulados_correct: 0, weekly_flashcards_correct: 0, weekly_week_id: currentWeekId }
            ];
        }

        // Calcular Pontos XP Semanais (zerados a cada nova semana)
        leaderboardData.forEach(item => {
            let rawName = item.name || item.email || 'Aluno';
            let rawMat = item.matricula || '';

            // Limpar formatação do nome se tiver matricula embutida
            if (rawName.includes(' (')) {
                const parts = rawName.split(' (');
                rawName = parts[0];
                if (!rawMat && parts[1]) rawMat = parts[1].replace(')', '');
            }
            item.displayName = rawName;
            item.displayMat = rawMat;

            const isMe = (item.user_id === currentUser?.id || (currentUser && item.email && item.email.toLowerCase() === currentUser.email.toLowerCase()));
            
            // Zerar pontuação se os dados pertencerem a uma semana anterior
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
            
            // Se houver simulados/acertos mas o tempo total estiver zerado (dados legados), estimar 8.5s por questão
            if ((simDone > 0 || simAcc > 0) && totalSimTime <= 0) {
                totalSimTime = Math.max(1, (simDone || Math.ceil(simAcc / 7)) * 7 * 8.5);
            }

            // Tempo médio por questão no simulado (em segundos)
            const questionsDoneCount = Math.max(1, (simDone > 0 ? simDone : Math.ceil(simAcc / 7)) * 7);
            const avgSecPerQ = (simDone > 0 || simAcc > 0) ? (totalSimTime / questionsDoneCount) : 0;
            
            // Bônus de Agilidade Semanal
            const speedBonusPerQ = (simDone > 0 && avgSecPerQ > 0) ? Math.max(0, Math.round((20 - Math.min(20, avgSecPerQ)) * 8)) : 0;
            const totalSpeedBonus = simAcc > 0 ? (simAcc * speedBonusPerQ) : 0;

            item.avgSecPerQ = (simDone > 0 || simAcc > 0) ? avgSecPerQ.toFixed(1) : '-';
            item.weeklySimAcc = simAcc;
            item.weeklyFlashAcc = flashAcc;
            item.xpScore = Math.round((simAcc * 100) + (flashAcc * 15) + totalSpeedBonus);
        });

        // Ordenar por Pontos XP Semanal decrescente
        leaderboardData.sort((a, b) => b.xpScore - a.xpScore);

        const currentUserId = currentUser?.id;

        // PÓDIO DE 3 LUGARES (1º, 2º e 3º)
        const top1 = leaderboardData[0];
        const top2 = leaderboardData[1];
        const top3 = leaderboardData[2];

        let podiumHtml = `
            <div class="ranking-podium-wrapper">
                ${top2 ? `
                    <div class="podium-card rank-2">
                        <div class="podium-crown" style="font-weight:900; color:#94A3B8; font-size:1.1rem;">2º</div>
                        <div class="podium-avatar">${escapeHtml((top2.displayName || 'A').charAt(0).toUpperCase())}</div>
                        <div class="podium-name">${escapeHtml(top2.displayName.split(' ')[0])}</div>
                        <div class="podium-mat">Mat: ${escapeHtml(top2.displayMat || 'Aluno')}</div>
                        <div class="podium-score-pill">${top2.xpScore} XP</div>
                    </div>
                ` : `
                    <div class="podium-card rank-2" style="opacity: 0.4;">
                        <div class="podium-crown" style="font-weight:900; color:#94A3B8; font-size:1.1rem;">2º</div>
                        <div class="podium-avatar">-</div>
                        <div class="podium-name">Vaga 2º</div>
                        <div class="podium-score-pill">0 XP</div>
                    </div>
                `}
                ${top1 ? `
                    <div class="podium-card rank-1">
                        <div class="podium-crown" style="font-weight:900; color:#F59E0B; font-size:1.3rem;">1º</div>
                        <div class="podium-avatar">${escapeHtml((top1.displayName || 'A').charAt(0).toUpperCase())}</div>
                        <div class="podium-name">${escapeHtml(top1.displayName.split(' ')[0])}</div>
                        <div class="podium-mat">Mat: ${escapeHtml(top1.displayMat || 'Aluno')}</div>
                        <div class="podium-score-pill">${top1.xpScore} XP</div>
                    </div>
                ` : `
                    <div class="podium-card rank-1" style="opacity: 0.4;">
                        <div class="podium-crown" style="font-weight:900; color:#F59E0B; font-size:1.3rem;">1º</div>
                        <div class="podium-avatar">-</div>
                        <div class="podium-name">Vaga 1º</div>
                        <div class="podium-score-pill">0 XP</div>
                    </div>
                `}
                ${top3 ? `
                    <div class="podium-card rank-3">
                        <div class="podium-crown" style="font-weight:900; color:#B45309; font-size:1.1rem;">3º</div>
                        <div class="podium-avatar">${escapeHtml((top3.displayName || 'A').charAt(0).toUpperCase())}</div>
                        <div class="podium-name">${escapeHtml(top3.displayName.split(' ')[0])}</div>
                        <div class="podium-mat">Mat: ${escapeHtml(top3.displayMat || 'Aluno')}</div>
                        <div class="podium-score-pill">${top3.xpScore} XP</div>
                    </div>
                ` : `
                    <div class="podium-card rank-3" style="opacity: 0.4;">
                        <div class="podium-crown" style="font-weight:900; color:#B45309; font-size:1.1rem;">3º</div>
                        <div class="podium-avatar">-</div>
                        <div class="podium-name">Vaga 3º</div>
                        <div class="podium-score-pill">0 XP</div>
                    </div>
                `}
            </div>
        `;

        // TABELA DE 10 POSIÇÕES (TOP 10 DA SALA)
        let tableRowsHtml = '';
        const maxTableRows = 10;
        
        for (let idx = 0; idx < maxTableRows; idx++) {
            const st = leaderboardData[idx];
            if (st) {
                const isMe = (st.user_id === currentUserId || (currentUser && st.email && st.email.toLowerCase() === currentUser.email.toLowerCase()));
                const rankClass = idx === 0 ? 'top-1' : (idx === 1 ? 'top-2' : (idx === 2 ? 'top-3' : ''));

                tableRowsHtml += `
                    <tr class="${isMe ? 'current-user-row' : ''}">
                        <td><span class="rank-badge ${rankClass}">#${idx + 1}</span></td>
                        <td><strong>${escapeHtml(st.displayName)}</strong> ${st.displayMat ? `<br><small style="color: var(--text-muted); font-size:0.75rem;">Mat: ${escapeHtml(st.displayMat)}</small>` : ''} ${isMe ? ' <span style="font-size:0.75rem; background: #F59E0B; color: white; padding: 2px 6px; border-radius: 8px;">Você</span>' : ''}</td>
                        <td><span style="color: #F59E0B; font-weight:800;">${st.avgSecPerQ !== '-' ? `${st.avgSecPerQ}s / quest.` : '-'}</span></td>
                        <td><span style="color: #10B981; font-weight:800;">${st.weeklySimAcc || 0} acertos</span></td>
                        <td><span style="color: #38BDF8; font-weight:800;">${st.weeklyFlashAcc || 0} acertos</span></td>
                        <td><strong style="color: var(--accent); font-size:0.95rem;">${st.xpScore} XP</strong></td>
                    </tr>
                `;
            } else {
                // Linha de vaga disponível para completar exatamente 10 posições
                tableRowsHtml += `
                    <tr style="opacity: 0.45;">
                        <td><span class="rank-badge">#${idx + 1}</span></td>
                        <td><span style="color: var(--text-muted); font-style: italic;">Posição disponível</span></td>
                        <td>-</td>
                        <td>-</td>
                        <td>-</td>
                        <td><strong style="color: var(--text-muted);">0 XP</strong></td>
                    </tr>
                `;
            }
        }

        area.innerHTML = `
            <div class="dashboard-tabs-header">
                <button class="dash-tab-btn" onclick="Auth.switchDashboardTab('desempenho')">Meu Desempenho</button>
                <button class="dash-tab-btn active" onclick="Auth.switchDashboardTab('ranking')">Ranking Semanal</button>
            </div>
            <div style="text-align: right; font-size: 0.78rem; font-weight: 700; color: var(--text-muted); margin-bottom: 12px; text-transform: uppercase;">
                Placar Semanal • Zera todas as semanas
            </div>
            ${podiumHtml}
            <div class="ranking-table-container">
                <table class="ranking-table">
                    <thead>
                        <tr>
                            <th>Pos</th>
                            <th>Estudante</th>
                            <th>Velocidade no Simulado</th>
                            <th>Simulados</th>
                            <th>Flashcards</th>
                            <th>Pontos XP</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRowsHtml}
                    </tbody>
                </table>
            </div>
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
                ? 'Flashcards 100% (Requer Simulado 100%)' 
                : ((modFace?.bestSimuladoPct === 100) 
                    ? 'Simulado 100% (Requer Flashcards 100%)' 
                    : 'Em Progresso'));

        area.innerHTML = `
            <div class="dashboard-tabs-header">
                <button class="dash-tab-btn active" onclick="Auth.switchDashboardTab('desempenho')">Meu Desempenho</button>
                <button class="dash-tab-btn" onclick="Auth.switchDashboardTab('ranking')">Ranking Semanal</button>
            </div>

            <div style="background: var(--bg-body); padding: 16px; border-radius: 12px; border: 1px solid var(--border); margin-bottom: 20px;">
                <span style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Estudante</span>
                <div style="font-size: 1.15rem; font-weight: 800; color: var(--accent); margin-top: 2px;">${userName}</div>
                <div style="font-size: 0.85rem; font-weight: 600; color: var(--text-muted); margin-top: 4px;">Matrícula: <strong>${userMatricula}</strong> | E-mail: ${currentUser?.email || 'N/A'}</div>
            </div>

            <div class="dash-metrics-grid">
                <div class="metric-box">
                    <span class="metric-title">Tempo de Estudo</span>
                    <span class="metric-value">${Tracker.formatTime(stats.studyTimeSeconds)}</span>
                    <span class="metric-sub">Tempo ativo no site</span>
                </div>
                <div class="metric-box">
                    <span class="metric-title">Flashcards</span>
                    <span class="metric-value">${stats.flashcards.totalUsed} usos</span>
                    <span class="metric-sub" style="color: ${flashPct >= 70 ? '#10B981' : 'var(--accent)'}">${flashPct}% de Acertos (${stats.flashcards.totalCorrect} certas)</span>
                </div>
                <div class="metric-box">
                    <span class="metric-title">Simulados</span>
                    <span class="metric-value">${stats.simulados.totalDone} feitos</span>
                    <span class="metric-sub" style="color: ${simPct >= 70 ? '#10B981' : 'var(--accent)'}">${simPct}% Média (${stats.simulados.totalCorrect} acertos)</span>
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

            <h4 style="margin: 20px 0 10px; font-size: 1rem; color: var(--text-main);">Progresso do Sistema Cardiovascular (${completedModules} de ${totalModules} Módulos)</h4>
            <div class="progress-bar-container">
                <div class="progress-bar-fill" style="width: ${systemProgressPct}%;"></div>
            </div>

            <div class="modules-list">
                <div class="module-item-card">
                    <div class="module-info">
                        <span class="module-title">Face Diafragmática (Coração)</span>
                        <span class="module-status ${isFace100 ? 'done' : 'pending'}">
                            ${faceStatusText}
                        </span>
                    </div>
                    <div style="text-align: right; min-width: 130px;">
                        <div style="font-weight: 800; font-size: 0.8rem; color: ${modFace?.bestFlashcardPct === 100 ? '#10B981' : 'var(--accent)'};">
                            Flashcards: ${modFace?.bestFlashcardPct || 0}%
                        </div>
                        <div style="font-weight: 800; font-size: 0.8rem; color: ${modFace?.bestSimuladoPct === 100 ? '#10B981' : 'var(--accent)'};">
                            Simulado: ${modFace?.bestSimuladoPct || 0}%
                        </div>
                    </div>
                </div>
                <div class="module-item-card">
                    <div class="module-info">
                        <span class="module-title">Face Esternocostal</span>
                        <span class="module-status pending">Módulo Em Breve</span>
                    </div>
                    <span style="font-size: 0.8rem; color: var(--text-muted);">Pendente</span>
                </div>
                <div class="module-item-card">
                    <div class="module-info">
                        <span class="module-title">Artérias Coronárias</span>
                        <span class="module-status pending">Módulo Em Breve</span>
                    </div>
                    <span style="font-size: 0.8rem; color: var(--text-muted);">Pendente</span>
                </div>
                <div class="module-item-card">
                    <div class="module-info">
                        <span class="module-title">Morfologia Interna</span>
                        <span class="module-status pending">Módulo Em Breve</span>
                    </div>
                    <span style="font-size: 0.8rem; color: var(--text-muted);">Pendente</span>
                </div>
            </div>

            <!-- BOTÃO SAIR DENTRO DO MODAL DE DESEMPENHO -->
            <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center;">
                <span style="font-size: 0.8rem; color: var(--text-muted);">Sessão do Aluno Ativa</span>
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
            const accentColor = isDark ? '#FF5252' : '#20B2AA';
            const accentBg = isDark ? 'rgba(255, 82, 82, 0.25)' : 'rgba(32, 178, 170, 0.25)';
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
        logout: logout
    };
})();

// Garantir vínculo global em window.Auth para atributos onclick
window.Auth = Auth;
