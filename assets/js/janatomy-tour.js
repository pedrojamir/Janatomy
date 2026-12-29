// ==========================================
// JANATOMY HYBRID TOUR ENGINE
// - Mobile (<= 768px): 3-Slide Visual Swipeable Guide (zero layout bugs)
// - Desktop (> 768px): Driver.js SVG Cutout Spotlight Tour
// ==========================================

window.JanatomyTour = (function() {
    let activeDriver = null;
    let overlayEl = null;

    function isMobile() {
        return window.innerWidth <= 768;
    }

    function closeMobileGuide(storageKey, onFinish) {
        if (overlayEl) {
            overlayEl.classList.remove('open');
            const toRemove = overlayEl;
            overlayEl = null;
            setTimeout(() => toRemove.remove(), 260);
        }
        if (storageKey) localStorage.setItem(storageKey, 'true');
        if (typeof onFinish === 'function') onFinish();
    }

    function openMobileGuide(slides, options = {}) {
        if (overlayEl) {
            overlayEl.remove();
            overlayEl = null;
        }
        const storageKey = options.storageKey || '';
        const titleKicker = options.kicker || 'Guia Rápido · Janatomy';
        const doneLabel = options.doneLabel || 'Começar agora';
        let idx = 0;

        overlayEl = document.createElement('div');
        overlayEl.className = 'jguide-overlay';
        overlayEl.setAttribute('role', 'dialog');
        overlayEl.setAttribute('aria-modal', 'true');

        overlayEl.innerHTML = `
            <div class="jguide-sheet">
                <div class="jguide-handle"></div>
                <div class="jguide-top">
                    <span class="jguide-kicker">${titleKicker}</span>
                    <button type="button" class="jguide-close" aria-label="Fechar guia">&times;</button>
                </div>
                <div class="jguide-track-wrap">
                    <div class="jguide-track">
                        ${slides.map(s => `
                            <div class="jguide-slide">
                                <div class="jguide-visual">${s.visualHtml || ''}</div>
                                <h3>${s.title}</h3>
                                <p>${s.description}</p>
                            </div>
                        `).join('')}
                    </div>
                </div>
                <div class="jguide-dots">
                    ${slides.map((_, i) => `<button type="button" class="jguide-dot ${i === 0 ? 'active' : ''}" data-idx="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}
                </div>
                <div class="jguide-actions">
                    <button type="button" class="jguide-btn-ghost" id="jguide-prev-btn">Pular</button>
                    <button type="button" class="jguide-btn-primary" id="jguide-next-btn">Próximo &rarr;</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlayEl);
        requestAnimationFrame(() => overlayEl && overlayEl.classList.add('open'));

        const sheet = overlayEl.querySelector('.jguide-sheet');
        const track = overlayEl.querySelector('.jguide-track');
        const dots = Array.from(overlayEl.querySelectorAll('.jguide-dot'));
        const prevBtn = overlayEl.querySelector('#jguide-prev-btn');
        const nextBtn = overlayEl.querySelector('#jguide-next-btn');
        const closeBtn = overlayEl.querySelector('.jguide-close');

        function renderSlide() {
            track.style.transform = `translateX(-${idx * 100}%)`;
            dots.forEach((d, i) => d.classList.toggle('active', i === idx));
            prevBtn.textContent = idx === 0 ? 'Pular' : 'Voltar';
            nextBtn.innerHTML = idx === slides.length - 1 ? doneLabel : 'Próximo &rarr;';
        }

        closeBtn.addEventListener('click', () => closeMobileGuide(storageKey, options.onFinish));
        overlayEl.addEventListener('click', (e) => {
            if (e.target === overlayEl) closeMobileGuide(storageKey, options.onFinish);
        });

        prevBtn.addEventListener('click', () => {
            if (idx === 0) {
                closeMobileGuide(storageKey, options.onFinish);
            } else {
                idx--;
                renderSlide();
            }
        });

        nextBtn.addEventListener('click', () => {
            if (idx < slides.length - 1) {
                idx++;
                renderSlide();
            } else {
                closeMobileGuide(storageKey, options.onFinish);
            }
        });

        dots.forEach(d => {
            d.addEventListener('click', () => {
                idx = Number(d.dataset.idx);
                renderSlide();
            });
        });

        // Suporte a swipe horizontal com o dedo
        let startX = 0;
        let startY = 0;
        sheet.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) return;
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
        }, { passive: true });

        sheet.addEventListener('touchend', (e) => {
            if (!e.changedTouches.length) return;
            const dx = e.changedTouches[0].clientX - startX;
            const dy = e.changedTouches[0].clientY - startY;
            if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
                if (dx < 0 && idx < slides.length - 1) {
                    idx++;
                    renderSlide();
                } else if (dx > 0 && idx > 0) {
                    idx--;
                    renderSlide();
                }
            }
        }, { passive: true });

        const escHandler = (e) => {
            if (e.key === 'Escape' && overlayEl) {
                document.removeEventListener('keydown', escHandler);
                closeMobileGuide(storageKey, options.onFinish);
            }
        };
        document.addEventListener('keydown', escHandler);
        renderSlide();
    }

    function openDesktopDriver(steps, options = {}) {
        const storageKey = options.storageKey || '';
        const driverFactory = window.driver && window.driver.js && window.driver.js.driver;

        if (!driverFactory) {
            // Fallback elegante caso CDN esteja indisponível
            if (options.mobileSlides) {
                openMobileGuide(options.mobileSlides, options);
            }
            return;
        }

        if (activeDriver) {
            try { activeDriver.destroy(); } catch (_) {}
            activeDriver = null;
        }

        // Filtra passos cujos elementos existam (mantém passos sem element como modais centrais)
        const validSteps = steps.filter(s => !s.element || document.querySelector(s.element));

        activeDriver = driverFactory({
            showProgress: true,
            animate: true,
            smoothScroll: true,
            allowClose: true,
            overlayColor: '#0F172A',
            overlayOpacity: 0.72,
            stagePadding: 8,
            stageRadius: 12,
            popoverClass: 'janatomy-driver-popover',
            progressText: 'Etapa {{current}} de {{total}}',
            nextBtnText: 'Avançar',
            prevBtnText: 'Voltar',
            doneBtnText: 'Finalizar',
            steps: validSteps,
            onDestroyed: () => {
                if (storageKey) localStorage.setItem(storageKey, 'true');
                if (typeof options.onFinish === 'function') options.onFinish();
                activeDriver = null;
            }
        });

        activeDriver.drive();
    }

    function start(config) {
        if (isMobile()) {
            openMobileGuide(config.mobileSlides || [], config);
        } else {
            openDesktopDriver(config.desktopSteps || [], config);
        }
    }

    // Slides prontos reutilizáveis para páginas de Estudo
    const STUDY_MOBILE_SLIDES = [
        {
            title: 'Caixas Compactas na Peça',
            description: 'Toque na lista para ativar as caixas em <strong>Crítico</strong>, <strong>Razoável</strong> ou <strong>Domínio</strong>. Arraste qualquer caixa, ajuste com <strong>-A / +A</strong> ou toque em <strong>⤢ Ampliar</strong> para ver a peça de perto!',
            visualHtml: `
                <div class="jguide-modes-demo">
                    <div class="jguide-mode-row" style="border-left:4px solid #EF4444;"><span>Artéria Marginal Esq.</span><span style="background:rgba(239,68,68,0.14);color:#EF4444;">Crítico</span></div>
                    <div class="jguide-mode-row" style="border-left:4px solid #F59E0B;"><span>Seio Coronário</span><span style="background:rgba(245,158,11,0.16);color:#D97706;">Razoável</span></div>
                    <div class="jguide-mode-row" style="border-left:4px solid #10B981;"><span>Ventrículo Esquerdo</span><span style="background:rgba(16,185,129,0.15);color:#10B981;">Domínio</span></div>
                </div>
            `
        },
        {
            title: 'Flashcards 1-por-1 (Anki)',
            description: 'Toque em <strong>Flashcards</strong> na barra inferior. Uma estrutura pulsa por vez na foto: você pode <strong>digitar com correção inteligente</strong> ou <strong>virar a carta</strong> com uma mão só!',
            visualHtml: `
                <div class="jguide-card-demo">
                    <div class="jguide-card-demo-top"><span>CARTA 1 DE 7</span><span>⚡ +20 XP</span></div>
                    <div style="font-size:0.82rem;font-weight:800;color:var(--text-main);">Ventrículo Esquerdo</div>
                    <div class="jguide-card-demo-pills">
                        <span class="jguide-pill-mini err">Errei</span>
                        <span class="jguide-pill-mini mid">Quase</span>
                        <span class="jguide-pill-mini ok">Acertei</span>
                    </div>
                </div>
            `
        },
        {
            title: 'Clínica e Simulado na Base',
            description: 'Use a <strong>barra fixa na base da tela</strong> para alternar instantaneamente entre <strong>Estudo</strong>, <strong>Clínica</strong>, <strong>Flashcards</strong> e <strong>Simulado</strong>.',
            visualHtml: `
                <div class="jguide-modes-demo">
                    <div class="jguide-mode-row"><span>Prova Prática</span><span>20s · Discursiva</span></div>
                    <div class="jguide-mode-row"><span>Múltipla Escolha</span><span>15s · 4 Opções</span></div>
                    <div class="jguide-mode-row"><span>Treino Livre</span><span>Sem tempo</span></div>
                </div>
            `
        }
    ];

    const SIMULADO_MOBILE_SLIDES = [
        {
            title: 'Escolha seu Modo de Prova',
            description: 'Treine em <strong>Prova Prática (20s)</strong>, <strong>Múltipla Escolha</strong> (perfeito para o celular) ou <strong>Treino Livre</strong> sem pressão de tempo.',
            visualHtml: `
                <div class="jguide-modes-demo">
                    <div class="jguide-mode-row"><span>Prova Prática</span><span>20s · Discursiva</span></div>
                    <div class="jguide-mode-row"><span>Múltipla Escolha</span><span>15s · 4 Opções</span></div>
                    <div class="jguide-mode-row"><span>Treino Livre</span><span>Sem limite</span></div>
                </div>
            `
        },
        {
            title: 'Correção Inteligente',
            description: 'Na discursiva, acentos, maiúsculas e abreviações comuns (como <strong>A.</strong>, <strong>V.</strong>, <strong>VE</strong>) são aceitos automaticamente.',
            visualHtml: `
                <div class="jguide-card-demo">
                    <div class="jguide-card-demo-top"><span>EXEMPLO ACEITO</span><span>✓ Correto</span></div>
                    <div style="font-size:0.8rem;color:var(--text-muted);margin-bottom:4px;">Você digitou: <strong>a. marginal esquerda</strong></div>
                    <div style="font-size:0.82rem;font-weight:800;color:#10B981;">Artéria Marginal Esquerda ✓</div>
                </div>
            `
        },
        {
            title: 'Revisão e Refazer Erradas',
            description: 'Ao final, toque em qualquer item da revisão para piscar o ponto exato na peça e use <strong>Refazer apenas as erradas</strong> para fixar rápido!',
            visualHtml: `
                <div class="jguide-pins-demo">
                    <div class="jguide-pin-chip"><div class="jguide-pin-circle green">✓</div><span>Acerto</span></div>
                    <div class="jguide-pin-chip"><div class="jguide-pin-circle red">✗</div><span>Revisar</span></div>
                </div>
            `
        }
    ];

    return {
        start: start,
        isMobile: isMobile,
        STUDY_MOBILE_SLIDES: STUDY_MOBILE_SLIDES,
        SIMULADO_MOBILE_SLIDES: SIMULADO_MOBILE_SLIDES
    };
})();
