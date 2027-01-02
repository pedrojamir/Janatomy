document.addEventListener('DOMContentLoaded', function() {
    // 1. Extrair os parâmetros da URL
    const urlParams = new URLSearchParams(window.location.search);
    let view = urlParams.get('view');
    if (!view) {
        // Fallback padrão se nenhum for informado
        view = 'sist_cardiovascular/face-diafragmatica';
    }

    // Chaves de localStorage específicas para esta vista
    const STORAGE_KEY_TOUR = 'tour-auto-v2-' + view;
    const STORAGE_KEY_SCORE = 'simulado-last-score-' + view;

    // Elementos do DOM
    const mainImage = document.getElementById('mainImage');
    const interactiveArea = document.getElementById('interactiveArea');
    const viewer = document.getElementById('main-viewer');
    const boundary = document.getElementById('boundary-container');
    const svg = document.getElementById('lines-svg');
    const pageTitle = document.getElementById('pageTitle');
    const backBtn = document.getElementById('backBtn');
    const checklistContainer = document.getElementById('checklist-container');
    const infoPanel = document.getElementById('info-panel');
    const infoTitle = document.getElementById('info-title');
    const infoText = document.getElementById('info-text');
    const flashcardBtn = document.getElementById('flashcardBtn');
    const btnIrSimulado = document.getElementById('btn-ir-simulado');
    const warningModal = document.getElementById('warning-modal');
    const closeWarningBtn = document.getElementById('closeWarningBtn');
    const confirmWarningBtn = document.getElementById('confirmWarningBtn');

    // Variáveis de Estado
    let CONFIG = null;
    const labelTransforms = {};
    const clickCounts = {};
    let currentFontSize = 12;
    let currentMode = 'study';
    let lastSelectedStructureId = '';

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
            buildPage();
        })
        .catch(error => {
            console.error('Erro ao inicializar página anatômica:', error);
            pageTitle.textContent = "Erro de Carregamento";
            alert("Erro ao carregar os dados anatômicos. Verifique se o arquivo JSON existe e está no formato correto.");
        });

    function buildPage() {
        // Ajusta caminhos das imagens se necessário
        let imagePath = CONFIG.imagePath;
        if (imagePath.startsWith('../../assets/')) {
            imagePath = imagePath.replace('../../assets/', '../assets/');
        }
        mainImage.src = imagePath;

        // Configurar títulos e botões
        document.title = `${CONFIG.systemTitle} - ${CONFIG.viewTitle}`;
        pageTitle.textContent = CONFIG.viewTitle;
        backBtn.href = CONFIG.backUrl;

        // Configurar redirecionamento de simulado
        btnIrSimulado.onclick = function() {
            location.href = `simulado.html?view=${view}`;
        };

        // Renderizar Marcadores e Checklist
        checklistContainer.innerHTML = '';
        interactiveArea.querySelectorAll('.marker').forEach(m => m.remove());

        CONFIG.structures.forEach(struct => {
            // 1. Criar o Marcador
            const markerDiv = document.createElement('div');
            markerDiv.id = struct.id;
            markerDiv.className = 'marker';
            markerDiv.dataset.top = struct.top;
            markerDiv.dataset.left = struct.left;
            
            const dotDiv = document.createElement('div');
            dotDiv.className = 'marker-dot';
            
            const labelDiv = document.createElement('div');
            labelDiv.className = 'marker-label';
            labelDiv.textContent = struct.name;
            
            markerDiv.appendChild(dotDiv);
            markerDiv.appendChild(labelDiv);
            interactiveArea.appendChild(markerDiv);

            // 2. Criar item no Checklist
            const li = document.createElement('li');
            const link = document.createElement('a');
            link.href = '#';
            link.dataset.target = struct.id;
            link.dataset.info = struct.info;
            link.textContent = struct.name;
            li.appendChild(link);
            checklistContainer.appendChild(li);

            // Inicializar transformações de arrastamento do rótulo
            labelTransforms[struct.id] = { x: 50, y: -45 };
            clickCounts[struct.id] = 0;
        });

        // Registrar Eventos após build do DOM
        if (mainImage.complete) {
            initializeInteractiveEngine();
        } else {
            mainImage.onload = initializeInteractiveEngine;
        }
    }

    // --- ENGINE INTERATIVA (MARCADORES, ARRASTE, LINHAS) ---
    function initializeInteractiveEngine() {
        document.querySelectorAll('.marker').forEach(m => {
            m.style.top = m.dataset.top + '%';
            m.style.left = m.dataset.left + '%';
            updateLabelPosition(m.id);
            
            const label = m.querySelector('.marker-label');
            
            const dotEl = m.querySelector('.marker-dot');
            if (dotEl) {
                dotEl.addEventListener('pointerdown', (e) => {
                    if (currentMode !== 'study') return;
                    e.stopPropagation();
                    focusStructureDetails(m.id);
                });
            }

            // Ativação dos efeitos de hover
            label.addEventListener('pointerenter', () => m.classList.add('highlight'));
            label.addEventListener('pointerleave', () => m.classList.remove('highlight'));
            label.addEventListener('pointerdown', startDrag);
            
            // Adicionar linha de SVG se não existir
            if (!document.getElementById('line-' + m.id)) {
                const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
                line.id = 'line-' + m.id;
                line.setAttribute('stroke-width', '2.5');
                line.style.opacity = '0';
                svg.appendChild(line);
            }
        });

        updateAllLines();
        loadLastSimuladoResult();
        bindInteractiveEvents();
    }

    function focusStructureDetails(id) {
        if (!id) return;
        const link = document.querySelector(`.checklist a[data-target="${id}"]`);
        if (link && infoPanel && infoTitle && infoText) {
            infoPanel.classList.remove('hidden');
            infoTitle.textContent = link.textContent;
            infoText.textContent = link.dataset.info || '';
        }
        updateClinicalCorrelation(id);
    }

    function updateLabelPosition(id) {
        const label = document.querySelector(`#${id} .marker-label`);
        if (!label) return;
        label.style.setProperty('--tx', labelTransforms[id].x + 'px');
        label.style.setProperty('--ty', labelTransforms[id].y + 'px');
    }

    // Ponto de interseção na borda da caixa para a linha apontar perfeitamente
    function getBorderPoint(startX, startY, rect) {
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = cx - startX;
        const dy = cy - startY;
        const candidates = [];
        if (dx !== 0) {
            let tL = (rect.left - startX) / dx;
            let yL = startY + tL * dy;
            if (tL >= 0 && tL <= 1 && yL >= rect.top && yL <= rect.bottom) candidates.push({x: rect.left, y: yL});
            let tR = (rect.right - startX) / dx;
            let yR = startY + tR * dy;
            if (tR >= 0 && tR <= 1 && yR >= rect.top && yR <= rect.bottom) candidates.push({x: rect.right, y: yR});
        }
        if (dy !== 0) {
            let tT = (rect.top - startY) / dy;
            let xT = startX + tT * dx;
            if (tT >= 0 && tT <= 1 && xT >= rect.left && xT <= rect.right) candidates.push({x: xT, y: rect.top});
            let tB = (rect.bottom - startY) / dy;
            let xB = startX + tB * dx;
            if (tB >= 0 && tB <= 1 && xB >= rect.left && xB <= rect.right) candidates.push({x: xB, y: rect.bottom});
        }
        return candidates.length > 0 ? candidates[0] : {x: cx, y: cy};
    }

    function updateLine(id) {
        const marker = document.getElementById(id);
        const line = document.getElementById('line-' + id);
        if (!marker || !marker.classList.contains('active')) { 
            if (line) line.style.opacity = '0'; 
            return; 
        }
        
        const dot = marker.querySelector('.marker-dot');
        const label = marker.querySelector('.marker-label');
        const flashInput = document.querySelector(`.flashcard-input[data-marker-id="${id}"]`);
        let target = (currentMode === 'flashcard' && flashInput) ? flashInput : label;
        if (!target) return;
        
        const rViewer = viewer.getBoundingClientRect();
        const rDot = dot.getBoundingClientRect();
        const rTarget = target.getBoundingClientRect();

        const x1 = (rDot.left - rViewer.left) + (rDot.width / 2);
        const y1 = (rDot.top - rViewer.top) + (rDot.height / 2);

        const rectLocal = {
            left: rTarget.left - rViewer.left,
            top: rTarget.top - rViewer.top,
            right: rTarget.right - rViewer.left,
            bottom: rTarget.bottom - rViewer.top,
            width: rTarget.width,
            height: rTarget.height
        };

        const borderPoint = getBorderPoint(x1, y1, rectLocal);

        let lineColor = "#FFFFFF"; 
        if (currentMode === 'study') {
            lineColor = getComputedStyle(label).borderColor;
        } else if (currentMode === 'flashcard') {
            if (flashInput.classList.contains('correct')) {
                lineColor = "#10B981"; // Verde correto
            } else if (flashInput.classList.contains('incorrect')) {
                lineColor = "#EF4444"; // Vermelho incorreto
            } else {
                lineColor = getComputedStyle(marker.querySelector('.marker-label')).borderColor;
            }
        }

        line.setAttribute('x1', x1); line.setAttribute('y1', y1);
        line.setAttribute('x2', borderPoint.x); line.setAttribute('y2', borderPoint.y);
        line.setAttribute('stroke', lineColor);
        line.style.opacity = '0.9';
    }

    function updateAllLines() {
        document.querySelectorAll('.marker.active').forEach(m => updateLine(m.id));
    }

    // --- ARRASTE DOS RÓTULOS (POINTER EVENTS) ---
    let isDragging = false, currentLabel = null, startX, startY, initialTransform;
    let cachedRBound, cachedRArea;

    function startDrag(e) {
        if (currentMode !== 'study') return;
        currentLabel = e.target.closest('.marker-label');
        if (!currentLabel) return;
        const id = currentLabel.parentElement.id;

        focusStructureDetails(id);

        isDragging = true; 
        currentLabel.setPointerCapture(e.pointerId);
        currentLabel.classList.add('dragging');
        startX = e.clientX; startY = e.clientY;
        initialTransform = { ...labelTransforms[id] };
        
        cachedRBound = boundary.getBoundingClientRect();
        cachedRArea = interactiveArea.getBoundingClientRect();

        currentLabel.addEventListener('pointermove', onDrag);
        currentLabel.addEventListener('pointerup', stopDrag);
        currentLabel.addEventListener('pointercancel', stopDrag);
    }

    function onDrag(e) {
        if (!isDragging || !currentLabel) return;
        const id = currentLabel.parentElement.id;
        
        let newTx = initialTransform.x + (e.clientX - startX);
        let newTy = initialTransform.y + (e.clientY - startY);

        const rLabel = currentLabel.getBoundingClientRect();
        const markerParent = currentLabel.parentElement;

        const markerOriginalLeftPx = (parseFloat(markerParent.dataset.left) / 100) * cachedRArea.width;
        const markerOriginalTopPx = (parseFloat(markerParent.dataset.top) / 100) * cachedRArea.height;

        const mainElement = document.querySelector('main');
        const mainStyle = window.getComputedStyle(mainElement);
        const isMobileLayout = mainStyle.flexDirection === 'column';

        let effectiveMinX = cachedRBound.left;
        let effectiveMaxX = cachedRBound.right;
        let effectiveMinY = cachedRBound.top;
        let effectiveMaxY = cachedRBound.bottom;

        if (!isMobileLayout) {
            const controlsSection = document.querySelector('.controls-section');
            const rControls = controlsSection.getBoundingClientRect();
            effectiveMaxX = rControls.left; 
        }

        let labelProjectedGlobalLeft = cachedRArea.left + markerOriginalLeftPx + newTx;
        let labelProjectedGlobalTop = cachedRArea.top + markerOriginalTopPx + newTy;

        let clampedLabelGlobalLeft = Math.max(effectiveMinX, Math.min(effectiveMaxX - rLabel.width, labelProjectedGlobalLeft));
        let clampedLabelGlobalTop = Math.max(effectiveMinY, Math.min(effectiveMaxY - rLabel.height, labelProjectedGlobalTop));

        newTx = clampedLabelGlobalLeft - (cachedRArea.left + markerOriginalLeftPx);
        newTy = clampedLabelGlobalTop - (cachedRArea.top + markerOriginalTopPx);

        labelTransforms[id] = { x: newTx, y: newTy };
        
        requestAnimationFrame(() => {
            updateLabelPosition(id);
            updateLine(id);
        });
    }

    function stopDrag(e) {
        if (!currentLabel) return;
        currentLabel.classList.remove('dragging');
        isDragging = false; 
        try { currentLabel.releasePointerCapture(e.pointerId); } catch (err) {}
        currentLabel.removeEventListener('pointermove', onDrag);
        currentLabel.removeEventListener('pointerup', stopDrag);
        currentLabel.removeEventListener('pointercancel', stopDrag);
    }

    // --- INTERAÇÕES DO CHECKLIST E ABAS ---
    function bindInteractiveEvents() {
        // Clicks no checklist lateral
        document.querySelectorAll('.checklist a').forEach(link => {
            const id = link.dataset.target;
            link.addEventListener('click', (e) => {
                e.preventDefault();
                if (currentMode !== 'study') return;
                const marker = document.getElementById(id);
                clickCounts[id]++;
                marker.classList.remove('active', 'dificil', 'razoavel', 'facil');
                link.classList.remove('active', 'dificil', 'razoavel', 'facil');

                if (clickCounts[id] >= 4) {
                    clickCounts[id] = 0; 
                    infoPanel.classList.add('hidden');
                    marker.removeAttribute('data-difficulty-color');
                    marker.removeAttribute('data-difficulty-shadow');
                    syncClinicalTabState();
                } else {
                    marker.classList.add('active'); 
                    link.classList.add('active');
                    if (clickCounts[id] === 2) {
                        marker.classList.add('razoavel');
                        link.classList.add('razoavel');
                        marker.dataset.difficultyColor = 'var(--cor-razoavel)';
                        marker.dataset.difficultyShadow = 'var(--cor-razoavel-shadow)';
                    } else if (clickCounts[id] === 3) {
                        marker.classList.add('facil');
                        link.classList.add('facil');
                        marker.dataset.difficultyColor = 'var(--cor-facil)';
                        marker.dataset.difficultyShadow = 'var(--cor-facil-shadow)';
                    } else { // clickCounts[id] === 1
                        marker.classList.add('dificil');
                        link.classList.add('dificil');
                        marker.dataset.difficultyColor = 'var(--cor-dificil)';
                        marker.dataset.difficultyShadow = 'var(--cor-dificil-shadow)';
                    }
                    infoPanel.classList.remove('hidden');
                    infoTitle.textContent = link.textContent;
                    infoText.textContent = link.dataset.info;
                    
                    updateClinicalCorrelation(id);
                }
                updateStudyProgress();
                setTimeout(() => updateLine(id), 10);
            });
        });

        function updateStudyProgress() {
            const allLinks = document.querySelectorAll('.checklist a');
            const activeLinks = document.querySelectorAll('.checklist a.active');
            const total = allLinks.length;
            const count = activeLinks.length;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;

            const textEl = document.getElementById('study-progress-text');
            const fillEl = document.getElementById('study-progress-fill');
            if (textEl) textEl.textContent = `${count} de ${total} marcadas`;
            if (fillEl) fillEl.style.width = `${pct}%`;
        }

        const btnShowAll = document.getElementById('btnShowAll');
        if (btnShowAll) {
            btnShowAll.onclick = () => {
                if (currentMode !== 'study') return;
                document.querySelectorAll('.checklist a').forEach(link => {
                    const id = link.dataset.target;
                    if (!clickCounts[id]) {
                        clickCounts[id] = 1;
                        const marker = document.getElementById(id);
                        if (marker) {
                            marker.classList.remove('razoavel', 'facil');
                            marker.classList.add('active', 'dificil');
                            marker.dataset.difficultyColor = 'var(--cor-dificil)';
                            marker.dataset.difficultyShadow = 'var(--cor-dificil-shadow)';
                        }
                        link.classList.remove('razoavel', 'facil');
                        link.classList.add('active', 'dificil');
                    }
                });
                updateStudyProgress();
                syncClinicalTabState();
                setTimeout(updateAllLines, 20);
            };
        }

        const btnClearAll = document.getElementById('btnClearAll');
        if (btnClearAll) {
            btnClearAll.onclick = () => {
                if (currentMode !== 'study') return;
                document.querySelectorAll('.checklist a').forEach(link => {
                    const id = link.dataset.target;
                    clickCounts[id] = 0;
                    const marker = document.getElementById(id);
                    if (marker) {
                        marker.classList.remove('active', 'dificil', 'razoavel', 'facil');
                        marker.removeAttribute('data-difficulty-color');
                        marker.removeAttribute('data-difficulty-shadow');
                    }
                    link.classList.remove('active', 'dificil', 'razoavel', 'facil');
                    updateLine(id);
                });
                if (infoPanel) infoPanel.classList.add('hidden');
                updateStudyProgress();
                syncClinicalTabState();
            };
        }
        updateStudyProgress();

        // Controles de abas
        const tabEstudoBtn = document.getElementById('tab-estudo-btn');
        const tabLegendaBtn = document.getElementById('tab-legenda-btn');
        const tabCorrelacaoBtn = document.getElementById('tab-correlacao-btn');

        if (tabEstudoBtn) tabEstudoBtn.onclick = (e) => switchTab(e, 'tab-estudo');
        if (tabLegendaBtn) tabLegendaBtn.onclick = (e) => switchTab(e, 'tab-legenda');
        if (tabCorrelacaoBtn) tabCorrelacaoBtn.onclick = (e) => switchTab(e, 'tab-correlacao-clinica');

        // Font sizes
        document.getElementById('fontSizeDec').onclick = () => adjustFontSize(-1);
        document.getElementById('fontSizeInc').onclick = () => adjustFontSize(1);

        // Warning Modals
        const closeWarning = () => { warningModal.style.display = 'none'; };
        closeWarningBtn.onclick = closeWarning;
        confirmWarningBtn.onclick = closeWarning;
        document.querySelector('#warning-modal .close-button').onclick = closeWarning;

        // Anotações
        document.getElementById('anotacoes-texto').oninput = saveCurrentNote;

        // Registrar Evento no Redimensionamento da Tela
        window.addEventListener('resize', updateAllLines);
    }

    function switchTab(e, id) {
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        document.querySelectorAll('.tab-pill').forEach(p => p.classList.remove('active'));
        const tab = document.getElementById(id);
        if (tab) tab.classList.add('active');
        if (e && e.currentTarget) e.currentTarget.classList.add('active');
        setTimeout(updateAllLines, 20);
    }

    function adjustFontSize(delta) {
        currentFontSize = Math.max(10, Math.min(22, currentFontSize + delta));
        document.querySelectorAll('.marker-label').forEach(l => {
            l.style.fontSize = currentFontSize + 'px';
            const padV = Math.max(5, Math.round(currentFontSize * 0.65));
            const padH = Math.max(10, Math.round(currentFontSize * 1.15));
            l.style.padding = `${padV}px ${padH}px`;
        });
        updateAllLines();
    }

    // --- CORRELAÇÕES CLÍNICAS & ANOTAÇÕES ---
    function updateClinicalCorrelation(id) {
        const card = document.getElementById('correlacao-card');
        const cardTitle = document.getElementById('correlacao-card-title');
        const cardText = document.getElementById('correlacao-card-text');
        const notesContainer = document.getElementById('anotacoes-container');
        const notesText = document.getElementById('anotacoes-texto');

        if (!card || !cardTitle || !cardText) return;

        // Acha a estrutura nas configurações dinâmicas
        const struct = CONFIG.structures.find(s => s.id === id);

        if (id && struct && struct.clinicalTitle) {
            lastSelectedStructureId = id;
            cardTitle.textContent = struct.clinicalTitle;
            cardText.textContent = struct.clinicalText;
            
            if (notesContainer && notesText) {
                notesContainer.classList.remove('hidden');
                notesText.value = localStorage.getItem(`note-${view}-${id}`) || '';
            }
        } else {
            cardTitle.textContent = 'Nenhuma Estrutura Selecionada';
            cardText.innerHTML = 'Selecione uma estrutura na aba de <strong>Estudo</strong> ou clique nas caixas para exibir sua respectiva correlação clínica detalhada aqui.';
            if (notesContainer) {
                notesContainer.classList.add('hidden');
            }
        }
    }

    function saveCurrentNote() {
        const notesText = document.getElementById('anotacoes-texto');
        if (lastSelectedStructureId && notesText) {
            localStorage.setItem(`note-${view}-${lastSelectedStructureId}`, notesText.value);
        }
    }

    function syncClinicalTabState() {
        const actives = document.querySelectorAll('.checklist a.active');
        if (actives.length > 0) {
            const isLastActive = Array.from(actives).some(link => link.dataset.target === lastSelectedStructureId);
            if (isLastActive) {
                updateClinicalCorrelation(lastSelectedStructureId);
            } else {
                updateClinicalCorrelation(actives[0].dataset.target);
            }
        } else {
            updateClinicalCorrelation('');
        }
    }

    function loadLastSimuladoResult() {
        const card = document.getElementById('last-simulado-card');
        if (!card) return;

        const rawData = localStorage.getItem(STORAGE_KEY_SCORE);
        if (rawData) {
            try {
                const data = JSON.parse(rawData);
                document.getElementById('last-simulado-date').textContent = data.date || '';
                document.getElementById('last-simulado-pct').textContent = data.pct + '%';
                document.getElementById('last-simulado-corrects').textContent = data.corrects;
                document.getElementById('last-simulado-wrongs').textContent = data.wrongs;
                document.getElementById('last-simulado-badge').textContent = data.pct + '%';
                
                const badge = document.getElementById('last-simulado-badge');
                if (data.pct < 40) {
                    badge.style.borderColor = 'var(--cor-dificil)';
                    badge.style.color = 'var(--cor-dificil)';
                } else if (data.pct < 70) {
                    badge.style.borderColor = 'var(--cor-razoavel)';
                    badge.style.color = 'var(--cor-razoavel)';
                } else {
                    badge.style.borderColor = 'var(--cor-facil)';
                    badge.style.color = 'var(--cor-facil)';
                }
                card.classList.remove('hidden');
            } catch (e) {
                console.error("Erro ao carregar histórico do simulado:", e);
            }
        } else {
            card.classList.add('hidden');
        }
    }

    function scrollToElement(element) {
        const imageSection = document.querySelector('.image-section');
        const elementRect = element.getBoundingClientRect();
        const containerRect = imageSection.getBoundingClientRect();

        const scrollLeft = elementRect.left + imageSection.scrollLeft - containerRect.left - (containerRect.width / 2) + (elementRect.width / 2);
        const scrollTop = elementRect.top + imageSection.scrollTop - containerRect.top - (containerRect.height / 2) + (elementRect.height / 2);

        imageSection.scrollTo({
            left: scrollLeft,
            top: scrollTop,
            behavior: 'smooth'
        });
    }

    function resolveCssVar(cssVarName) {
        return getComputedStyle(document.documentElement).getPropertyValue(cssVarName).trim();
    }

    // --- MODAL FLASHCARD ---
    flashcardBtn.addEventListener('click', () => {
        const actives = document.querySelectorAll('.marker.active');
        if (actives.length === 0) { 
            warningModal.style.display = 'flex'; 
            return; 
        }
        currentMode = 'flashcard';
        document.getElementById('tabs-wrapper').classList.add('hidden');
        document.getElementById('flashcard-controls').classList.remove('hidden');
        if (!localStorage.getItem(STORAGE_KEY_TOUR + '-flashcards')) {
            setTimeout(() => {
                if (currentMode === 'flashcard' && !localStorage.getItem(STORAGE_KEY_TOUR + '-flashcards')) {
                    startTour(getDynamicFlashcardTourSteps());
                }
            }, 500);
        }
        const inputsToProcess = [];

        actives.forEach(m => {
            const label = m.querySelector('.marker-label');
            label.style.visibility = 'hidden';
            const rLabel = label.getBoundingClientRect(); 
            const rArea = interactiveArea.getBoundingClientRect();
            
            const input = document.createElement('textarea');
            input.className = 'flashcard-input';
            input.rows = 2;
            input.placeholder = '...';

            input.setAttribute('spellcheck', 'false');
            input.setAttribute('autocorrect', 'off');
            input.setAttribute('autocapitalize', 'none');
            input.setAttribute('autocomplete', 'off');
            input.setAttribute('data-gramm', 'false');
            input.setAttribute('data-enable-grammarly', 'false');
            
            const difficultyColorVar = m.dataset.difficultyColor;
            let resolvedColor = 'var(--cor-dificil)';
            if (difficultyColorVar) {
                const cssVarName = difficultyColorVar.substring(4, difficultyColorVar.length - 1);
                resolvedColor = resolveCssVar(cssVarName);
            }
            input.style.borderColor = resolvedColor;
            input.dataset.markerId = m.id;
            input.dataset.correctAnswer = label.textContent.trim();
            const posX = (rLabel.left - rArea.left);
            const posY = (rLabel.top - rArea.top);
            input.style.left = posX + 'px';
            input.style.top = posY + 'px';
            input.style.width = rLabel.width + 'px'; 
            input.style.height = Math.max(rLabel.height, 42) + 'px';
            input.style.fontSize = currentFontSize + 'px';

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    input.blur();
                }
            });

            input.addEventListener('paste', (e) => {
                e.preventDefault();
                if (typeof Auth !== 'undefined' && Auth.showToast) {
                    Auth.showToast("Cole de texto desativado no Modo Flashcard.", "warning");
                }
            });
            input.addEventListener('copy', (e) => e.preventDefault());
            input.addEventListener('cut', (e) => e.preventDefault());
            input.addEventListener('drop', (e) => e.preventDefault());
            input.addEventListener('contextmenu', (e) => e.preventDefault());

            interactiveArea.appendChild(input);
            inputsToProcess.push(input);

            updateLine(m.id);
        });

        if (inputsToProcess.length > 0) {
            let targetInput = inputsToProcess[0];
            if (lastSelectedStructureId) {
                const preferredInput = inputsToProcess.find(inp => inp.dataset.markerId === lastSelectedStructureId);
                if (preferredInput) targetInput = preferredInput;
            }
            scrollToElement(targetInput);
            targetInput.focus();
        }

        setTimeout(updateAllLines, 50);
    });

    document.getElementById('checkBtn').addEventListener('click', () => {
        let correct = 0;
        const total = document.querySelectorAll('.flashcard-input').length;
        const structureDetails = {};
        document.querySelectorAll('.flashcard-input').forEach(inp => {
            const marker = document.getElementById(inp.dataset.markerId);
            marker.classList.remove('flash-neutral');
            inp.classList.remove('neutral');
            const structName = inp.dataset.correctAnswer.trim();
            const isCorrect = inp.value.trim().toLowerCase() === structName.toLowerCase();
            structureDetails[structName] = isCorrect ? 100 : 0;

            if (isCorrect) {
                inp.classList.add('correct'); marker.classList.add('flash-correct'); correct++;
            } else {
                inp.classList.add('incorrect'); marker.classList.add('flash-incorrect');
                document.getElementById('showAnswersBtn').classList.remove('hidden');
            }            
            updateLine(marker.id);
        });
        const wrong = total - correct;
        if (typeof Tracker !== 'undefined') {
            Tracker.recordFlashcardSession(correct, wrong, view, CONFIG ? CONFIG.viewTitle : 'Estudo', structureDetails);
        }
        const score = document.getElementById('score-display');
        score.textContent = `Acertos: ${correct} / ${total}`;
        score.classList.remove('hidden');
    });

    document.getElementById('showAnswersBtn').addEventListener('click', () => {
        const rArea = interactiveArea.getBoundingClientRect();
        document.querySelectorAll('.flashcard-input.incorrect').forEach(inp => {
            const existing = interactiveArea.querySelector(`.revealed-answer[data-marker-id="${inp.dataset.markerId}"]`);
            if (existing) return;

            const ans = document.createElement('div'); 
            ans.className = 'revealed-answer';
            ans.dataset.markerId = inp.dataset.markerId;
            ans.textContent = inp.dataset.correctAnswer;
            const rInp = inp.getBoundingClientRect();
            ans.style.left = (rInp.left - rArea.left + rInp.width/2) + 'px';
            ans.style.top = (rInp.top - rArea.top + rInp.height + 14) + 'px';
            interactiveArea.appendChild(ans);
        });
    });

    document.getElementById('resetBtn').addEventListener('click', () => {
        currentMode = 'study';
        document.getElementById('tabs-wrapper').classList.remove('hidden');
        document.getElementById('flashcard-controls').classList.add('hidden');
        document.getElementById('score-display').classList.add('hidden');
        document.getElementById('showAnswersBtn').classList.add('hidden');
        document.querySelectorAll('.flashcard-input, .revealed-answer').forEach(el => el.remove());
        document.querySelectorAll('.marker').forEach(m => {
            m.classList.remove('flash-neutral', 'flash-correct', 'flash-incorrect');
            m.querySelector('.marker-label').style.visibility = 'visible';
            updateLine(m.id);
        });
    });

    // --- SISTEMA DE TOUR GUIADO TOTALMENTE DINÂMICO ---
    let tourBackdrop, tourPopover;
    let virtualCursor = null;
    let activeTourInterval = null;
    let activeTourTimeout = null;
    let currentStepIdx = 0;
    let currentStepsArray = [];

    // O Guia Dinâmico usará a primeira estrutura das configurações como base pedagógica
    function getDynamicTourSteps() {
        const defaultStruct = CONFIG.structures[0];
        const secondStruct = CONFIG.structures.length > 1 ? CONFIG.structures[1] : defaultStruct;

        return [
            {
                title: "Bem-vindo ao Estudo Interativo!",
                text: `Esta é a sua bancada de estudos práticos para ${CONFIG.viewTitle}. Preparamos uma demonstração interativa rápida para você conhecer o funcionamento!`,
                target: null,
                placement: "center",
                action: () => hideVirtualCursor()
            },
            {
                title: "Peça Anatômica e Rótulos",
                text: "Aqui fica a peça real. Ao passar o mouse sobre as caixas elas se destacam. Você também pode **clicar e arrastar** os nomes das estruturas para qualquer lugar da tela!",
                target: "#boundary-container",
                placement: "right",
                action: () => {
                    const labelId = defaultStruct.id;
                    const marker = document.getElementById(labelId);
                    
                    if (!marker.classList.contains('active')) {
                        const link = document.querySelector(`.checklist a[data-target="${labelId}"]`);
                        if (link) link.click();
                    }

                    activeTourTimeout = setTimeout(() => {
                        glideCursorTo(`#${labelId} .marker-label`, (labelEl) => {
                            let currentX = labelTransforms[labelId].x;
                            let currentY = labelTransforms[labelId].y;
                            let steps = 20;
                            let dx = (-100 - currentX) / steps;
                            let dy = (-220 - currentY) / steps;
                            let stepCount = 0;
                            
                            virtualCursor.classList.add('clicking');
                            
                            activeTourInterval = setInterval(() => {
                                if (stepCount < steps) {
                                    currentX += dx;
                                    currentY += dy;
                                    labelTransforms[labelId] = { x: currentX, y: currentY };
                                    updateLabelPosition(labelId);
                                    updateLine(labelId);
                                    
                                    const center = getElementCenter(labelEl);
                                    virtualCursor.style.left = center.x + 'px';
                                    virtualCursor.style.top = center.y + 'px';
                                    
                                    stepCount++;
                                } else {
                                    clearInterval(activeTourInterval);
                                    activeTourInterval = null;
                                    virtualCursor.classList.remove('clicking');
                                }
                            }, 40);
                        });
                    }, 800);
                }
            },
            {
                title: "Checklist e Dificuldades",
                text: `Na lista lateral você gerencia os rótulos. Clique várias vezes no mesmo item para alternar sua classificação de estudos: <br><strong style='color: var(--cor-dificil)'>Crítico</strong>, <strong style='color: var(--cor-razoavel)'>Razoável</strong>, <strong style='color: var(--cor-facil)'>Domínio</strong> ou dê um **4º clique para apagar**!`,
                target: ".checklist",
                placement: "left",
                noSpotlight: true,
                alignTop: true,
                action: () => {
                    activeTourTimeout = setTimeout(() => {
                        const targetLink = `.checklist a[data-target="${secondStruct.id}"]`;
                        glideCursorTo(targetLink, null, 3);
                    }, 600);
                }
            },
            {
                title: "Correlações Clínicas",
                text: "Por aqui você pode encontrar a correlação clínica detalhada da estrutura atualmente selecionada.",
                target: "#tabs-wrapper",
                placement: "left",
                noSpotlight: true,
                blurImage: true,
                action: () => {
                    activeTourTimeout = setTimeout(() => {
                        const tabBtn = '#tab-correlacao-btn';
                        glideCursorTo(tabBtn, null, 1);
                    }, 600);
                }
            }
        ];
    }

    function getDynamicFlashcardTourSteps() {
        const defaultStruct = CONFIG.structures[0];
        const secondStruct = CONFIG.structures.length > 1 ? CONFIG.structures[1] : defaultStruct;

        return [
            {
                title: "Bem-vindo aos Flashcards!",
                text: "Suas caixas com os nomes sumiram! Agora, a peça anatômica apresenta campos de digitação para você testar sua memória prática e ativa.",
                target: null,
                placement: "center",
                action: () => {
                    hideVirtualCursor();
                    document.querySelectorAll('.flashcard-input').forEach(inp => {
                        inp.value = '';
                        inp.classList.remove('correct', 'incorrect', 'neutral');
                        const marker = document.getElementById(inp.dataset.markerId);
                        if (marker) {
                            marker.classList.remove('flash-neutral', 'flash-correct', 'flash-incorrect');
                            updateLine(marker.id);
                        }
                    });
                    document.querySelectorAll('.revealed-answer').forEach(el => el.remove());
                    document.getElementById('score-display').classList.add('hidden');
                    document.getElementById('showAnswersBtn').classList.add('hidden');
                }
            },
            {
                title: "Como Responder",
                text: "Identifique a estrutura apontada pela linha e digite seu nome exato dentro da respectiva caixa de entrada.",
                target: () => document.querySelector('.flashcard-input'),
                placement: "bottom",
                noSpotlight: true,
                action: () => {
                    document.querySelectorAll('.flashcard-input').forEach(inp => {
                        inp.value = '';
                        inp.classList.remove('correct', 'incorrect', 'neutral');
                    });
                    const inputs = Array.from(document.querySelectorAll('.flashcard-input'));
                    if (inputs.length === 0) return;
                    
                    const firstInput = inputs[0];
                    activeTourTimeout = setTimeout(() => {
                        glideCursorTo(`.flashcard-input[data-marker-id="${firstInput.dataset.markerId}"]`, (el) => {
                            virtualCursor.classList.add('clicking');
                            el.focus();
                            
                            activeTourTimeout = setTimeout(() => {
                                virtualCursor.classList.remove('clicking');
                                const wrongText = "Estrutura Errada";
                                let typedIndex = 0;
                                activeTourInterval = setInterval(() => {
                                    if (typedIndex < wrongText.length) {
                                        el.value += wrongText[typedIndex];
                                        typedIndex++;
                                    } else {
                                        clearInterval(activeTourInterval);
                                        activeTourInterval = null;
                                        
                                        if (inputs.length > 1) {
                                            const secondInput = inputs[1];
                                            activeTourTimeout = setTimeout(() => {
                                                glideCursorTo(`.flashcard-input[data-marker-id="${secondInput.dataset.markerId}"]`, (el2) => {
                                                    virtualCursor.classList.add('clicking');
                                                    el2.focus();
                                                    activeTourTimeout = setTimeout(() => {
                                                        virtualCursor.classList.remove('clicking');
                                                        const correctText = el2.dataset.correctAnswer;
                                                        let typedCorrectIndex = 0;
                                                        activeTourInterval = setInterval(() => {
                                                            if (typedCorrectIndex < correctText.length) {
                                                                el2.value += correctText[typedCorrectIndex];
                                                                typedCorrectIndex++;
                                                            } else {
                                                                clearInterval(activeTourInterval);
                                                                activeTourInterval = null;
                                                            }
                                                        }, 80);
                                                    }, 300);
                                                });
                                            }, 800);
                                        }
                                    }
                                }, 80);
                            }, 300);
                        });
                    }, 400);
                }
            },
            {
                title: "Validar Respostas",
                text: "Após preencher os campos, clique em **Validar Respostas** para conferir seu desempenho: acertos ficarão verdes e erros ficarão vermelhos.",
                target: "#checkBtn",
                placement: "left",
                action: () => {
                    document.querySelectorAll('.revealed-answer').forEach(el => el.remove());
                    document.getElementById('showAnswersBtn').classList.add('hidden');
                    
                    const inputs = Array.from(document.querySelectorAll('.flashcard-input'));
                    if (inputs.length > 0) {
                        inputs[0].value = "Estrutura Errada";
                        if (inputs.length > 1) {
                            inputs[1].value = inputs[1].dataset.correctAnswer;
                        }
                    }

                    activeTourTimeout = setTimeout(() => {
                        glideCursorTo("#checkBtn", (btn) => {
                            virtualCursor.classList.add('clicking');
                            btn.click();
                            activeTourTimeout = setTimeout(() => {
                                virtualCursor.classList.remove('clicking');
                            }, 500);
                        });
                    }, 600);
                }
            },
            {
                title: "Revelar Gabarito",
                text: "Se houver respostas incorretas, o botão **Revelar Gabarito** ficará ativo. Clique nele para exibir o nome correto em laranja abaixo do seu erro.",
                target: "#showAnswersBtn",
                placement: "left",
                action: () => {
                    const checkBtn = document.getElementById('checkBtn');
                    if (checkBtn) checkBtn.click();

                    activeTourTimeout = setTimeout(() => {
                        glideCursorTo("#showAnswersBtn", (btn) => {
                            virtualCursor.classList.add('clicking');
                            btn.click();
                            activeTourTimeout = setTimeout(() => {
                                virtualCursor.classList.remove('clicking');
                            }, 500);
                        });
                    }, 600);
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

        const resetBtn = document.getElementById('resetBtn');
        if (resetBtn && currentMode === 'flashcard' && currentStepsArray === getDynamicTourSteps()) {
            resetBtn.click();
        }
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
        
        if (currentStepsArray === getDynamicTourSteps()) {
            const firstId = CONFIG.structures[0].id;
            labelTransforms[firstId] = { x: 50, y: -45 };
            updateLabelPosition(firstId);
            const estTab = document.getElementById('tab-estudo-btn');
            if (estTab) estTab.click();
        }

        if (currentStepsArray === getDynamicFlashcardTourSteps()) {
            const inputs = document.querySelectorAll('.flashcard-input');
            if (inputs.length === 1) {
                const activeId = inputs[0].dataset.markerId;
                const markers = Array.from(document.querySelectorAll('.marker'));
                const inactiveMarker = markers.find(m => m.id !== activeId);
                if (inactiveMarker) {
                    inactiveMarker.classList.add('active');
                    const label = inactiveMarker.querySelector('.marker-label');
                    label.style.visibility = 'hidden';
                    
                    const rLabel = label.getBoundingClientRect();
                    const rArea = interactiveArea.getBoundingClientRect();
                    
                    const input = document.createElement('input');
                    input.className = 'flashcard-input';
                    input.dataset.markerId = inactiveMarker.id;
                    input.dataset.correctAnswer = label.textContent.trim();
                    input.style.borderColor = 'var(--cor-dificil)';
                    input.style.left = (rLabel.left - rArea.left) + 'px';
                    input.style.top = (rLabel.top - rArea.top) + 'px';
                    input.style.width = rLabel.width + 'px';
                    input.style.height = rLabel.height + 'px';
                    input.style.fontSize = currentFontSize + 'px';
                    input.dataset.temporarySimulation = 'true';
                    inactiveMarker.dataset.temporarySimulation = 'true';
                    
                    interactiveArea.appendChild(input);
                    updateLine(inactiveMarker.id);
                }
            }
        }

        renderStep();
    }

    function renderStep() {
        cleanupTourActions();
        document.querySelectorAll('.tour-highlight').forEach(el => el.classList.remove('tour-highlight'));

        const step = currentStepsArray[currentStepIdx];

        if (currentStepsArray === getDynamicTourSteps() && currentStepIdx < 3) {
            const estTab = document.getElementById('tab-estudo-btn');
            if (estTab && !estTab.classList.contains('active')) {
                estTab.click();
            }
        }

        const imgSec = document.querySelector('.image-section');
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
        
        const imgSec = document.querySelector('.image-section');
        if (imgSec) imgSec.classList.remove('tour-blur-image');

        if (currentStepsArray === getDynamicFlashcardTourSteps()) {
            document.querySelectorAll('.flashcard-input').forEach(inp => {
                inp.value = '';
                inp.classList.remove('correct', 'incorrect', 'neutral');
                const marker = document.getElementById(inp.dataset.markerId);
                if (marker) {
                    marker.classList.remove('flash-neutral', 'flash-correct', 'flash-incorrect');
                    updateLine(marker.id);
                }
            });
            document.querySelectorAll('.revealed-answer').forEach(el => el.remove());
            document.getElementById('score-display').classList.add('hidden');
            document.getElementById('showAnswersBtn').classList.add('hidden');

            document.querySelectorAll('.flashcard-input[data-temporary-simulation="true"]').forEach(el => el.remove());
            document.querySelectorAll('.marker[data-temporary-simulation="true"]').forEach(m => {
                m.classList.remove('active', 'flash-neutral', 'flash-correct', 'flash-incorrect');
                m.removeAttribute('data-temporary-simulation');
                m.querySelector('.marker-label').style.visibility = 'visible';
                updateLine(m.id);
            });
            
            if (lastSelectedStructureId) {
                const selector = `.flashcard-input[data-marker-id="${lastSelectedStructureId}"]`;
                const el = document.querySelector(selector);
                if (el) {
                    scrollToElement(el);
                    el.focus();
                    el.classList.add('tour-highlight');
                    setTimeout(() => {
                        el.classList.remove('tour-highlight');
                    }, 1200);
                }
            } else {
                const firstInput = document.querySelector('.flashcard-input');
                if (firstInput) {
                    scrollToElement(firstInput);
                    firstInput.focus();
                }
            }
        }

        const completedKey = currentMode === 'flashcard'
            ? STORAGE_KEY_TOUR + '-flashcards'
            : STORAGE_KEY_TOUR;
        localStorage.setItem(completedKey, 'true');
    }

    const tourStartBtn = document.getElementById('tourStartBtn');
    if (tourStartBtn) {
        tourStartBtn.addEventListener('click', () => {
            if (currentMode === 'flashcard') {
                startTour(getDynamicFlashcardTourSteps());
            } else {
                startTour(getDynamicTourSteps());
            }
        });
    }

    // Fechar tour com tecla Esc
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && tourPopover && tourPopover.classList.contains('active')) {
            endTour();
        }
    });

    // Iniciar tour automaticamente no primeiro acesso à tela de Estudo
    const scheduleAutoTour = () => {
        if (!localStorage.getItem(STORAGE_KEY_TOUR)) {
            setTimeout(() => {
                if (currentMode !== 'flashcard' && !localStorage.getItem(STORAGE_KEY_TOUR)) {
                    startTour(getDynamicTourSteps());
                }
            }, 600);
        }
    };
    if (mainImage && mainImage.complete) {
        scheduleAutoTour();
    } else if (mainImage) {
        mainImage.addEventListener('load', scheduleAutoTour, { once: true });
    } else {
        scheduleAutoTour();
    }
});
