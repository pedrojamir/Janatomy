document.addEventListener('DOMContentLoaded', function() {
    const mainImage = document.getElementById('mainImage');
    const interactiveArea = document.getElementById('interactiveArea');
    const svg = document.getElementById('lines-svg');
    const labelTransforms = {};
    const clickCounts = {};
    let currentFontSize = 14;
    let currentMode = 'study';

    // CALCULA O PONTO EXATO NA BORDA DA CAIXA (IMPEDE QUE A LINHA APAREÇA DENTRO DA CAIXA)
    function getBorderPoint(startX, startY, rect) {
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const dx = centerX - startX;
        const dy = centerY - startY;
        let tMin = 1.0;
        if (dx !== 0) {
            let t1 = (rect.left - startX) / dx;
            let t2 = (rect.right - startX) / dx;
            if (t1 > 0 && t1 < tMin) tMin = t1;
            if (t2 > 0 && t2 < tMin) tMin = t2;
        }
        if (dy !== 0) {
            let t3 = (rect.top - startY) / dy;
            let t4 = (rect.bottom - startY) / dy;
            if (t3 > 0 && t3 < tMin) tMin = t3;
            if (t4 > 0 && t4 < tMin) tMin = t4;
        }
        return { x: startX + tMin * dx, y: startY + tMin * dy };
    }

    function initialize() {
        document.querySelectorAll('.marker').forEach(m => {
            m.style.top = m.dataset.top + '%';
            m.style.left = m.dataset.left + '%';
            // Initial transform offset from provided HTML
            if (!labelTransforms[m.id]) labelTransforms[m.id] = { x: 60, y: -50 }; 
            updateLabelPosition(m.id);
            
            const label = m.querySelector('.marker-label');
            label.addEventListener('pointerdown', startDrag);

            if (!document.getElementById('line-' + m.id)) {
                const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
                line.id = 'line-' + m.id;
                line.setAttribute('stroke-width', '2.5'); // From provided HTML
                line.style.opacity = '0';
                svg.appendChild(line);
            }
        });
        updateAllLines(); // Initial line update
    }

    function updateLabelPosition(id) {
        const label = document.querySelector(`#${id} .marker-label`);
        if (!label) return;
        label.style.setProperty('--tx', labelTransforms[id].x + 'px');
        label.style.setProperty('--ty', labelTransforms[id].y + 'px');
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
        
        const rArea = interactiveArea.getBoundingClientRect(); // Bounding rect of interactiveArea
        const rDot = dot.getBoundingClientRect(); // Bounding rect of the marker-dot
        const rTarget = target.getBoundingClientRect(); // Bounding rect of the label/input

        // Calculate initial coordinates of dot center relative to interactiveArea's top-left
        let x1 = (rDot.left - rArea.left) + (rDot.width / 2);
        let y1 = (rDot.top - rArea.top) + (rDot.height / 2);

        // Adjust coordinates for the enlarged and offset SVG canvas
        // The SVG is top: -50%, left: -50%, width: 200%, height: 200% relative to interactiveArea
        const svgOffsetX = rArea.width / 2;
        const svgOffsetY = rArea.height / 2;

        x1 += svgOffsetX;
        y1 += svgOffsetY;

        // Create rectLocal for getBorderPoint, also adjusted for SVG offset
        const rectLocalAdjusted = {
            left: (rTarget.left - rArea.left) + svgOffsetX,
            top: (rTarget.top - rArea.top) + svgOffsetY,
            right: (rTarget.right - rArea.left) + svgOffsetX,
            bottom: (rTarget.bottom - rArea.top) + svgOffsetY,
            width: rTarget.width,
            height: rTarget.height
        };

        const borderPoint = getBorderPoint(x1, y1, rectLocalAdjusted);

        let lineColor = "#FFFFFF"; 
        if (currentMode === 'study') {
            lineColor = getComputedStyle(label).borderColor;
        } else if (currentMode === 'flashcard') {
            if (marker.classList.contains('flash-correct')) lineColor = "#10B981"; // Green (cor-facil)
            else if (marker.classList.contains('flash-incorrect')) lineColor = "#EF4444"; // Red (cor-dificil)
            else if (marker.classList.contains('flashcard-active')) lineColor = "#FFFFFF"; // Initial white
        }

        line.setAttribute('x1', x1); line.setAttribute('y1', y1);
        line.setAttribute('x2', borderPoint.x); line.setAttribute('y2', borderPoint.y);
        line.setAttribute('stroke', lineColor);
        line.style.opacity = '0.9'; // From provided HTML
    }

    function updateAllLines() {
        document.querySelectorAll('.marker.active').forEach(m => updateLine(m.id));
    }

    // LISTA
    document.querySelectorAll('.checklist a').forEach(link => {
        const id = link.dataset.target;
        clickCounts[id] = 0;
        link.addEventListener('click', (e) => {
            e.preventDefault();
            if (currentMode !== 'study') return;
            const marker = document.getElementById(id);
            clickCounts[id]++;
            marker.classList.remove('active', 'razoavel', 'facil');
            link.classList.remove('active', 'razoavel', 'facil');
            
            if (clickCounts[id] >= 4) {
                clickCounts[id] = 0;
                document.getElementById('info-panel').classList.add('hidden');
            } else {
                marker.classList.add('active'); link.classList.add('active');
                if (clickCounts[id] === 2) marker.classList.add('razoavel');
                else if (clickCounts[id] === 3) marker.classList.add('facil');
                document.getElementById('info-panel').classList.remove('hidden');
                document.getElementById('info-title').textContent = link.textContent;
                document.getElementById('info-text').textContent = link.dataset.info;
            }
            setTimeout(() => updateLine(id), 10);
        });
    });

    // DRAG ULTRA FLUIDO COM POINTER EVENTS
    let isDragging = false, currentLabel = null, startX, startY, initialTransform;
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
        currentLabel.addEventListener('pointermove', onDrag);
        currentLabel.addEventListener('pointerup', stopDrag);
    }
    function onDrag(e) {
        if (!isDragging || !currentLabel) return;
        const id = currentLabel.parentElement.id;
        labelTransforms[id] = { x: initialTransform.x + (e.clientX - startX), y: initialTransform.y + (e.clientY - startY) };
        requestAnimationFrame(() => { updateLabelPosition(id); updateLine(id); });
    }
    function stopDrag(e) {
        if (!currentLabel) return;
        currentLabel.classList.remove('dragging');
        isDragging = false; 
        currentLabel.releasePointerCapture(e.pointerId);
        currentLabel.removeEventListener('pointermove', onDrag);
        currentLabel.removeEventListener('pointerup', stopDrag);
    }

    // FLASHCARDS
    document.getElementById('flashcardBtn').addEventListener('click', () => {
        const actives = document.querySelectorAll('.marker.active');
        if (actives.length === 0) {
            const warningModal = document.getElementById('warning-modal');
            if (warningModal) warningModal.style.display = 'flex';
            else alert('Selecione estruturas primeiro para o Modo Flashcard.');
            return;
        }

        currentMode = 'flashcard';
        document.getElementById('tabs-wrapper').classList.add('hidden');
        document.getElementById('info-panel').classList.add('hidden');
        document.getElementById('flashcard-controls').classList.remove('hidden');
        
        actives.forEach(m => {
            const label = m.querySelector('.marker-label');
            label.style.visibility = 'hidden';
            m.classList.add('flashcard-active');
            const rLabel = label.getBoundingClientRect();
            const rArea = interactiveArea.getBoundingClientRect();
            const input = document.createElement('input');
            input.className = 'flashcard-input neutral'; 
            input.dataset.markerId = m.id;
            input.dataset.correctAnswer = label.textContent.trim();
            input.style.left = (rLabel.left - rArea.left) + 'px';
            input.style.top = (rLabel.top - rArea.top) + 'px';
            input.style.width = rLabel.width + 'px';
            input.style.height = rLabel.height + 'px';
            input.style.fontSize = currentFontSize + 'px';
            interactiveArea.appendChild(input);
        });
        setTimeout(updateAllLines, 50);
    });

    document.getElementById('checkBtn').addEventListener('click', () => {
        let correct = 0;
        document.querySelectorAll('.revealed-answer').forEach(el => el.remove()); 

        document.querySelectorAll('.flashcard-input').forEach(inp => {
            const marker = document.getElementById(inp.dataset.markerId);
            marker.classList.remove('flashcard-active', 'flash-correct', 'flash-incorrect'); // Clear previous marker feedback
            inp.classList.remove('neutral', 'correct', 'incorrect'); // Clear previous input feedback

            if (inp.value.trim().toLowerCase() === inp.dataset.correctAnswer.toLowerCase()) {
                inp.classList.add('correct'); marker.classList.add('flash-correct'); correct++;
            } else {
                inp.classList.add('incorrect'); marker.classList.add('flash-incorrect');
                document.getElementById('showAnswersBtn').classList.remove('hidden');
                
                const ans = document.createElement('div');
                ans.className = 'revealed-answer';
                ans.dataset.markerId = inp.dataset.markerId;
                ans.textContent = inp.dataset.correctAnswer;
                const rInp = inp.getBoundingClientRect();
                const rArea = interactiveArea.getBoundingClientRect();
                ans.style.left = (rInp.left - rArea.left + rInp.width/2) + 'px';
                ans.style.top = (rInp.top - rArea.top + rInp.height + 14) + 'px'; // Adjusted offset
                interactiveArea.appendChild(ans);
            }
            updateLine(marker.id);
        });
        const score = document.getElementById('score-display');
        score.textContent = `Resultado: ${correct} / ${document.querySelectorAll('.flashcard-input').length}`;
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
            ans.style.top = (rInp.top - rArea.top + rInp.height + 14) + 'px'; // Adjusted offset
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
            m.classList.remove('flashcard-active', 'flash-correct', 'flash-incorrect');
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
            l.style.padding = `${currentFontSize * 0.85}px ${currentFontSize * 1.6}px`; // Adjusted padding
        });
        updateAllLines();
    };

    if (mainImage.complete) initialize(); else mainImage.onload = initialize;
    window.addEventListener('resize', updateAllLines);
});