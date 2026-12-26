document.addEventListener('DOMContentLoaded', () => {
    const startSimuladoBtn = document.getElementById('start-simulado-btn');
    const stopSimuladoBtn = document.getElementById('stop-simulado-btn');
    const resetSimuladoBtn = document.getElementById('reset-simulado-btn');
    const timerDisplay = document.getElementById('timer-display');
    const simuladoInputsContainer = document.getElementById('simulado-inputs');
    const studyChecklist = document.querySelector('#study-controls .checklist');

    let timer;
    let seconds = 0;
    let structures = [];

    // Populate structures from study list
    if (studyChecklist) {
        structures = Array.from(studyChecklist.querySelectorAll('li a')).map(a => ({
            id: a.dataset.target,
            name: a.textContent
        }));
    }

    // Generate input fields
    function generateInputs() {
        simuladoInputsContainer.innerHTML = '';
        structures.forEach(structure => {
            const input = document.createElement('input');
            input.type = 'text';
            input.placeholder = `Nome da Estrutura`;
            input.dataset.target = structure.id;
            simuladoInputsContainer.appendChild(input);
        });
    }

    function formatTime(totalSeconds) {
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }

    function startTimer() {
        if (timer) return;
        timer = setInterval(() => {
            seconds++;
            timerDisplay.textContent = formatTime(seconds);
        }, 1000);
    }

    function stopTimer() {
        clearInterval(timer);
        timer = null;
    }

    function resetTimer() {
        stopTimer();
        seconds = 0;
        timerDisplay.textContent = formatTime(seconds);
        generateInputs(); // Reset inputs as well
    }

    if (startSimuladoBtn) {
        startSimuladoBtn.addEventListener('click', startTimer);
    }

    if (stopSimuladoBtn) {
        stopSimuladoBtn.addEventListener('click', stopTimer);
    }

    if (resetSimuladoBtn) {
        resetSimuladoBtn.addEventListener('click', resetTimer);
    }

    // Initial setup
    generateInputs();
});
