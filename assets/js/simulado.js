document.addEventListener('DOMContentLoaded', function() {
    const interactiveArea = document.getElementById('interactiveArea');
    const imageContainer = document.getElementById('imageContainer');
    const markers = document.querySelectorAll('.marker');
    const mainImage = document.getElementById('mainImage');

    const simuladoControls = document.getElementById('simulado-controls');
    const timerDisplay = document.getElementById('timer-display');
    const simuladoInput = document.getElementById('simulado-input');
    const nextStructureBtn = document.getElementById('next-structure-btn');
    const exitSimuladoBtn = document.getElementById('exit-simulado-btn');
    const resultadoUI = document.getElementById('resultado-ui');
    const scoreText = document.getElementById('score-text');
    const closeResultsBtn = document.getElementById('close-results-btn');
    const restartSimuladoBtn = document.getElementById('restart-simulado-btn'); // Botão Fazer Novamente
    const resultsChartCanvas = document.getElementById('resultsChart').getContext('2d');
    const correctAnswersList = document.getElementById('correct-answers-list');
    const incorrectAnswersList = document.getElementById('incorrect-answers-list');
    const correctAnswersContainer = document.getElementById('correct-answers-container');
    const incorrectAnswersContainer = document.getElementById('incorrect-answers-container');
    const performanceEmoji = document.getElementById('performance-emoji');
    const performancePhrase = document.getElementById('performance-phrase');
    let resultsChart;

    let simuladoQuestions = [];
    let currentQuestionIndex = 0;
    let userAnswers = [];
    let timerInterval;

    function shuffleArray(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array;
    }

    function startTimer() {
        clearInterval(timerInterval);
        let timeLeft = 20;
        timerDisplay.textContent = timeLeft;
        timerInterval = setInterval(() => {
            timeLeft--;
            timerDisplay.textContent = timeLeft;
            if (timeLeft <= 0) {
                clearInterval(timerInterval);
                processAndShowNext();
            }
        }, 1000);
    }

    function showNextQuestion() {
        if (currentQuestionIndex > 0) {
            simuladoQuestions[currentQuestionIndex - 1].classList.remove('simulado-active');
        }

        if (currentQuestionIndex >= simuladoQuestions.length) {
            endSimulado(true);
            return;
        }

        const marker = simuladoQuestions[currentQuestionIndex];
        marker.classList.add('simulado-active');

        simuladoInput.value = '';
        simuladoInput.focus();
        startTimer();
    }

    function processAndShowNext() {
        clearInterval(timerInterval);
        const currentQuestion = simuladoQuestions[currentQuestionIndex];
        const correctAnswer = currentQuestion.dataset.answer.trim();
        const userAnswer = simuladoInput.value.trim();

        userAnswers.push({
            id: currentQuestion.id,
            question: correctAnswer,
            isCorrect: userAnswer.toLowerCase() === correctAnswer.toLowerCase()
        });

        currentQuestionIndex++;
        showNextQuestion();
    }

    function startSimulado() {
        simuladoQuestions = shuffleArray(Array.from(markers));
        currentQuestionIndex = 0;
        userAnswers = [];

        markers.forEach(m => m.classList.remove('simulado-active', 'review-correct', 'review-incorrect', 'review-active'));

        simuladoControls.classList.remove('hidden');
        resultadoUI.classList.add('hidden');

        showNextQuestion();
    }

    function endSimulado(showResults) {
        clearInterval(timerInterval);
        
        const correctAnswers = userAnswers.filter(a => a.isCorrect);
        const incorrectAnswers = userAnswers.filter(a => !a.isCorrect);
        const totalCount = userAnswers.length;
        const scorePercentage = totalCount > 0 ? (correctAnswers.length / totalCount) * 100 : 0;
    
        // A lógica de salvar no sessionStorage agora acontece sempre que um simulado termina,
        // garantindo que o "Fazer Novamente" funcione para a comparação.
        if (totalCount > 0) {
            const previousScore = sessionStorage.getItem('simuladoScore_1');
            const previousTotal = sessionStorage.getItem('simuladoTotal_1');
            const previousCorrect = sessionStorage.getItem('simuladoCorrect_1');
            const previousIncorrect = sessionStorage.getItem('simuladoIncorrect_1');
    
            if (previousScore !== null) {
                sessionStorage.setItem('simuladoScore_2', previousScore);
                sessionStorage.setItem('simuladoTotal_2', previousTotal);
                sessionStorage.setItem('simuladoCorrect_2', previousCorrect);
                sessionStorage.setItem('simuladoIncorrect_2', previousIncorrect);
            }
            
            sessionStorage.setItem('simuladoScore_1', correctAnswers.length);
            sessionStorage.setItem('simuladoTotal_1', totalCount);
            sessionStorage.setItem('simuladoCorrect_1', correctAnswers.length);
            sessionStorage.setItem('simuladoIncorrect_1', incorrectAnswers.length);
        }
        
        if (showResults) {
            resultadoUI.classList.remove('hidden');
            simuladoControls.classList.add('hidden');
            
            scoreText.textContent = `Resultado: ${correctAnswers.length} de ${totalCount} corretos.`;
    
            // Lógica para as mensagens de score personalizadas
            let performanceMessage = '';
            if (scorePercentage < 40) {
                performanceMessage = "ESTUDE MAIS, REVISE AS ESTRUTURAS E VOLTE PARA FAZER O SIMULADO";
            } else if (scorePercentage >= 40 && scorePercentage < 70) {
                performanceMessage = "VOCÊ ESTÁ QUASE LÁ, CONTINUE.";
            } else if (scorePercentage >= 70 && scorePercentage < 90) {
                performanceMessage = "MUITO BOM, QUASE EXCELENTE.";
            } else if (scorePercentage >= 90 && scorePercentage <= 100) { // Assuming 100% is also part of this, or a separate message if needed
                performanceMessage = "EXCELENTE, FUTURO MONITOR DE ANATOMIA";
            }
            performanceEmoji.textContent = ''; // Limpar o emoji
            performancePhrase.textContent = performanceMessage; // Usar a mensagem personalizada
            
            correctAnswersList.innerHTML = '';
            incorrectAnswersList.innerHTML = '';
    
            correctAnswers.forEach(answer => {
                const li = document.createElement('li');
                li.textContent = answer.question;
                li.dataset.markerId = answer.id;
                li.classList.add('correct-answer-item');
                correctAnswersList.appendChild(li);
            });
    
            incorrectAnswers.forEach(answer => {
                const li = document.createElement('li');
                li.textContent = answer.question;
                li.dataset.markerId = answer.id;
                li.classList.add('incorrect-answer-item');
                incorrectAnswersList.appendChild(li);
            });
    
            correctAnswersContainer.style.display = correctAnswers.length > 0 ? 'block' : 'none';
            incorrectAnswersContainer.style.display = incorrectAnswers.length > 0 ? 'block' : 'none';
    
            if (resultsChart) resultsChart.destroy();
            resultsChart = new Chart(resultsChartCanvas, {
                type: 'pie', data: {
                    labels: ['Acertos', 'Erros'],
                    datasets: [{
                        data: [correctAnswers.length, incorrectAnswers.length],
                        backgroundColor: ['#196f2a', '#c00000'],
                        borderColor: '#1e1e28',
                        borderWidth: 3
                    }]
                },
                options: { responsive: true, plugins: { legend: { position: 'top', align: 'center', labels: { color: '#f0f0f0', font: { size: 14 }, boxWidth: 20 } } } }
            });
    
        } else {
            window.location.href = document.querySelector('.back-button').href;
        }
    
        if (currentQuestionIndex > 0) {
            const lastQuestion = simuladoQuestions[currentQuestionIndex - 1];
            if (lastQuestion) lastQuestion.classList.remove('simulado-active');
        }
    }

    function handleResultClick(event) {
        if (event.target.tagName !== 'LI') return;
        const markerId = event.target.dataset.markerId;
        const marker = document.getElementById(markerId);
        const isCorrect = event.target.classList.contains('correct-answer-item');
        
        // Remove active classes from ALL markers before applying to the clicked one
        markers.forEach(m => m.classList.remove('simulado-active', 'review-active', 'review-correct', 'review-incorrect'));

        marker.classList.add('review-active');
        marker.classList.add(isCorrect ? 'review-correct' : 'review-incorrect');
    }

    function initializePositions() {
        const padding = parseFloat(window.getComputedStyle(interactiveArea).paddingLeft);
        const imgRect = imageContainer.getBoundingClientRect();
        if (imgRect.width === 0) return;
    
        markers.forEach(marker => {
            const topPercent = parseFloat(marker.dataset.top);
            const leftPercent = parseFloat(marker.dataset.left);
            const top = (topPercent / 100) * imgRect.height + padding;
            const left = (leftPercent / 100) * imgRect.width + padding;
            
            marker.style.top = `${top}px`;
            marker.style.left = `${left}px`;
            
            if (marker.dataset.width) {
                const widthPercent = parseFloat(marker.dataset.width);
                marker.style.width = `${(widthPercent / 100) * imgRect.width}px`;
            }
            if (marker.dataset.height) {
                const heightPercent = parseFloat(marker.dataset.height);
                marker.style.height = `${(heightPercent / 100) * imgRect.height}px`;
            }
            
            let transformValue = '';
            if (marker.classList.contains('marker-shape') || marker.classList.contains('marker-line')) {
                transformValue += 'translate(-50%, -50%) ';
            }
            if (marker.dataset.angle) {
                transformValue += `rotate(${marker.dataset.angle}deg)`;
            }
            if (transformValue) {
                marker.style.transform = transformValue;
            }
        });
    }

    correctAnswersList.addEventListener('click', handleResultClick);
    incorrectAnswersList.addEventListener('click', handleResultClick);
    exitSimuladoBtn.addEventListener('click', () => endSimulado(false));
    nextStructureBtn.addEventListener('click', processAndShowNext);
    if (simuladoInput) {
        simuladoInput.setAttribute('spellcheck', 'false');
        simuladoInput.setAttribute('autocorrect', 'off');
        simuladoInput.setAttribute('autocapitalize', 'none');
        simuladoInput.setAttribute('autocomplete', 'off');
        simuladoInput.setAttribute('data-gramm', 'false');
        simuladoInput.setAttribute('data-enable-grammarly', 'false');

        simuladoInput.addEventListener('paste', (e) => {
            e.preventDefault();
            if (typeof Auth !== 'undefined' && Auth.showToast) {
                Auth.showToast("Cole de texto desativado no Modo Simulado.", "warning");
            }
        });
        simuladoInput.addEventListener('copy', (e) => e.preventDefault());
        simuladoInput.addEventListener('cut', (e) => e.preventDefault());
        simuladoInput.addEventListener('drop', (e) => e.preventDefault());
        simuladoInput.addEventListener('contextmenu', (e) => e.preventDefault());
        simuladoInput.addEventListener('keydown', (e) => { if(e.key === 'Enter') processAndShowNext(); });
    }
    closeResultsBtn.addEventListener('click', () => endSimulado(false));
    restartSimuladoBtn.addEventListener('click', startSimulado); // Event listener para o novo botão

    mainImage.onload = () => { initializePositions(); startSimulado(); };
    if (mainImage.complete) { setTimeout(() => { initializePositions(); startSimulado(); }, 100); }
    new ResizeObserver(initializePositions).observe(interactiveArea);
});