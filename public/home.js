(function() {
    const form = document.getElementById('homeForm');
    const searchInput = document.getElementById('search');
    
    // Auto-focus on page load
    searchInput.focus();
    
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        
        const path = searchInput.value.trim();
        if (path) {
            window.location.href = `/${path}`;
        }
    });
})();
