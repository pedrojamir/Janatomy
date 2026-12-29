document.addEventListener('DOMContentLoaded', function() {
    const mainImage = document.getElementById('mainImage');
    const interactiveArea = document.getElementById('interactiveArea');
    const viewer = document.getElementById('main-viewer');
    const boundary = document.getElementById('boundary-container');
    const svg = document.getElementById('lines-svg');
    const labelTransforms = {};
    const clickCounts = {};
    let currentFontSize = 12;
    let currentMode = 'study';

    function initialize() {
        const isMobileInit = window.innerWidth <= 768;
        document.querySelectorAll('.marker').forEach(m => {
            m.style.top = m.dataset.top + '%';
            m.style.left = m.dataset.left + '%';
            if (!labelTransforms[m.id]) {
                if (isMobileInit) {
                    const leftPct = parseFloat(m.dataset.left || '50');
                    const topPct = parseFloat(m.dataset.top || '50');
                    labelTransforms[m.id] = {
                        x: leftPct > 55 ? -130 : 18,
                        y: topPct < 35 ? 20 : -38
                    };
                } else {
                    labelTransforms[m.id] = { x: 50, y: -45 };
                }
            }
            updateLabelPosition(m.id);
            const label = m.querySelector('.marker-label');
            if (label) {
                label.style.lineHeight = '1.4';
                label.style.fontSize = currentFontSize + 'px';
                const padV = Math.max(5, Math.round(currentFontSize * 0.65));
                const padH = Math.max(10, Math.round(currentFontSize * 1.15));
                label.style.padding = `${padV}px ${padH}px`;
            }
                        
                        // --- ATIVAÇÃO DOS EFEITOS DE HOVER ---
                        label.addEventListener('pointerenter', () => m.classList.add('highlight'));
                        label.addEventListener('pointerleave', () => m.classList.remove('highlight'));
                        
                        label.addEventListener('pointerdown', startDrag);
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
        scheduleAutoTour();
    }

    function updateLabelPosition(id) {
        const label = document.querySelector(`#${id} .marker-label`);
        if (!label) return;
        label.style.setProperty('--tx', labelTransforms[id].x + 'px');
        label.style.setProperty('--ty', labelTransforms[id].y + 'px');
    }

    // FUNÇÃO DE INTERSECÇÃO: DETETA A BORDA DA CAIXA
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

    // Função auxiliar para resolver variáveis CSS
    function resolveCssVar(cssVarName) {
        return getComputedStyle(document.documentElement).getPropertyValue(cssVarName).trim();
    }

    function updateLine(id) {
        const marker = document.getElementById(id);
        const line = document.getElementById('line-' + id);
        if (!marker || !marker.classList.contains('active')) { if (line) line.style.opacity = '0'; return; }
        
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
                lineColor = "#10B981"; // Green for correct
            } else if (flashInput.classList.contains('incorrect')) {
                lineColor = "#EF4444"; // Red for incorrect
            } else {
                // If not yet checked, retain the study mode color from the marker's label border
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

    // ARRASTE ULTRA FLUIDO COM TRAVA NO MENU LATERAL
    let isDragging = false, currentLabel = null, startX, startY, initialTransform;
    let cachedRBound, cachedRArea; // Cache boundary and area rects

    function startDrag(e) {
        if (currentMode !== 'study') return;
        isDragging = true; 
        currentLabel = e.target.closest('.marker-label');
        if (!currentLabel) return;
        currentLabel.setPointerCapture(e.pointerId);
        currentLabel.classList.add('dragging');
        startX = e.clientX; startY = e.clientY;
        const id = currentLabel.parentElement.id;
        initialTransform = { ...labelTransforms[id] };
        
        // Cache bounding client rects here as they don't change during drag
        cachedRBound = boundary.getBoundingClientRect(); // .boundary-container
        cachedRArea = interactiveArea.getBoundingClientRect(); // #interactiveArea

        currentLabel.addEventListener('pointermove', onDrag);
        currentLabel.addEventListener('pointerup', stopDrag);
    }

    function onDrag(e) {
        if (!isDragging || !currentLabel) return;
        const id = currentLabel.parentElement.id;
        
        // Calculate raw new transform values (offsets from initial position)
        let newTx = initialTransform.x + (e.clientX - startX);
        let newTy = initialTransform.y + (e.clientY - startY);

        const rLabel = currentLabel.getBoundingClientRect(); // Get label's current dimensions
        const markerParent = currentLabel.parentElement;

        // Get the marker's original position (top-left of the marker div) relative to the interactiveArea
        const markerOriginalLeftPx = (parseFloat(markerParent.dataset.left) / 100) * cachedRArea.width;
        const markerOriginalTopPx = (parseFloat(markerParent.dataset.top) / 100) * cachedRArea.height;

        // Determine effective draggable area boundaries in global coordinates
        const mainElement = document.querySelector('main');
        const mainStyle = window.getComputedStyle(mainElement);
        const isMobileLayout = mainStyle.flexDirection === 'column';

        let effectiveMinX = cachedRBound.left;
        let effectiveMaxX = cachedRBound.right;
        let effectiveMinY = cachedRBound.top;
        let effectiveMaxY = cachedRBound.bottom;

        if (!isMobileLayout) {
            // On desktop, restrict dragging from going under the controls-section
            const controlsSection = document.querySelector('.controls-section');
            const rControls = controlsSection.getBoundingClientRect();
            effectiveMaxX = rControls.left; // The label's right edge cannot cross the left edge of controls-section
        }

        // Calculate the effective global position of the label's top-left corner
        // This takes into account the marker's original position within interactiveArea
        // and the current transform offsets (newTx, newTy).
        let labelProjectedGlobalLeft = cachedRArea.left + markerOriginalLeftPx + newTx;
        let labelProjectedGlobalTop = cachedRArea.top + markerOriginalTopPx + newTy;

        // Clamp the label's projected global position within the determined boundaries
        let clampedLabelGlobalLeft = Math.max(effectiveMinX, Math.min(effectiveMaxX - rLabel.width, labelProjectedGlobalLeft));
        let clampedLabelGlobalTop = Math.max(effectiveMinY, Math.min(effectiveMaxY - rLabel.height, labelProjectedGlobalTop));

        // Convert clamped global position back to transform offsets (newTx, newTy)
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
        currentLabel.releasePointerCapture(e.pointerId);
        currentLabel.removeEventListener('pointermove', onDrag);
        currentLabel.removeEventListener('pointerup', stopDrag);
    }

    // --- PROGRESSO E AÇÕES RÁPIDAS DO MENU LATERAL ---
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

    // --- RESTO DAS FUNÇÕES ---
    document.querySelectorAll('.checklist a').forEach(link => {
        const id = link.dataset.target;
        clickCounts[id] = 0;
        link.addEventListener('click', (e) => {
            e.preventDefault();
            if (currentMode !== 'study') return;
            const marker = document.getElementById(id);
            clickCounts[id]++;
            marker.classList.remove('active', 'dificil', 'razoavel', 'facil');
            link.classList.remove('active', 'dificil', 'razoavel', 'facil');
            if (clickCounts[id] >= 4) {
                clickCounts[id] = 0; 
                document.getElementById('info-panel').classList.add('hidden');
                marker.removeAttribute('data-difficulty-color');
                marker.removeAttribute('data-difficulty-shadow');
                
                // Sincroniza a aba clínica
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
                } else { // clickCounts[id] === 1 (default or red)
                    marker.classList.add('dificil');
                    link.classList.add('dificil');
                    marker.dataset.difficultyColor = 'var(--cor-dificil)';
                    marker.dataset.difficultyShadow = 'var(--cor-dificil-shadow)';
                }
                document.getElementById('info-panel').classList.remove('hidden');
                document.getElementById('info-title').textContent = link.textContent;
                document.getElementById('info-text').textContent = link.dataset.info;
                
                // Atualiza a aba clínica com a estrutura ativa selecionada
                window.updateClinicalCorrelation(id);
            }
            updateStudyProgress();
            setTimeout(() => updateLine(id), 10);
        });
    });

    const btnShowAll = document.getElementById('btnShowAll');
    if (btnShowAll) {
        btnShowAll.addEventListener('click', () => {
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
        });
    }

    const btnClearAll = document.getElementById('btnClearAll');
    if (btnClearAll) {
        btnClearAll.addEventListener('click', () => {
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
            const infoPanel = document.getElementById('info-panel');
            if (infoPanel) infoPanel.classList.add('hidden');
            updateStudyProgress();
            syncClinicalTabState();
        });
    }
    updateStudyProgress();

    // Helper function to scroll to an element and center it horizontally and vertically
    function scrollToElement(element) {
        const imageSection = document.querySelector('.image-section'); // The scrollable container
        const elementRect = element.getBoundingClientRect();
        const containerRect = imageSection.getBoundingClientRect();

        // Calculate scroll position to center the element
        const scrollLeft = elementRect.left + imageSection.scrollLeft - containerRect.left - (containerRect.width / 2) + (elementRect.width / 2);
        const scrollTop = elementRect.top + imageSection.scrollTop - containerRect.top - (containerRect.height / 2) + (elementRect.height / 2);

        imageSection.scrollTo({
            left: scrollLeft,
            top: scrollTop,
            behavior: 'smooth'
        });
    }



    // --- NORMALIZAÇÃO E CORREÇÃO INTELIGENTE DE ANATOMIA ---
    function normalizeAnatomyText(str) {
        let s = String(str || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[.,;:/\-_]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        // Abreviações anatômicas comuns
        s = s
            .replace(/^ve$/, 'ventriculo esquerdo')
            .replace(/^vd$/, 'ventriculo direito')
            .replace(/^ae$/, 'atrio esquerdo')
            .replace(/^ad$/, 'atrio direito')
            .replace(/\ba\b/g, 'arteria')
            .replace(/\bart\b/g, 'arteria')
            .replace(/\bv\b/g, 'veia')
            .replace(/\brr\b/g, 'ramos')
            .replace(/\br\b/g, 'ramo')
            .replace(/\bivp\b/g, 'interventricular posterior')
            .replace(/\bpost\b/g, 'posterior')
            .replace(/\besq\b/g, 'esquerda')
            .replace(/\bdir\b/g, 'direita');
        return s.replace(/\s+/g, ' ').trim();
    }

    function levenshteinDist(a, b) {
        if (a === b) return 0;
        if (!a.length) return b.length;
        if (!b.length) return a.length;
        const m = a.length, n = b.length;
        let prev = Array.from({ length: n + 1 }, (_, j) => j);
        for (let i = 1; i <= m; i++) {
            const curr = [i];
            for (let j = 1; j <= n; j++) {
                const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
            }
            prev = curr;
        }
        return prev[n];
    }

    function checkAnatomyMatch(userRaw, targetRaw) {
        const u = normalizeAnatomyText(userRaw);
        const t = normalizeAnatomyText(targetRaw);
        if (!u) return { ok: false, exact: false };
        if (u === t) return { ok: true, exact: true };
        // Tolerância a 1 erro de digitação em nomes com >= 6 caracteres
        if (t.length >= 6 && levenshteinDist(u, t) <= 1) {
            return { ok: true, exact: false };
        }
        return { ok: false, exact: false };
    }

    let activeFlashcardInput = null;
    const hintStageByMarker = {};

    function updateFlashcardCounter() {
        const inputs = Array.from(document.querySelectorAll('.flashcard-input'));
        const filled = inputs.filter(i => i.value.trim().length > 0).length;
        const pill = document.getElementById('flashcard-progress-pill');
        if (pill) pill.textContent = `${filled} / ${inputs.length} preenchidas`;
    }

    function buildInitialsMask(name) {
        return name.split(/\s+/).map(word => {
            if (word.length <= 2) return word;
            return word[0] + '·'.repeat(Math.min(5, word.length - 1));
        }).join(' ');
    }

    document.getElementById('flashcardBtn').addEventListener('click', () => {
        if (window.innerWidth <= 768) {
            startMobileFlashcardDeck();
            return;
        }
        const actives = document.querySelectorAll('.marker.active');
        if (actives.length === 0) { document.getElementById('warning-modal').style.display = 'flex'; return; }
        currentMode = 'flashcard';
        document.getElementById('tabs-wrapper').classList.add('hidden');
        document.getElementById('flashcard-controls').classList.remove('hidden');
        const hintBox = document.getElementById('flashcard-hint-box');
        if (hintBox) { hintBox.classList.add('hidden'); hintBox.innerHTML = ''; }
        const retryBtn = document.getElementById('retryWrongBtn');
        if (retryBtn) retryBtn.classList.add('hidden');
        const showBtn = document.getElementById('showAnswersBtn');
        if (showBtn) showBtn.classList.add('hidden');
        const scoreEl = document.getElementById('score-display');
        if (scoreEl) scoreEl.classList.add('hidden');

        const willAutoStartTour = !localStorage.getItem('tour-flashcards-auto-v3');
        if (willAutoStartTour) {
            setTimeout(() => {
                if (currentMode === 'flashcard' && !localStorage.getItem('tour-flashcards-auto-v3')) {
                    launchStudyTour(true);
                }
            }, 420);
        }

        const isMobile = window.innerWidth <= 768;
        const inputsToProcess = [];

        actives.forEach(m => {
            const label = m.querySelector('.marker-label');
            label.style.visibility = 'hidden';
            const rLabel = label.getBoundingClientRect(); 
            const rArea = interactiveArea.getBoundingClientRect();
            
            const input = document.createElement('textarea');
            input.className = 'flashcard-input';
            input.rows = 2;
            input.placeholder = 'Digite aqui...';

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
            hintStageByMarker[m.id] = 0;

            const boxW = Math.max(rLabel.width, isMobile ? 132 : 120);
            const boxH = Math.max(rLabel.height, isMobile ? 48 : 42);
            let posX = (rLabel.left - rArea.left);
            let posY = (rLabel.top - rArea.top);
            // Garante que a caixa não saia para fora da imagem no celular
            posX = Math.max(4, Math.min(rArea.width - boxW - 4, posX));
            posY = Math.max(4, Math.min(rArea.height - boxH - 4, posY));

            input.style.left = posX + 'px';
            input.style.top = posY + 'px';
            input.style.width = boxW + 'px'; 
            input.style.height = boxH + 'px';
            input.style.fontSize = (isMobile ? 16 : currentFontSize) + 'px';

            input.addEventListener('focus', () => {
                activeFlashcardInput = input;
            });

            input.addEventListener('input', () => {
                updateFlashcardCounter();
            });

            // Enter avança para a próxima caixa vazia (ou valida se todas estiverem preenchidas)
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const allInputs = Array.from(document.querySelectorAll('.flashcard-input:not([disabled])'));
                    const idx = allInputs.indexOf(input);
                    const nextEmpty = allInputs.slice(idx + 1).find(el => !el.value.trim()) || allInputs[idx + 1];
                    if (nextEmpty) {
                        scrollToElement(nextEmpty);
                        nextEmpty.focus();
                    } else {
                        input.blur();
                        document.getElementById('checkBtn')?.click();
                    }
                }
            });

            input.addEventListener('paste', (e) => {
                e.preventDefault();
                if (typeof Auth !== 'undefined' && Auth.showToast) {
                    Auth.showToast("Colar texto está desativado no Modo Flashcard.", "warning");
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

        updateFlashcardCounter();

        // Só foca automaticamente se o tour NÃO for abrir agora (evita teclado/zoom colidindo com o tour no iPhone)
        if (inputsToProcess.length > 0 && !willAutoStartTour) {
            let targetInput = inputsToProcess[0];
            if (lastSelectedStructureId) {
                const preferredInput = inputsToProcess.find(inp => inp.dataset.markerId === lastSelectedStructureId);
                if (preferredInput) targetInput = preferredInput;
            }
            activeFlashcardInput = targetInput;
            scrollToElement(targetInput);
            if (!isMobile) targetInput.focus();
        }

        setTimeout(updateAllLines, 50);
    });

    // Botão Dica progressiva (1º clique iniciais, 2º clique descrição anatômica)
    const hintBtn = document.getElementById('hintBtn');
    if (hintBtn) {
        hintBtn.addEventListener('click', () => {
            const inputs = Array.from(document.querySelectorAll('.flashcard-input:not([disabled])'));
            if (inputs.length === 0) return;
            const target = (activeFlashcardInput && !activeFlashcardInput.disabled && document.body.contains(activeFlashcardInput))
                ? activeFlashcardInput
                : (inputs.find(i => !i.value.trim()) || inputs[0]);
            const id = target.dataset.markerId;
            const name = target.dataset.correctAnswer || '';
            const link = document.querySelector(`.checklist a[data-target="${id}"]`);
            const info = link ? link.dataset.info : '';

            hintStageByMarker[id] = (hintStageByMarker[id] || 0) + 1;
            const stage = hintStageByMarker[id];
            const hintBox = document.getElementById('flashcard-hint-box');
            if (hintBox) {
                if (stage === 1) {
                    hintBox.innerHTML = `<strong>Dica (Iniciais):</strong> ${buildInitialsMask(name)}`;
                } else {
                    hintBox.innerHTML = `<strong>Dica:</strong> ${buildInitialsMask(name)}${info ? `<br><span style="color: var(--text-muted);">${info}</span>` : ''}`;
                }
                hintBox.classList.remove('hidden');
            }
            scrollToElement(target);
            target.classList.add('tour-highlight');
            setTimeout(() => target.classList.remove('tour-highlight'), 900);
        });
    }

    document.getElementById('checkBtn').addEventListener('click', () => {
        let correct = 0;
        const inputs = document.querySelectorAll('.flashcard-input');
        const total = inputs.length;
        const structureDetails = {};
        document.getElementById('showAnswersBtn')?.classList.add('hidden');
        document.getElementById('retryWrongBtn')?.classList.add('hidden');

        inputs.forEach(inp => {
            const marker = document.getElementById(inp.dataset.markerId);
            marker.classList.remove('flash-neutral', 'flash-correct', 'flash-incorrect');
            inp.classList.remove('neutral', 'correct', 'incorrect', 'almost');
            const structName = inp.dataset.correctAnswer.trim();
            const res = checkAnatomyMatch(inp.value, structName);
            structureDetails[structName] = res.ok ? 100 : 0;

            if (res.ok) {
                inp.classList.add('correct');
                marker.classList.add('flash-correct');
                inp.disabled = true;
                correct++;
            } else {
                inp.classList.add('incorrect');
                marker.classList.add('flash-incorrect');
                document.getElementById('showAnswersBtn')?.classList.remove('hidden');
                document.getElementById('retryWrongBtn')?.classList.remove('hidden');
            }
            updateLine(marker.id);
        });

        const wrong = total - correct;
        if (typeof Tracker !== 'undefined') {
            Tracker.recordFlashcardSession(correct, wrong, 'sist_cardiovascular/face-diafragmatica', 'Face Diafragmática (Coração)', structureDetails);
        }
        const xpEarned = correct * 15;
        const score = document.getElementById('score-display');
        score.textContent = `Acertos: ${correct} / ${total} • +${xpEarned} XP`;
        score.classList.remove('hidden');
    });

    // Refazer apenas as erradas
    const retryWrongBtn = document.getElementById('retryWrongBtn');
    if (retryWrongBtn) {
        retryWrongBtn.addEventListener('click', () => {
            document.querySelectorAll('.revealed-answer').forEach(el => el.remove());
            const wrongInputs = Array.from(document.querySelectorAll('.flashcard-input.incorrect'));
            wrongInputs.forEach(inp => {
                inp.value = '';
                inp.disabled = false;
                inp.classList.remove('incorrect');
                const marker = document.getElementById(inp.dataset.markerId);
                if (marker) {
                    marker.classList.remove('flash-incorrect');
                    updateLine(marker.id);
                }
            });
            document.getElementById('showAnswersBtn')?.classList.add('hidden');
            retryWrongBtn.classList.add('hidden');
            const hintBox = document.getElementById('flashcard-hint-box');
            if (hintBox) hintBox.classList.add('hidden');
            updateFlashcardCounter();
            if (wrongInputs.length > 0) {
                activeFlashcardInput = wrongInputs[0];
                scrollToElement(wrongInputs[0]);
                if (window.innerWidth > 768) wrongInputs[0].focus();
            }
        });
    }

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
        activeFlashcardInput = null;
        document.getElementById('tabs-wrapper').classList.remove('hidden');
        document.getElementById('flashcard-controls').classList.add('hidden');
        document.querySelectorAll('.flashcard-input, .revealed-answer').forEach(el => el.remove());
        document.querySelectorAll('.marker').forEach(m => {
            m.classList.remove('flash-neutral', 'flash-correct', 'flash-incorrect');
            m.querySelector('.marker-label').style.visibility = 'visible';
            updateLine(m.id);
        });
    });

    window.switchTab = (e, id) => {
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        document.querySelectorAll('.tab-pill').forEach(p => p.classList.remove('active'));
        const tab = document.getElementById(id);
        if (tab) tab.classList.add('active');
        if (e && e.currentTarget) e.currentTarget.classList.add('active');
        setTimeout(updateAllLines, 20);
    };

    window.adjustFontSize = (delta) => {
        currentFontSize = Math.max(10, Math.min(22, currentFontSize + delta));
        document.querySelectorAll('.marker-label').forEach(l => {
            l.style.fontSize = currentFontSize + 'px';
            const padV = Math.max(5, Math.round(currentFontSize * 0.65));
            const padH = Math.max(10, Math.round(currentFontSize * 1.15));
            l.style.padding = `${padV}px ${padH}px`;
        });
        updateAllLines();
    };

    // --- MINI-TOUR PARA MODO FLASHCARDS ---
    const flashcardTourSteps = [
        {
            title: "Bem-vindo aos Flashcards!",
            text: "Suas caixas com os nomes sumiram! Agora, a peça anatômica apresenta campos de digitação para você testar sua memória prática e ativa.",
            target: null,
            placement: "center",
            action: () => {
                hideVirtualCursor();
                // Limpa valores e estados de simulação anteriores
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
                const score = document.getElementById('score-display');
                if (score) score.classList.add('hidden');
                const showAnswersBtn = document.getElementById('showAnswersBtn');
                if (showAnswersBtn) showAnswersBtn.classList.add('hidden');
            }
        },
        {
            title: "Como Responder",
            text: "Identifique a estrutura apontada pela linha e digite seu nome exato dentro da respectiva caixa de entrada. Veja a simulação prática abaixo:",
            target: () => {
                const inputs = document.querySelectorAll('.flashcard-input');
                return inputs.length > 0 ? inputs[0] : null;
            },
            placement: "bottom",
            noSpotlight: true,
            action: () => {
                // Limpa estados e valores para iniciar a animação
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
                const score = document.getElementById('score-display');
                if (score) score.classList.add('hidden');
                const showAnswersBtn = document.getElementById('showAnswersBtn');
                if (showAnswersBtn) showAnswersBtn.classList.add('hidden');

                const inputs = Array.from(document.querySelectorAll('.flashcard-input'));
                if (inputs.length === 0) return;
                
                const firstInput = inputs[0];
                activeTourTimeout = setTimeout(() => {
                    glideCursorTo(`.flashcard-input[data-marker-id="${firstInput.dataset.markerId}"]`, (el) => {
                        virtualCursor.classList.add('clicking');
                        if (window.innerWidth > 768) el.focus();
                        
                        activeTourTimeout = setTimeout(() => {
                            virtualCursor.classList.remove('clicking');
                            // Simula resposta incorreta no primeiro campo
                            const wrongText = "Arteria Errada";
                            let typedIndex = 0;
                            activeTourInterval = setInterval(() => {
                                if (typedIndex < wrongText.length) {
                                    el.value += wrongText[typedIndex];
                                    typedIndex++;
                                } else {
                                    clearInterval(activeTourInterval);
                                    activeTourInterval = null;
                                    
                                    // Se houver um segundo campo ativo, simula a resposta correta nele
                                    if (inputs.length > 1) {
                                        const secondInput = inputs[1];
                                        activeTourTimeout = setTimeout(() => {
                                            glideCursorTo(`.flashcard-input[data-marker-id="${secondInput.dataset.markerId}"]`, (el2) => {
                                                virtualCursor.classList.add('clicking');
                                                if (window.innerWidth > 768) el2.focus();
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
            text: "Após preencher os campos, toque em <strong>Validar Respostas</strong> para conferir seu desempenho: acertos ficarão verdes e erros ficarão vermelhos.",
            target: "#checkBtn",
            placement: "left",
            action: () => {
                // Limpa gabarito anterior e garante que as respostas estão preenchidas para a simulação
                document.querySelectorAll('.revealed-answer').forEach(el => el.remove());
                const showAnswersBtn = document.getElementById('showAnswersBtn');
                if (showAnswersBtn) showAnswersBtn.classList.add('hidden');
                
                const inputs = Array.from(document.querySelectorAll('.flashcard-input'));
                if (inputs.length > 0) {
                    inputs[0].value = "Arteria Errada";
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
            text: "Se houver respostas incorretas, o botão <strong>Gabarito</strong> ficará ativo. Toque nele para exibir o nome correto em laranja abaixo do seu erro.",
            target: "#showAnswersBtn",
            placement: "left",
            action: () => {
                // Garante o estado preenchido e validado para a simulação
                const inputs = Array.from(document.querySelectorAll('.flashcard-input'));
                if (inputs.length > 0) {
                    inputs[0].value = "Arteria Errada";
                    if (inputs.length > 1) {
                        inputs[1].value = inputs[1].dataset.correctAnswer;
                    }
                }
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

    // --- SISTEMA DE TOUR INTERATIVO PREMIUM ---
    const tourSteps = [
        {
            title: "Bem-vindo ao Estudo Interativo!",
            text: "Esta é a sua bancada de estudos práticos. Preparamos uma demonstração interativa rápida. Veja como o site funciona na prática com este guia animado!",
            target: null,
            placement: "center",
            action: (callback) => {
                // Centrado na tela, oculta cursor
                hideVirtualCursor();
                if (callback) callback();
            }
        },
        {
            title: "Peça Anatômica e Rótulos",
            text: "Aqui fica a peça real. Ao tocar ou passar sobre um ponto, a linha e a caixa se destacam. Você também pode <strong>arrastar os nomes</strong> para organizar a tela!",
            target: "#boundary-container",
            placement: "right",
            action: (callback) => {
                const labelId = 'arteria-marginal-esquerda';
                const marker = document.getElementById(labelId);
                
                // Ativa a estrutura se não estiver ativa
                if (!marker.classList.contains('active')) {
                    const link = document.querySelector(`.checklist a[data-target="${labelId}"]`);
                    if (link) link.click();
                }

                activeTourTimeout = setTimeout(() => {
                    // Glide to label and drag it
                    glideCursorTo(`#${labelId} .marker-label`, (labelEl) => {
                        let currentX = labelTransforms[labelId].x;
                        let currentY = labelTransforms[labelId].y;
                        let steps = 20;
                        const isMob = window.innerWidth <= 768;
                        const targetDragX = isMob ? 18 : -100;
                        const targetDragY = isMob ? -14 : -240;
                        let dx = (targetDragX - currentX) / steps;
                        let dy = (targetDragY - currentY) / steps;
                        let stepCount = 0;
                        
                        virtualCursor.classList.add('clicking');
                        
                        activeTourInterval = setInterval(() => {
                            if (stepCount < steps) {
                                currentX += dx;
                                currentY += dy;
                                labelTransforms[labelId] = { x: currentX, y: currentY };
                                updateLabelPosition(labelId);
                                updateLine(labelId);
                                
                                // Segue o rótulo com o cursor
                                const center = getElementCenter(labelEl);
                                virtualCursor.style.left = center.x + 'px';
                                virtualCursor.style.top = center.y + 'px';
                                
                                stepCount++;
                            } else {
                                clearInterval(activeTourInterval);
                                activeTourInterval = null;
                                virtualCursor.classList.remove('clicking');
                                if (callback) callback();
                            }
                        }, 40);
                    });
                }, 800);
            }
        },
        {
            title: "Checklist e Dificuldades",
            text: "Na lista você ativa as marcações. Toque várias vezes no mesmo item para alternar sua classificação de estudos: <br><strong style='color: var(--cor-dificil)'>Crítico</strong>, <strong style='color: var(--cor-razoavel)'>Razoável</strong>, <strong style='color: var(--cor-facil)'>Domínio</strong> ou dê um <strong>4º toque para apagar a caixa</strong>!",
            target: ".checklist",
            placement: "left",
            noSpotlight: true,
            alignTop: true,
            action: (callback) => {
                activeTourTimeout = setTimeout(() => {
                    const targetLink = '.checklist a[data-target="ventriculo-esquerdo"]';
                    glideCursorTo(targetLink, callback, 3); // Clica 3 vezes
                }, 600);
            }
        },
        {
            title: "Correlações Clínicas",
            text: "Por aqui você pode encontrar a correlação clínica da última estrutura selecionada.",
            target: "#tabs-wrapper",
            placement: "left",
            noSpotlight: true,
            blurImage: true,
            action: (callback) => {
                activeTourTimeout = setTimeout(() => {
                    const tabBtn = '.tab-pill[onclick*="tab-correlacao-clinica"]';
                    glideCursorTo(tabBtn, callback, 1); // Clica 1 vez na aba clinica
                }, 600);
            }
        }
    ];

    let currentStepIdx = 0;
    let currentStepsArray = [];
    let tourBackdrop, tourPopover;
    let virtualCursor = null;
    let activeTourInterval = null;
    let activeTourTimeout = null;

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

        // Se o tour PRINCIPAL estiver ativo e mudar de passo ou sair, desativa o modo flashcard
        // Isso evita fechar o modo se o usuário estiver apenas usando o mini-tour dos flashcards
        const resetBtn = document.getElementById('resetBtn');
        if (resetBtn && currentMode === 'flashcard' && currentStepsArray === tourSteps) {
            resetBtn.click();
        }
    }

    function glideCursorTo(selector, callback, clickCount = 0) {
        const el = document.querySelector(selector);
        if (!el) { if (callback) callback(); return; }
        
        spawnVirtualCursor();
        
        // Posição inicial no centro da tela se o cursor estava invisível
        if (virtualCursor.style.display === 'none' || !virtualCursor.style.left) {
            virtualCursor.style.left = (window.innerWidth / 2 + window.scrollX) + 'px';
            virtualCursor.style.top = (window.innerHeight / 2 + window.scrollY) + 'px';
            virtualCursor.style.display = 'block';
        }

        const center = getElementCenter(el);
        
        // Glide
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
        currentStepsArray = stepsArray || tourSteps;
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
        if (window.innerWidth <= 768) {
            document.body.classList.add('tour-mobile-active');
        }
        
        // Resetar posições arrastadas das etiquetas e fechar abas apenas se for o tour principal
        if (currentStepsArray === tourSteps) {
            labelTransforms['arteria-marginal-esquerda'] = window.innerWidth <= 768
                ? { x: 12, y: -24 }
                : { x: 50, y: -45 };
            updateLabelPosition('arteria-marginal-esquerda');
            const estTab = document.querySelector('.tab-pill[onclick*="tab-estudo"]');
            if (estTab) estTab.click();
        }

        // Se for o tour de flashcards, garante que temos pelo menos duas caixas de texto ativas para a simulação
        // Isso assegura que o aluno sempre veja tanto o feedback de erro (vermelho) quanto o de acerto (verde)
        if (currentStepsArray === flashcardTourSteps) {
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
                    input.style.fontSize = (window.innerWidth <= 768 ? 16 : currentFontSize) + 'px';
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
        
        // Remove destaques anteriores
        document.querySelectorAll('.tour-highlight').forEach(el => el.classList.remove('tour-highlight'));

        const step = currentStepsArray[currentStepIdx];

        // Se estiver voltando para os passos 1, 2 ou 3 do tour principal, garante que a aba de Estudo esteja ativa
        // Isso resolve a falha em que a lista lateral (.checklist) fica oculta ao alternar abas de ré
        if (currentStepsArray === tourSteps && currentStepIdx < 3) {
            const estTab = document.querySelector('.tab-pill[onclick*="tab-estudo"]');
            if (estTab && !estTab.classList.contains('active')) {
                estTab.click();
            }
        }

        // Gerencia o desfoque da imagem (.image-section) de acordo com o passo atual
        const imgSec = document.querySelector('.image-section');
        if (imgSec) {
            if (step.blurImage) {
                imgSec.classList.add('tour-blur-image');
            } else {
                imgSec.classList.remove('tour-blur-image');
            }
        }
        let targetEl = null;
        let positionTargetEl = null;
        if (step.target) {
            positionTargetEl = typeof step.target === 'function' ? step.target() : document.querySelector(step.target);
            if (!step.noSpotlight) {
                targetEl = positionTargetEl;
            }
        }

        // Se for o passo de boas-vindas ou se noSpotlight estiver ativo, escurece ou não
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

        // Renderiza o popover premium com cabeçalho de progresso, barra e botão de fechar ×
        const progressPercent = ((currentStepIdx + 1) / currentStepsArray.length) * 100;
        const formattedStepText = String(step.text || '').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        tourPopover.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <span style="font-size: 0.72rem; font-weight: 800; color: var(--accent); text-transform: uppercase; letter-spacing: 1.2px;">Etapa ${currentStepIdx + 1} de ${currentStepsArray.length}</span>
                <button id="tour-close-x" style="background: none; border: none; color: var(--text-muted); font-size: 1.4rem; cursor: pointer; padding: 0; line-height: 1; transition: 0.2s; font-weight: 700;">&times;</button>
            </div>
            <!-- Progress Bar -->
            <div style="width: 100%; height: 4px; background: rgba(0, 0, 0, 0.08); border-radius: 2px; margin-bottom: 14px; overflow: hidden;">
                <div style="width: ${progressPercent}%; height: 100%; background: var(--accent); transition: width 0.3s ease; border-radius: 2px;"></div>
            </div>
            <h4>${step.title}</h4>
            <p style="margin: 0 0 14px; font-size: 0.88rem; line-height: 1.5; color: var(--text-muted);">${formattedStepText}</p>
            <div class="tour-buttons" style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border); padding-top: 12px; margin-top: 8px;">
                <button class="tour-btn tour-btn-skip" id="tour-skip-btn" style="background: transparent; color: #EF4444; font-size: 0.78rem; font-weight: 700;">Pular Guia</button>
                <div style="display: flex; gap: 8px;">
                    ${currentStepIdx > 0 ? '<button class="tour-btn tour-btn-prev" id="tour-prev-btn">Voltar</button>' : ''}
                    <button class="tour-btn tour-btn-next" id="tour-next-btn" style="background: var(--accent); color: white;">${currentStepIdx === currentStepsArray.length - 1 ? 'Finalizar' : 'Avançar'}</button>
                </div>
            </div>
        `;

        // Event listeners
        document.getElementById('tour-close-x').addEventListener('click', endTour);
        document.getElementById('tour-skip-btn').addEventListener('click', endTour);
        
        document.getElementById('tour-next-btn').addEventListener('click', () => {
            if (currentStepIdx < currentStepsArray.length - 1) {
                currentStepIdx++;
                renderStep();
            } else {
                endTour();
            }
        });
        
        const prevBtn = document.getElementById('tour-prev-btn');
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                if (currentStepIdx > 0) {
                    currentStepIdx--;
                    renderStep();
                }
            });
        }

        const isMobileTour = window.innerWidth <= 768;

        // No celular, o tour usa o Bottom Sheet fixo via CSS (não tampa a peça nem sai cortado)
        if (isMobileTour) {
            if (targetEl) {
                targetEl.classList.add('tour-highlight');
            }
            if (positionTargetEl) {
                if (positionTargetEl.id === 'boundary-container') {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                    const rect = positionTargetEl.getBoundingClientRect();
                    const targetTop = Math.max(0, window.scrollY + rect.top - 72);
                    window.scrollTo({ top: targetTop, behavior: 'smooth' });
                }
            }
            tourPopover.style.left = '';
            tourPopover.style.top = '';
            tourPopover.style.position = '';
            tourPopover.style.transform = '';

            if (step.action) {
                activeTourTimeout = setTimeout(() => step.action(), 220);
            }
            return;
        }

        // Posiciona o popover no desktop
        if (positionTargetEl) {
            if (targetEl) {
                targetEl.classList.add('tour-highlight');
            }
            positionTargetEl.scrollIntoView({ behavior: 'auto', block: 'center' });

            activeTourTimeout = setTimeout(() => {
                const rTarget = positionTargetEl.getBoundingClientRect();
                
                tourPopover.style.position = 'absolute';
                tourPopover.style.transform = 'none';
                
                const forceReflow = tourPopover.offsetHeight;
                const rPopover = tourPopover.getBoundingClientRect();

                let top = window.scrollY + rTarget.top + (rTarget.height / 2) - (rPopover.height / 2);
                
                if (step.alignTop) {
                    top = window.scrollY + rTarget.top + 10;
                }
                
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
                
                if (step.action) {
                    step.action();
                }
            }, 100);
        } else {
            tourPopover.style.position = 'fixed';
            tourPopover.style.left = '50%';
            tourPopover.style.top = '50%';
            tourPopover.style.transform = 'translate(-50%, -50%)';
            
            if (step.action) {
                step.action();
            }
        }
    }

    function endTour() {
        cleanupTourActions();
        document.body.classList.remove('tour-mobile-active');
        if (tourBackdrop) {
            tourBackdrop.classList.remove('active');
            tourBackdrop.classList.remove('dimmed');
        }
        if (tourPopover) tourPopover.classList.remove('active');
        document.querySelectorAll('.tour-highlight').forEach(el => el.classList.remove('tour-highlight'));
        
        // Limpa o desfoque da imagem ao sair ou pular o tour
        const imgSec = document.querySelector('.image-section');
        if (imgSec) {
            imgSec.classList.remove('tour-blur-image');
        }

        // Se for o encerramento do tour de flashcards, limpa toda a simulação e retorna o foco para a caixa do aluno
        if (currentStepsArray === flashcardTourSteps) {
            document.querySelectorAll('.flashcard-input').forEach(inp => {
                inp.value = '';
                inp.disabled = false;
                inp.classList.remove('correct', 'incorrect', 'neutral');
                const marker = document.getElementById(inp.dataset.markerId);
                if (marker) {
                    marker.classList.remove('flash-neutral', 'flash-correct', 'flash-incorrect');
                    updateLine(marker.id);
                }
            });
            document.querySelectorAll('.revealed-answer').forEach(el => el.remove());
            
            const score = document.getElementById('score-display');
            if (score) score.classList.add('hidden');
            
            const showAnswersBtn = document.getElementById('showAnswersBtn');
            if (showAnswersBtn) showAnswersBtn.classList.add('hidden');
            const retryWrongBtnEl = document.getElementById('retryWrongBtn');
            if (retryWrongBtnEl) retryWrongBtnEl.classList.add('hidden');

            // Remove caixas e marcadores temporários criados exclusivamente para a simulação do tour
            document.querySelectorAll('.flashcard-input[data-temporary-simulation="true"]').forEach(el => el.remove());
            document.querySelectorAll('.marker[data-temporary-simulation="true"]').forEach(m => {
                m.classList.remove('active', 'flash-neutral', 'flash-correct', 'flash-incorrect');
                m.removeAttribute('data-temporary-simulation');
                m.querySelector('.marker-label').style.visibility = 'visible';
                updateLine(m.id);
            });
            updateFlashcardCounter();
            
            if (window.innerWidth > 768) {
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
        }

        const completedKey = currentMode === 'flashcard'
            ? 'tour-flashcards-auto-v2'
            : 'tour-auto-v2';
        localStorage.setItem(completedKey, 'true');
    }

    // --- GUIA HÍBRIDO: 3 SLIDES VISUAIS NO CELULAR + DRIVER.JS NO DESKTOP ---
    function launchStudyTour(isFlashcards = false) {
        if (typeof window.JanatomyTour === 'undefined') {
            startTour(isFlashcards ? flashcardTourSteps : tourSteps);
            return;
        }

        if (isFlashcards && !window.JanatomyTour.isMobile()) {
            window.JanatomyTour.start({
                storageKey: 'tour-flashcards-auto-v3',
                kicker: 'Guia · Flashcards',
                mobileSlides: window.JanatomyTour.STUDY_MOBILE_SLIDES,
                desktopSteps: [
                    {
                        popover: {
                            title: 'Modo Flashcards Ativo',
                            description: 'Digite o nome das estruturas diretamente nos campos ligados à peça. Acentos, maiúsculas e abreviações comuns (A., V., VE) são aceitas!'
                        }
                    },
                    {
                        element: '#hintBtn',
                        popover: {
                            title: 'Dica Progressiva',
                            description: 'Travou em alguma estrutura? 1º clique mostra as iniciais e o 2º exibe a dica anatômica.',
                            side: 'left'
                        }
                    },
                    {
                        element: '#checkBtn',
                        popover: {
                            title: 'Validar e Refazer Erros',
                            description: 'Pressione Enter ou clique em Validar Respostas. Se errar algo, você pode revelar o gabarito ou refazer apenas as erradas!',
                            side: 'left'
                        }
                    }
                ]
            });
            return;
        }

        window.JanatomyTour.start({
            storageKey: 'tour-auto-v3',
            kicker: 'Guia Rápido · Estudo',
            doneLabel: 'Começar a estudar',
            mobileSlides: window.JanatomyTour.STUDY_MOBILE_SLIDES,
            desktopSteps: [
                {
                    popover: {
                        title: 'Bem-vindo ao Janatomy!',
                        description: 'Explore peças anatômicas reais, classifique seu nível de domínio, pratique com Flashcards ativos e teste-se no Simulado.'
                    }
                },
                {
                    element: '#boundary-container',
                    popover: {
                        title: 'Peça Anatômica Interativa',
                        description: 'Aqui aparecem as marcações ligadas aos pontos reais. Você pode arrastar qualquer rótulo para organizar melhor a tela.',
                        side: 'right'
                    }
                },
                {
                    element: '.study-toolbar',
                    popover: {
                        title: 'Progresso e Atalhos',
                        description: 'Acompanhe quantas estruturas já marcou, ajuste o tamanho da fonte (-A / +A) ou use Mostrar / Limpar em 1 clique.',
                        side: 'left'
                    }
                },
                {
                    element: '.checklist',
                    popover: {
                        title: 'Checklist por Domínio',
                        description: 'Clique várias vezes em um item para alternar: 1º Crítico (vermelho), 2º Razoável (amarelo), 3º Domínio (verde) e 4º limpa.',
                        side: 'left'
                    }
                },
                {
                    element: '.tabs-pills',
                    popover: {
                        title: 'Correlação Clínica e Notas',
                        description: 'Alterne para Correlação Clínica para ler a aplicação médica da estrutura selecionada e salvar suas próprias anotações.',
                        side: 'left'
                    }
                },
                {
                    element: '.study-actions-bar',
                    popover: {
                        title: 'Flashcards e Simulado',
                        description: 'Quando quiser testar sua memória ativa, clique em Flashcards ou inicie o Simulado Prático cronometrado!',
                        side: 'top'
                    }
                }
            ]
        });
    }

    const tourStartBtn = document.getElementById('tourStartBtn');
    if (tourStartBtn) {
        tourStartBtn.addEventListener('click', () => {
            launchStudyTour(currentMode === 'flashcard' && window.innerWidth > 768);
        });
    }

    // Fechar tour legado com Esc se estiver aberto
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && tourPopover && tourPopover.classList.contains('active')) {
            endTour();
        }
    });

    // Iniciar tour automaticamente no primeiro acesso (v3: novo guia híbrido)
    let autoTourScheduled = false;
    function scheduleAutoTour() {
        if (autoTourScheduled) return;
        autoTourScheduled = true;
        if (!localStorage.getItem('tour-auto-v3')) {
            setTimeout(() => {
                if (currentMode !== 'flashcard' && !localStorage.getItem('tour-auto-v3')) {
                    launchStudyTour(false);
                }
            }, 450);
        }
    }

    // --- DADOS E MÉTODOS DE CORREÇÃO CLÍNICA DINÂMICA ---
    let lastSelectedStructureId = '';

    const correlacoesClinicas = {
        'arteria-marginal-esquerda': {
            title: 'Artéria Marginal Esquerda',
            text: 'Irriga a margem lateral do ventrículo esquerdo. Sua obstrução pode levar à isquemia ou infarto lateral do miocárdio.'
        },
        'ramos-ventriculares-posteriores': {
            title: 'Ramos Ventriculares Posteriores',
            text: 'Irrigam a face inferior/diafragmática dos ventrículos. Obstruções nestes ramos estão tipicamente associadas ao Infarto Agudo do Miocárdio (IAM) Inferior, caracterizado eletrocardiograficamente por elevação do segmento ST nas derivações II, III e aVF.'
        },
        'seio-coronario': {
            title: 'Seio Coronário',
            text: 'Canal venoso coletor do miocárdio. É clinicamente importante como via de acesso anatômico para procedimentos de eletrofisiologia, ablação por cateter e inserção de eletrodos em marcapassos biventriculares (terapia de ressincronização cardíaca).'
        },
        'ventriculo-esquerdo': {
            title: 'Ventrículo Esquerdo',
            text: 'Câmara de alta pressão do coração. Sobrecargas crônicas como hipertensão arterial ou estenose aórtica induzem hipertrofia ventricular esquerda (HVE). Sua disfunção sistólica ou diastólica resulta em insuficiência cardíaca congestiva.'
        },
        'auricula-esquerda': {
            title: 'Aurícula Esquerda',
            text: 'Divertículo muscular do átrio esquerdo. Em quadros de fibrilação atrial, a estase sanguínea nesta região favorece a formação de trombos, que podem se desprender como êmbolos sistêmicos e causar Acidente Vascular Cerebral (AVC) isquêmico.'
        },
        'apice-do-coracao': {
            title: 'Ápice do Coração',
            text: 'Ponta inferior e lateral do órgão, situada no 5º espaço intercostal esquerdo (linha hemiclavicular). Local de pulsação máxima (Íctus Cordis), essencial na propedêutica cardiovascular para avaliação física de desvios cardíacos.'
        },
        'veia-interventricular-posterior': {
            title: 'Veia Interventricular Posterior',
            text: 'Acompanha a artéria interventricular posterior no sulco homônimo. É utilizada na clínica médica e em cirurgias eletrofisiológicas de arritmias cardíacas como uma via anatômica de mapeamento e ablação de feixes aberrantes posterossentais.'
        }
    };

    window.updateClinicalCorrelation = (id) => {
        const card = document.getElementById('correlacao-card');
        const cardTitle = document.getElementById('correlacao-card-title');
        const cardText = document.getElementById('correlacao-card-text');
        const notesContainer = document.getElementById('anotacoes-container');
        const notesText = document.getElementById('anotacoes-texto');

        if (!card || !cardTitle || !cardText) return;

        if (id && correlacoesClinicas[id]) {
            lastSelectedStructureId = id;
            const data = correlacoesClinicas[id];
            cardTitle.textContent = data.title;
            cardText.textContent = data.text;
            
            if (notesContainer && notesText) {
                notesContainer.classList.remove('hidden');
                notesText.value = localStorage.getItem('note-' + id) || '';
            }
        } else {
            cardTitle.textContent = 'Nenhuma Estrutura Selecionada';
            cardText.innerHTML = 'Selecione uma estrutura na aba de <strong>Estudo</strong> ou toque em um pino para exibir sua respectiva correlação clínica detalhada aqui.';
            if (notesContainer) {
                notesContainer.classList.add('hidden');
            }
        }
    };

    window.saveCurrentNote = () => {
        const notesText = document.getElementById('anotacoes-texto');
        if (lastSelectedStructureId && notesText) {
            localStorage.setItem('note-' + lastSelectedStructureId, notesText.value);
        }
    };

    function syncClinicalTabState() {
        const actives = document.querySelectorAll('.checklist a.active');
        if (actives.length > 0) {
            const isLastActive = Array.from(actives).some(link => link.dataset.target === lastSelectedStructureId);
            if (isLastActive) {
                window.updateClinicalCorrelation(lastSelectedStructureId);
            } else {
                window.updateClinicalCorrelation(actives[0].dataset.target);
            }
        } else if (lastSelectedStructureId && correlacoesClinicas[lastSelectedStructureId]) {
            window.updateClinicalCorrelation(lastSelectedStructureId);
        } else {
            window.updateClinicalCorrelation('');
        }
    }

    function loadLastSimuladoResult() {
        const card = document.getElementById('last-simulado-card');
        if (!card) return;

        const rawData = localStorage.getItem('simulado-last-score');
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
                console.error("Erro ao analisar pontuação anterior do simulado:", e);
            }
        } else {
            card.classList.add('hidden');
        }
    }

    // ==========================================
    // EXPERIÊNCIA NATIVA MOBILE (PINOS 1-7, FLASHCARDS 1-POR-1 ANKI, BOTTOM NAV)
    // ==========================================
    let mobilePinsEnabled = window.innerWidth <= 768;
    const pinModeToggleBtn = document.getElementById('pinModeToggleBtn');
    const mobilePinBanner = document.getElementById('mobile-pin-banner');
    const mpbNum = document.getElementById('mpb-num');
    const mpbName = document.getElementById('mpb-name');
    const mpbClinicBtn = document.getElementById('mpb-clinic-btn');
    const mobileFlashDeckEl = document.getElementById('mobile-flashcard-deck');
    const mobileBottomNav = document.getElementById('mobile-bottom-nav');

    function escapeMobileHtml(str) {
        return String(str || '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function applyMobilePinsMode() {
        const isMob = window.innerWidth <= 768;
        if (isMob && mobilePinsEnabled && !document.body.classList.contains('mobile-flash-deck-active')) {
            document.body.classList.add('mobile-pins-mode');
            if (pinModeToggleBtn) pinModeToggleBtn.textContent = 'Aa · Ver nomes';
        } else {
            document.body.classList.remove('mobile-pins-mode');
            if (pinModeToggleBtn) pinModeToggleBtn.textContent = '123 · Pinos';
            if (mobilePinBanner) mobilePinBanner.classList.add('hidden');
            updateAllLines();
        }
    }

    function focusMobilePin(markerId) {
        if (window.innerWidth > 768 || !mobilePinsEnabled) return;
        document.querySelectorAll('.marker.pin-focused').forEach(el => el.classList.remove('pin-focused'));
        const marker = document.getElementById(markerId);
        const link = document.querySelector(`.checklist a[data-target="${markerId}"]`);
        if (!marker || !link) return;

        marker.classList.add('pin-focused');
        const num = marker.dataset.num || link.dataset.num || '';
        const name = marker.querySelector('.marker-label')?.textContent.trim() || '';
        if (mpbNum) mpbNum.textContent = num;
        if (mpbName) mpbName.textContent = name;
        if (mobilePinBanner) mobilePinBanner.classList.remove('hidden');

        window.updateClinicalCorrelation(markerId);
    }

    // Injeta os números (1 a 7) nas linhas do checklist e vincula toque direto nos pinos
    function initMobilePinsAndNav() {
        document.querySelectorAll('.checklist a[data-num]').forEach(link => {
            if (!link.querySelector('.checklist-num-badge')) {
                const badge = document.createElement('span');
                badge.className = 'checklist-num-badge';
                badge.textContent = link.dataset.num;
                link.insertBefore(badge, link.firstChild);
            }
            link.addEventListener('click', () => {
                if (window.innerWidth <= 768 && mobilePinsEnabled) {
                    setTimeout(() => focusMobilePin(link.dataset.target), 10);
                }
            });
        });

        document.querySelectorAll('.marker').forEach(marker => {
            const dot = marker.querySelector('.marker-dot');
            if (!dot) return;
            dot.addEventListener('click', (e) => {
                if (window.innerWidth > 768 || !mobilePinsEnabled || currentMode === 'flashcard') return;
                e.stopPropagation();
                focusMobilePin(marker.id);
                const link = document.querySelector(`.checklist a[data-target="${marker.id}"]`);
                if (link) {
                    // Destaca a estrutura e exibe o painel de informação abaixo
                    const infoPanel = document.getElementById('info-panel');
                    const infoTitle = document.getElementById('info-title');
                    const infoText = document.getElementById('info-text');
                    if (infoPanel && infoTitle && infoText) {
                        infoTitle.textContent = marker.querySelector('.marker-label')?.textContent.trim() || '';
                        infoText.textContent = link.dataset.info || '';
                        infoPanel.classList.remove('hidden');
                    }
                }
            });
        });

        if (pinModeToggleBtn) {
            pinModeToggleBtn.addEventListener('click', () => {
                mobilePinsEnabled = !mobilePinsEnabled;
                applyMobilePinsMode();
            });
        }

        if (mpbClinicBtn) {
            mpbClinicBtn.addEventListener('click', () => {
                switchMobileNav('clinica');
            });
        }

        if (mobileBottomNav) {
            mobileBottomNav.querySelectorAll('.mbn-btn[data-nav]').forEach(btn => {
                if (btn.tagName === 'A') return; // Simulado navega direto
                btn.addEventListener('click', () => {
                    switchMobileNav(btn.dataset.nav);
                });
            });
        }

        applyMobilePinsMode();
    }

    function setBottomNavActive(navKey) {
        if (!mobileBottomNav) return;
        mobileBottomNav.querySelectorAll('.mbn-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.nav === navKey);
        });
    }

    function switchMobileNav(navKey) {
        if (navKey === 'flashcards') {
            startMobileFlashcardDeck();
            return;
        }
        exitMobileFlashcardDeck();
        setBottomNavActive(navKey);

        const tabsWrapper = document.getElementById('tabs-wrapper');
        if (tabsWrapper) tabsWrapper.classList.remove('hidden');

        if (navKey === 'clinica') {
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            const clinTab = document.getElementById('tab-correlacao-clinica');
            if (clinTab) clinTab.classList.add('active');
            syncClinicalTabState();
        } else {
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            const estTab = document.getElementById('tab-estudo');
            if (estTab) estTab.classList.add('active');
        }
    }

    // --- ENGINE DE FLASHCARDS 1-POR-1 MOBILE (DIGITAR + VIRAR CARTA ANKI) ---
    let mDeck = [];
    let mDeckIdx = 0;
    let mDeckSubMode = 'type'; // 'type' | 'anki'
    let mDeckCorrect = 0;
    let mDeckWrong = 0;
    let mDeckWrongItems = [];
    let mDeckStructDetails = {};
    let mDeckHintStage = 0;
    let mDeckAnswered = false;
    let mDeckRevealed = false;
    let mDeckIsRetry = false;

    function collectDeckItems(customSubset = null) {
        if (Array.isArray(customSubset) && customSubset.length > 0) {
            return [...customSubset];
        }
        const activeMarkers = Array.from(document.querySelectorAll('.marker.active'));
        const sourceMarkers = activeMarkers.length > 0
            ? activeMarkers
            : Array.from(document.querySelectorAll('.marker'));

        return sourceMarkers.map(m => {
            const link = document.querySelector(`.checklist a[data-target="${m.id}"]`);
            return {
                id: m.id,
                name: m.querySelector('.marker-label')?.textContent.trim() || '',
                info: link ? (link.dataset.info || '') : ''
            };
        });
    }

    function startMobileFlashcardDeck(customSubset = null) {
        mDeckIsRetry = Array.isArray(customSubset) && customSubset.length > 0;
        mDeck = collectDeckItems(customSubset).sort(() => Math.random() - 0.5);
        mDeckIdx = 0;
        mDeckCorrect = 0;
        mDeckWrong = 0;
        mDeckWrongItems = [];
        mDeckStructDetails = {};
        mDeckHintStage = 0;
        mDeckAnswered = false;
        mDeckRevealed = false;

        currentMode = 'flashcard';
        document.body.classList.add('mobile-flash-deck-active');
        document.body.classList.remove('mobile-pins-mode');
        document.getElementById('tabs-wrapper').classList.add('hidden');
        document.getElementById('flashcard-controls').classList.add('hidden');
        if (mobileFlashDeckEl) mobileFlashDeckEl.classList.remove('hidden');
        setBottomNavActive('flashcards');

        window.scrollTo({ top: 0, behavior: 'smooth' });
        renderMobileFlashcardCard();
    }

    function exitMobileFlashcardDeck() {
        currentMode = 'study';
        document.body.classList.remove('mobile-flash-deck-active');
        document.querySelectorAll('.marker').forEach(m => {
            m.classList.remove('deck-target', 'deck-correct', 'deck-wrong');
        });
        if (mobileFlashDeckEl) {
            mobileFlashDeckEl.classList.add('hidden');
            mobileFlashDeckEl.innerHTML = '';
        }
        document.getElementById('flashcard-controls').classList.add('hidden');
        document.getElementById('tabs-wrapper').classList.remove('hidden');
        applyMobilePinsMode();
    }

    function highlightDeckMarker(markerId, stateClass = '') {
        document.querySelectorAll('.marker').forEach(m => {
            m.classList.remove('deck-target', 'deck-correct', 'deck-wrong');
        });
        const target = document.getElementById(markerId);
        if (target) {
            target.classList.add('deck-target');
            if (stateClass) target.classList.add(stateClass);
        }
    }

    function renderMobileFlashcardCard() {
        if (!mobileFlashDeckEl) return;

        if (mDeckIdx >= mDeck.length) {
            renderMobileFlashcardSummary();
            return;
        }

        const item = mDeck[mDeckIdx];
        mDeckHintStage = 0;
        mDeckAnswered = false;
        mDeckRevealed = false;
        highlightDeckMarker(item.id);

        const total = mDeck.length;
        const pctBar = Math.round((mDeckIdx / total) * 100);
        const xpNow = mDeckCorrect * 20;

        mobileFlashDeckEl.innerHTML = `
            <div class="mflash-top">
                <span class="mflash-counter">Carta ${mDeckIdx + 1} de ${total}</span>
                <span class="mflash-xp">⚡ +${xpNow} XP</span>
            </div>
            <div class="mflash-progress-track">
                <div class="mflash-progress-fill" style="width:${pctBar}%;"></div>
            </div>
            <div class="mflash-mode-switch">
                <button type="button" class="mflash-mode-btn ${mDeckSubMode === 'type' ? 'active' : ''}" data-sm="type">Digitar</button>
                <button type="button" class="mflash-mode-btn ${mDeckSubMode === 'anki' ? 'active' : ''}" data-sm="anki">Virar Carta (Anki)</button>
            </div>
            <div class="mflash-card" id="mflash-card-body"></div>
        `;

        mobileFlashDeckEl.querySelectorAll('.mflash-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                mDeckSubMode = btn.dataset.sm;
                renderMobileCardBody(item);
                mobileFlashDeckEl.querySelectorAll('.mflash-mode-btn').forEach(b => {
                    b.classList.toggle('active', b.dataset.sm === mDeckSubMode);
                });
            });
        });

        renderMobileCardBody(item);
    }

    function renderMobileCardBody(item) {
        const body = document.getElementById('mflash-card-body');
        if (!body) return;

        if (mDeckSubMode === 'anki') {
            body.innerHTML = `
                <p class="mflash-prompt">Qual é a estrutura marcada com <strong>?</strong> na peça acima?</p>
                <div id="mflash-anki-area">
                    <button type="button" id="mflash-reveal-btn" class="btn-action btn-primary" style="margin-top:0;">Mostrar Resposta</button>
                </div>
            `;
            document.getElementById('mflash-reveal-btn').addEventListener('click', () => {
                mDeckRevealed = true;
                const area = document.getElementById('mflash-anki-area');
                if (!area) return;
                area.innerHTML = `
                    <div class="mflash-anki-reveal">
                        <h4>${escapeMobileHtml(item.name)}</h4>
                        <p>${escapeMobileHtml(item.info)}</p>
                    </div>
                    <div style="font-size:0.75rem;font-weight:700;color:var(--text-muted);text-align:center;margin:10px 0 6px;">Como você se saiu?</div>
                    <div class="mflash-anki-grade">
                        <button type="button" class="mflash-grade-btn err" data-grade="err">Errei</button>
                        <button type="button" class="mflash-grade-btn mid" data-grade="mid">Quase</button>
                        <button type="button" class="mflash-grade-btn ok" data-grade="ok">Acertei</button>
                    </div>
                `;
                area.querySelectorAll('.mflash-grade-btn').forEach(gBtn => {
                    gBtn.addEventListener('click', () => {
                        const grade = gBtn.dataset.grade;
                        if (grade === 'ok') {
                            mDeckCorrect++;
                            mDeckStructDetails[item.name] = true;
                            highlightDeckMarker(item.id, 'deck-correct');
                        } else {
                            mDeckWrong++;
                            mDeckStructDetails[item.name] = false;
                            if (!mDeckWrongItems.some(w => w.id === item.id)) mDeckWrongItems.push(item);
                            highlightDeckMarker(item.id, 'deck-wrong');
                        }
                        setTimeout(() => {
                            mDeckIdx++;
                            renderMobileFlashcardCard();
                        }, 260);
                    });
                });
            });
            return;
        }

        // Modo Digitar (com correção inteligente + Dica)
        body.innerHTML = `
            <p class="mflash-prompt">Qual é a estrutura marcada com <strong>?</strong> na peça?</p>
            <input type="text" id="mflash-type-input" class="mflash-input" placeholder="Digite o nome (ex: VE, A. marginal...)" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
            <div id="mflash-hint-slot" class="mflash-hint hidden"></div>
            <div id="mflash-feedback-slot" class="hidden"></div>
            <button type="button" id="mflash-check-btn" class="btn-action btn-primary" style="margin-top:0;">Validar Resposta</button>
            <div class="mflash-row-2" id="mflash-sub-actions">
                <button type="button" id="mflash-hint-btn" class="btn-action btn-hint" style="margin-top:0;padding:11px;">💡 Dica</button>
                <button type="button" id="mflash-skip-btn" class="btn-action" style="margin-top:0;padding:11px;background:var(--bg-card);border:1px solid var(--border);color:var(--text-muted);">Pular</button>
            </div>
        `;

        const inp = document.getElementById('mflash-type-input');
        const checkBtnMob = document.getElementById('mflash-check-btn');
        const hintBtnMob = document.getElementById('mflash-hint-btn');
        const skipBtnMob = document.getElementById('mflash-skip-btn');
        const hintSlot = document.getElementById('mflash-hint-slot');
        const feedbackSlot = document.getElementById('mflash-feedback-slot');

        function handleTypeSubmit(skipped = false) {
            if (mDeckAnswered) {
                mDeckIdx++;
                renderMobileFlashcardCard();
                return;
            }
            mDeckAnswered = true;
            inp.disabled = true;
            const userVal = inp.value.trim();
            const matched = !skipped && checkAnatomyMatch(userVal, item.name);

            feedbackSlot.classList.remove('hidden');
            if (matched) {
                mDeckCorrect++;
                mDeckStructDetails[item.name] = true;
                highlightDeckMarker(item.id, 'deck-correct');
                feedbackSlot.className = 'mflash-feedback correct';
                feedbackSlot.innerHTML = `✓ Correto! <strong>${escapeMobileHtml(item.name)}</strong> (+20 XP)`;
            } else {
                mDeckWrong++;
                mDeckStructDetails[item.name] = false;
                if (!mDeckWrongItems.some(w => w.id === item.id)) mDeckWrongItems.push(item);
                highlightDeckMarker(item.id, 'deck-wrong');
                feedbackSlot.className = 'mflash-feedback wrong';
                feedbackSlot.innerHTML = `✗ Resposta correta: <strong>${escapeMobileHtml(item.name)}</strong><br><span style="font-weight:600;opacity:0.9;">${escapeMobileHtml(item.info)}</span>`;
            }

            checkBtnMob.textContent = mDeckIdx === mDeck.length - 1 ? 'Ver Resultado' : 'Próxima Carta →';
            const subAct = document.getElementById('mflash-sub-actions');
            if (subAct) subAct.classList.add('hidden');
        }

        checkBtnMob.addEventListener('click', () => handleTypeSubmit(false));
        skipBtnMob.addEventListener('click', () => handleTypeSubmit(true));
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleTypeSubmit(false);
            }
        });

        hintBtnMob.addEventListener('click', () => {
            mDeckHintStage = Math.min(2, mDeckHintStage + 1);
            hintSlot.classList.remove('hidden');
            if (mDeckHintStage === 1) {
                hintSlot.innerHTML = `<strong>Iniciais:</strong> ${escapeMobileHtml(buildInitialsMask(item.name))}`;
            } else {
                hintSlot.innerHTML = `<strong>Dica anatômica:</strong> ${escapeMobileHtml(item.info || buildInitialsMask(item.name))}`;
            }
        });
    }

    function renderMobileFlashcardSummary() {
        document.querySelectorAll('.marker').forEach(m => {
            m.classList.remove('deck-target', 'deck-correct', 'deck-wrong');
        });
        const total = mDeckCorrect + mDeckWrong;
        const pct = total > 0 ? Math.round((mDeckCorrect / total) * 100) : 0;
        const xpTotal = mDeckCorrect * 20;

        if (!mDeckIsRetry && typeof Tracker !== 'undefined' && total > 0) {
            Tracker.recordFlashcardSession(
                mDeckCorrect,
                mDeckWrong,
                'sist_cardiovascular/face-diafragmatica',
                'Face Diafragmática',
                mDeckStructDetails
            );
        }

        mobileFlashDeckEl.innerHTML = `
            <div class="mflash-summary">
                <div style="font-size:0.78rem;font-weight:800;text-transform:uppercase;color:var(--text-muted);">Baralho Concluído</div>
                <div class="mflash-summary-pct">${pct}%</div>
                <div style="font-size:0.86rem;font-weight:700;color:var(--text-main);margin-bottom:6px;">
                    ${mDeckCorrect} acertos · ${mDeckWrong} para revisar
                </div>
                <div style="font-size:0.8rem;font-weight:800;color:var(--accent);margin-bottom:16px;">⚡ +${xpTotal} XP ganhos</div>
                ${mDeckWrongItems.length > 0 ? `<button type="button" id="mflash-retry-wrong" class="btn-action btn-primary" style="margin-top:0;">Refazer apenas as erradas (${mDeckWrongItems.length})</button>` : ''}
                <button type="button" id="mflash-restart-all" class="btn-action btn-secondary-outline" style="margin-top:10px;">Estudar baralho novamente</button>
                <button type="button" id="mflash-back-study" class="btn-action" style="margin-top:10px;background:var(--bg-card);border:1px solid var(--border);color:var(--text-main);">Voltar ao Estudo</button>
            </div>
        `;

        const retryBtn = document.getElementById('mflash-retry-wrong');
        if (retryBtn) retryBtn.addEventListener('click', () => startMobileFlashcardDeck(mDeckWrongItems));
        document.getElementById('mflash-restart-all').addEventListener('click', () => startMobileFlashcardDeck());
        document.getElementById('mflash-back-study').addEventListener('click', () => switchMobileNav('estudo'));
    }

    initMobilePinsAndNav();

    if (mainImage.complete && mainImage.naturalWidth > 0) initialize(); else mainImage.onload = initialize;
    window.addEventListener('resize', () => {
        applyMobilePinsMode();
        updateAllLines();
    });
});