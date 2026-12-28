document.addEventListener('DOMContentLoaded', function() {
    // 1. Extrair os parâmetros da URL
    const urlParams = new URLSearchParams(window.location.search);
    let view = urlParams.get('view');
    if (!view) {
        view = 'sist_cardiovascular/face-diafragmatica';
    }

    // Chave de localStorage específica para esta vista
    const STORAGE_KEY_SCORE = 'simulado-last-score-' + view;

    // Elementos do DOM
    const mainImage = document.getElementById('mainImage');
    const interactiveArea = document.getElementById('interactiveArea');
    const dot = document.getElementById('dot-target');
    const input = document.getElementById('answer-input');
    const timerVal = document.getElementById('timer-val');
    const timerBox = document.getElementById('timer-box');
    const quizUI = document.getElementById('quiz-ui');
    const resultsUI = document.getElementById('results-ui');
    const pageTitle = document.getElementById('pageTitle');
    const backBtn = document.getElementById('backBtn');
    const studyBtn = document.getElementById('studyBtn');
    const totalQSpan = document.getElementById('total-q');
    const currentQSpan = document.getElementById('current-q');
    const btnSubmit = document.getElementById('btn-submit');
    const btnSkip = document.getElementById('btn-skip');

    // Variáveis de Estado do Simulado
    let CONFIG = null;
    let shuffled = [];
    let currentIdx = 0;
    let history = []; 
    let timer = null;
    let timeLeft = 20;
    let simuladoStartTime = 0;

    // --- CARREGAMENTO DADOS JSON ---
    fetch(`../data/${view}.json`)
        .then(response => {
            if (!response.ok) {
                throw new Error(`Não foi possível carregar as configurações do JSON para: data/${view}.json`);
            }
            return response.json();
        })
        .then(data => {
            CONFIG = data;
            buildSimulado();
        })
        .catch(error => {
            console.error('Erro ao inicializar simulado anatômico:', error);
            pageTitle.textContent = "Erro de Carregamento";
            alert("Erro ao carregar os dados anatômicos. Verifique se o arquivo JSON existe e está no formato correto.");
        });

    function buildSimulado() {
        simuladoStartTime = Date.now();
        // Ajusta caminhos das imagens se necessário
        let imagePath = CONFIG.imagePath;
        if (imagePath.startsWith('../../assets/')) {
            imagePath = imagePath.replace('../../assets/', '../assets/');
        }
        mainImage.src = imagePath;

        // Configurar títulos e botões de retorno ao Estudo
        document.title = `Simulado - ${CONFIG.viewTitle}`;
        pageTitle.textContent = `Simulado: ${CONFIG.viewTitle}`;
        backBtn.href = `estudo.html?view=${view}`;
        studyBtn.href = `estudo.html?view=${view}`;

        // Embaralhar estruturas
        shuffled = [...CONFIG.structures].sort(() => Math.random() - 0.5);
        totalQSpan.textContent = shuffled.length;

        // Registrar Eventos de Interação do Simulado
        btnSubmit.onclick = () => registerAnswer(false);
        btnSkip.onclick = () => {
            // "Pular / Desistir" volta direto para a página de estudos
            location.href = `estudo.html?view=${view}`;
        };
        // Desativar corretor, sugestões e autocapitalização no Simulado
        if (input) {
            input.setAttribute('spellcheck', 'false');
            input.setAttribute('autocorrect', 'off');
            input.setAttribute('autocapitalize', 'none');
            input.setAttribute('autocomplete', 'off');
            input.setAttribute('data-gramm', 'false');
            input.setAttribute('data-enable-grammarly', 'false');

            input.addEventListener('paste', (e) => {
                e.preventDefault();
                if (typeof Auth !== 'undefined' && Auth.showToast) {
                    Auth.showToast("Cole de texto desativado no Modo Simulado.", "warning");
                }
            });
            input.addEventListener('copy', (e) => e.preventDefault());
            input.addEventListener('cut', (e) => e.preventDefault());
            input.addEventListener('drop', (e) => e.preventDefault());
            input.addEventListener('contextmenu', (e) => e.preventDefault());
            input.onkeypress = (e) => { if (e.key === 'Enter') registerAnswer(false); };
        }

        // Inicia a primeira pergunta após o carregamento da imagem ou imediatamente
        if (mainImage.complete) {
            loadQuestion();
        } else {
            mainImage.onload = loadQuestion;
        }

        // Garantir atualização visual do botão Modos (Sol / Lua)
        if (typeof updateThemeIcon === 'function') {
            updateThemeIcon();
        }

        // Configurar Botão do Tour
        const tourStartBtn = document.getElementById('tourStartBtn');
        if (tourStartBtn) {
            tourStartBtn.addEventListener('click', () => {
                startTour(getDynamicSimuladoTourSteps());
            });
        }

        // Fechar tour com tecla Esc
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && tourPopover && tourPopover.classList.contains('active')) {
                endTour();
            }
        });

        // Iniciar tour automaticamente no primeiro acesso ao Simulado
        const simuladoTourKey = 'simulado-tour-auto-v2-' + view;
        if (!localStorage.getItem(simuladoTourKey)) {
            setTimeout(() => {
                if (!localStorage.getItem(simuladoTourKey)) {
                    startTour(getDynamicSimuladoTourSteps());
                }
            }, 600);
        }
    }

    function loadQuestion() {
        if (currentIdx >= shuffled.length) {
            showResults();
            return;
        }
        const item = shuffled[currentIdx];
        input.value = '';
        input.disabled = false;
        input.focus();
        
        // Ponto Estático e Branco durante o teste
        dot.className = 'dot'; 
        dot.style.display = 'block';
        dot.style.top = item.top + '%';
        dot.style.left = item.left + '%';
        
        currentQSpan.textContent = currentIdx + 1;
        resetTimer();
    }

    function resetTimer() {
        clearInterval(timer);
        timeLeft = 20;
        updateTimerUI();
        timer = setInterval(() => {
            timeLeft--;
            updateTimerUI();
            if (timeLeft <= 0) registerAnswer(true);
        }, 1000);
    }

    function updateTimerUI() {
        timerVal.textContent = `00:${timeLeft < 10 ? '0' + timeLeft : timeLeft}`;
        if (timeLeft <= 5) timerBox.classList.add('warning');
        else timerBox.classList.remove('warning');
    }

    function registerAnswer(wasSkipped = false) {
        if (currentIdx >= shuffled.length) return;
        clearInterval(timer);
        
        const userText = input.value.trim().toLowerCase();
        const correct = shuffled[currentIdx];
        const isCorrect = !wasSkipped && userText === correct.name.toLowerCase();

        history.push({ ...correct, status: isCorrect ? 'correct' : 'wrong' });
        currentIdx++;
        loadQuestion();
    }

    function showResults() {
        clearInterval(timer);
        dot.style.display = 'none';
        quizUI.style.display = 'none';
        resultsUI.style.display = 'flex';
        
        const corrects = history.filter(h => h.status === 'correct').length;
        const wrongs = history.length - corrects;
        const pct = Math.round((corrects / history.length) * 100);

        document.getElementById('txt-correct').textContent = corrects;
        document.getElementById('txt-wrong').textContent = wrongs;
        document.getElementById('final-pct').textContent = pct + '%';
        document.getElementById('donut-fill').style.strokeDasharray = `${pct} 100`;

        const durationSeconds = simuladoStartTime ? Math.max(1, Math.round((Date.now() - simuladoStartTime) / 1000)) : (history.length * 15);

        // Salvar pontuação específica da vista estudada no localStorage e Tracker global
        localStorage.setItem(STORAGE_KEY_SCORE, JSON.stringify({
            corrects: corrects,
            wrongs: wrongs,
            pct: pct,
            durationSeconds: durationSeconds,
            date: new Date().toLocaleDateString('pt-BR')
        }));

        if (typeof Tracker !== 'undefined') {
            Tracker.recordSimuladoResult(corrects, wrongs, pct, view, CONFIG ? CONFIG.viewTitle : 'Simulado', durationSeconds);
        }

        let msg = "";
        if (pct < 40) msg = "ESTUDE MAIS, REVISE AS ESTRUTURAS E VOLTE PARA FAZER O SIMULADO";
        else if (pct < 70) msg = "VOCÊ ESTÁ QUASE LÁ, CONTINUE.";
        else if (pct < 100) msg = "MUITO BOM, QUASE EXCELENTE.";
        else msg = "EXCELENTE! VOCÊ DOMINOU 100% DESTA VISTA ANATÔMICA.";
        document.getElementById('msg-feedback').textContent = msg;

        const listUI = document.getElementById('review-list-ui');
        listUI.innerHTML = '';
        history.forEach((item, index) => {
            const li = document.createElement('li');
            li.className = `review-item ${item.status}`;
            li.innerHTML = `<span>${item.name}</span> <span>${item.status === 'correct' ? '✓' : '✗'}</span>`;
            li.onclick = () => {
                document.querySelectorAll('.review-item').forEach(el => el.classList.remove('selected'));
                li.classList.add('selected');
                dot.className = `dot review-mode ${item.status}`;
                dot.style.display = 'block';
                dot.style.top = item.top + '%';
                dot.style.left = item.left + '%';
            };
            listUI.appendChild(li);
        });
    }

    // --- TOUR INTERATIVO DO SIMULADO GUIADO ---
    let tourBackdrop, tourPopover;
    let virtualCursor = null;
    let activeTourInterval = null;
    let activeTourTimeout = null;
    let currentStepIdx = 0;
    let currentStepsArray = [];

    function getDynamicSimuladoTourSteps() {
        const defaultStruct = CONFIG.structures[0];

        return [
            {
                title: "Bem-vindo ao Modo Simulado",
                text: `Esta é a sua simulação de prova prática para ${CONFIG.viewTitle}. Aqui você testará seus conhecimentos em tempo real sob condições de prova!`,
                target: null,
                placement: "center",
                action: () => hideVirtualCursor()
            },
            {
                title: "Identifique a Estrutura",
                text: "A cada rodada, um ponto branco será destacado na peça anatômica. Observe a sua localização atentamente e determine qual é a estrutura correspondente.",
                target: "#dot-target",
                placement: "left",
                action: () => {
                    hideVirtualCursor();
                    dot.style.transition = 'none';
                    dot.className = 'dot';
                    dot.style.display = 'block';
                    dot.style.top = defaultStruct.top + '%';
                    dot.style.left = defaultStruct.left + '%';
                    setTimeout(() => { dot.style.transition = ''; }, 50);
                }
            },
            {
                title: "Tempo Limite de Prova",
                text: "Você tem exatamente **20 segundos** para responder. Quando restarem 5 segundos ou menos, o cronômetro ficará vermelho e tremerá para alertá-lo!",
                target: "#timer-box",
                placement: "left",
                action: () => {
                    hideVirtualCursor();
                    clearInterval(timer);
                    timerVal.textContent = "00:05";
                    timerBox.classList.add('warning');
                }
            },
            {
                title: "Digite sua Resposta",
                text: "Escreva o nome técnico completo da estrutura anatômica neste campo. Veja a simulação prática a seguir:",
                target: "#answer-input",
                placement: "left",
                action: () => {
                    input.value = "";
                    input.disabled = false;
                    activeTourTimeout = setTimeout(() => {
                        glideCursorTo("#answer-input", (el) => {
                            virtualCursor.classList.add('clicking');
                            el.focus();
                            activeTourTimeout = setTimeout(() => {
                                virtualCursor.classList.remove('clicking');
                                const textToType = defaultStruct.name;
                                let charIdx = 0;
                                activeTourInterval = setInterval(() => {
                                    if (charIdx < textToType.length) {
                                        el.value += textToType[charIdx];
                                        charIdx++;
                                    } else {
                                        clearInterval(activeTourInterval);
                                        activeTourInterval = null;
                                        
                                        activeTourTimeout = setTimeout(() => {
                                            glideCursorTo("#btn-submit", (btn) => {
                                                virtualCursor.classList.add('clicking');
                                                btn.click();
                                                activeTourTimeout = setTimeout(() => {
                                                    virtualCursor.classList.remove('clicking');
                                                }, 500);
                                            });
                                        }, 800);
                                    }
                                }, 80);
                            }, 300);
                        });
                    }, 400);
                }
            }
        ];
    }

    function getElementCenter(el) {
        const rect = el.getBoundingClientRect();
        return {
            x: rect.left + rect.width / 2 + window.scrollX,
            y: rect.top + rect.height / 2 + window.scrollY
        };
    }

    function spawnVirtualCursor() {
        if (!virtualCursor) {
            virtualCursor = document.createElement('div');
            virtualCursor.className = 'virtual-cursor';
            document.body.appendChild(virtualCursor);
        }
        virtualCursor.style.display = 'block';
    }

    function hideVirtualCursor() {
        if (virtualCursor) {
            virtualCursor.style.display = 'none';
        }
    }

    function cleanupTourActions() {
        if (activeTourInterval) {
            clearInterval(activeTourInterval);
            activeTourInterval = null;
        }
        if (activeTourTimeout) {
            clearTimeout(activeTourTimeout);
            activeTourTimeout = null;
        }
        hideVirtualCursor();
        if (virtualCursor) {
            virtualCursor.classList.remove('clicking');
        }
        document.querySelectorAll('.virtual-ripple').forEach(r => r.remove());
    }

    function glideCursorTo(selector, callback, clickCount = 0) {
        const el = document.querySelector(selector);
        if (!el) { if (callback) callback(); return; }
        
        spawnVirtualCursor();
        
        if (virtualCursor.style.display === 'none' || !virtualCursor.style.left) {
            virtualCursor.style.left = (window.innerWidth / 2 + window.scrollX) + 'px';
            virtualCursor.style.top = (window.innerHeight / 2 + window.scrollY) + 'px';
            virtualCursor.style.display = 'block';
        }

        const center = getElementCenter(el);
        
        activeTourTimeout = setTimeout(() => {
            virtualCursor.style.left = center.x + 'px';
            virtualCursor.style.top = center.y + 'px';
            
            activeTourTimeout = setTimeout(() => {
                if (clickCount > 0) {
                    performVirtualClicks(el, clickCount, callback);
                } else if (callback) {
                    callback(el);
                }
            }, 950);
        }, 50);
    }

    function performVirtualClicks(element, count, callback) {
        let current = 0;
        function nextClick() {
            if (current < count) {
                virtualCursor.classList.add('clicking');
                const ripple = document.createElement('div');
                ripple.className = 'virtual-ripple';
                ripple.style.left = virtualCursor.style.left;
                ripple.style.top = virtualCursor.style.top;
                document.body.appendChild(ripple);
                setTimeout(() => ripple.remove(), 500);

                element.click();

                activeTourTimeout = setTimeout(() => {
                    virtualCursor.classList.remove('clicking');
                    current++;
                    activeTourTimeout = setTimeout(nextClick, 300);
                }, 350);
            } else {
                if (callback) callback();
            }
        }
        nextClick();
    }

    function startTour(stepsArray) {
        currentStepsArray = stepsArray;
        cleanupTourActions();
        currentStepIdx = 0;
        
        if (!tourBackdrop) {
            tourBackdrop = document.createElement('div');
            tourBackdrop.className = 'tour-backdrop';
            document.body.appendChild(tourBackdrop);

            tourPopover = document.createElement('div');
            tourPopover.className = 'tour-popover';
            document.body.appendChild(tourPopover);
        }

        tourBackdrop.classList.add('active');
        tourPopover.classList.add('active');

        // Resetar o cronômetro do simulado durante a simulação do tour
        clearInterval(timer);
        timerVal.textContent = "00:20";
        timerBox.classList.remove('warning');

        renderStep();
    }

    function renderStep() {
        cleanupTourActions();
        document.querySelectorAll('.tour-highlight').forEach(el => el.classList.remove('tour-highlight'));

        const step = currentStepsArray[currentStepIdx];
        const imgSec = document.querySelector('.image-viewport');
        if (imgSec) {
            if (step.blurImage) imgSec.classList.add('tour-blur-image');
            else imgSec.classList.remove('tour-blur-image');
        }

        let targetEl = null;
        let positionTargetEl = null;
        if (step.target) {
            positionTargetEl = typeof step.target === 'function' ? step.target() : document.querySelector(step.target);
            if (!step.noSpotlight) targetEl = positionTargetEl;
        }

        if (!targetEl) {
            if (step.noSpotlight) {
                tourBackdrop.classList.remove('dimmed');
                tourBackdrop.style.background = 'transparent';
                tourBackdrop.style.backdropFilter = 'none';
            } else {
                tourBackdrop.classList.add('dimmed');
                tourBackdrop.style.background = '';
                tourBackdrop.style.backdropFilter = '';
            }
        } else {
            tourBackdrop.classList.remove('dimmed');
            tourBackdrop.style.background = 'transparent';
            tourBackdrop.style.backdropFilter = 'none';
        }

        const progressPercent = ((currentStepIdx + 1) / currentStepsArray.length) * 100;
        tourPopover.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <span style="font-size: 0.72rem; font-weight: 800; color: var(--accent); text-transform: uppercase; letter-spacing: 1.2px;">Etapa ${currentStepIdx + 1} de ${currentStepsArray.length}</span>
                <button id="tour-close-x" style="background: none; border: none; color: var(--text-muted); font-size: 1.4rem; cursor: pointer; padding: 0; line-height: 1; transition: 0.2s; font-weight: 700;">&times;</button>
            </div>
            <div style="width: 100%; height: 4px; background: rgba(0, 0, 0, 0.08); border-radius: 2px; margin-bottom: 16px; overflow: hidden;">
                <div style="width: ${progressPercent}%; height: 100%; background: var(--accent); transition: width 0.3s ease; border-radius: 2px;"></div>
            </div>
            <h4>${step.title}</h4>
            <p style="margin: 0 0 16px; font-size: 0.88rem; line-height: 1.5; color: var(--text-muted);">${step.text}</p>
            <div class="tour-buttons" style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border); padding-top: 14px; margin-top: 10px;">
                <button class="tour-btn tour-btn-skip" id="tour-skip-btn" style="background: transparent; color: #EF4444; font-size: 0.78rem; font-weight: 700;">Pular Guia</button>
                <div style="display: flex; gap: 8px;">
                    ${currentStepIdx > 0 ? '<button class="tour-btn tour-btn-prev" id="tour-prev-btn">Voltar</button>' : ''}
                    <button class="tour-btn tour-btn-next" id="tour-next-btn" style="background: var(--accent); color: white;">${currentStepIdx === currentStepsArray.length - 1 ? 'Finalizar' : 'Avançar'}</button>
                </div>
            </div>
        `;

        document.getElementById('tour-close-x').onclick = endTour;
        document.getElementById('tour-skip-btn').onclick = endTour;
        
        document.getElementById('tour-next-btn').onclick = () => {
            if (currentStepIdx < currentStepsArray.length - 1) {
                currentStepIdx++;
                renderStep();
            } else {
                endTour();
            }
        };
        
        const prevBtn = document.getElementById('tour-prev-btn');
        if (prevBtn) {
            prevBtn.onclick = () => {
                if (currentStepIdx > 0) {
                    currentStepIdx--;
                    renderStep();
                }
            };
        }

        if (positionTargetEl) {
            if (targetEl) targetEl.classList.add('tour-highlight');
            positionTargetEl.scrollIntoView({ behavior: 'auto', block: 'center' });

            activeTourTimeout = setTimeout(() => {
                const rTarget = positionTargetEl.getBoundingClientRect();
                tourPopover.style.position = 'absolute';
                tourPopover.style.transform = 'none';
                
                const forceReflow = tourPopover.offsetHeight;
                const rPopover = tourPopover.getBoundingClientRect();

                let top = window.scrollY + rTarget.top + (rTarget.height / 2) - (rPopover.height / 2);
                if (step.alignTop) top = window.scrollY + rTarget.top + 10;
                
                let left = window.scrollX + rTarget.left + rTarget.width + 24;

                if (step.placement === "left") {
                    left = window.scrollX + rTarget.left - rPopover.width - 24;
                } else if (step.placement === "bottom") {
                    left = window.scrollX + rTarget.left + (rTarget.width / 2) - (rPopover.width / 2);
                    top = window.scrollY + rTarget.bottom + 24;
                } else if (step.placement === "top") {
                    left = window.scrollX + rTarget.left + (rTarget.width / 2) - (rPopover.width / 2);
                    top = window.scrollY + rTarget.top - rPopover.height - 24;
                }

                if (left < 15) left = 15;
                if (left + rPopover.width > window.innerWidth - 15) {
                    left = window.innerWidth - rPopover.width - 15;
                }
                if (top < 15) top = 15;

                tourPopover.style.left = left + 'px';
                tourPopover.style.top = top + 'px';
                
                if (step.action) step.action();
            }, 100);
        } else {
            tourPopover.style.position = 'fixed';
            tourPopover.style.left = '50%';
            tourPopover.style.top = '50%';
            tourPopover.style.transform = 'translate(-50%, -50%)';
            
            if (step.action) step.action();
        }
    }

    function endTour() {
        cleanupTourActions();
        if (tourBackdrop) {
            tourBackdrop.classList.remove('active');
            tourBackdrop.classList.remove('dimmed');
        }
        if (tourPopover) tourPopover.classList.remove('active');
        document.querySelectorAll('.tour-highlight').forEach(el => el.classList.remove('tour-highlight'));
        
        const imgSec = document.querySelector('.image-viewport');
        if (imgSec) imgSec.classList.remove('tour-blur-image');

        // Limpar simulação e carregar a questão atual do simulado
        input.value = "";
        timerBox.classList.remove('warning');
        loadQuestion();

        localStorage.setItem('simulado-tour-auto-v2-' + view, 'true');
    }
});
