// Aplicar preferência salva INSTANTANEAMENTE a 0ms (antes do render do DOM)
(function applyThemeImmediately() {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark-mode');
        if (document.body) document.body.classList.add('dark-mode');
    }
})();

// Função para atualizar o ícone do botão themeSwitcher entre Sol (Verde/Claro) e Lua (Vermelho/Escuro)
function updateThemeIcon() {
    const themeBtn = document.getElementById('themeSwitcher');
    if (!themeBtn) return;
    const isDark = document.documentElement.classList.contains('dark-mode') || document.body.classList.contains('dark-mode');
    
    themeBtn.className = 'btn-theme icon-only-btn';
    themeBtn.setAttribute('data-tooltip', 'Modos');
    if (isDark) {
        // Ícone de LUA (Modo Escuro / Vermelho)
        themeBtn.title = 'Modo Escuro (Clique para mudar para Modo Claro)';
        themeBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
    } else {
        // Ícone de SOL (Modo Claro / Verde)
        themeBtn.title = 'Modo Claro (Clique para mudar para Modo Escuro)';
        themeBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
    }
}

// Função para Alternar Tema
function toggleTheme() {
    document.documentElement.classList.toggle('dark-mode');
    document.body.classList.toggle('dark-mode');
    const isDark = document.documentElement.classList.contains('dark-mode');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    
    // Sincroniza o ícone de Sol/Lua
    updateThemeIcon();
    
    // Sincroniza o checkbox se existir
    const checkbox = document.getElementById('checkbox');
    if (checkbox) {
        checkbox.checked = isDark;
    }
}

// Aplicar preferência salva ao carregar a página
window.addEventListener('DOMContentLoaded', () => {
    const savedTheme = localStorage.getItem('theme');
    const checkbox = document.getElementById('checkbox');

    if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark-mode');
        document.body.classList.add('dark-mode');
        if (checkbox) checkbox.checked = true;
    } else if (savedTheme === 'light') {
        document.documentElement.classList.remove('dark-mode');
        document.body.classList.remove('dark-mode');
        if (checkbox) checkbox.checked = false;
    }

    updateThemeIcon();

    if (checkbox) {
        checkbox.addEventListener('change', toggleTheme);
    }
});
