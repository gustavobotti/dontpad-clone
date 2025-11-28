(function() {
    const textarea = document.getElementById('content');
    const statusDiv = document.getElementById('status');
    const conflictModal = document.getElementById('conflictModal');
    const btnDiscard = document.getElementById('btnDiscard');
    const btnOverride = document.getElementById('btnOverride');
    
    // Get current page path
    const pagePath = window.location.pathname.substring(1) || 'index';
    
    // Initialize Socket.io
    const socket = io();
    
    let saveTimeout = null;
    let isUpdatingFromServer = false;
    let currentVersion = 0;
    let serverContent = '';
    let myPendingContent = '';
    let socketId = null;
    let pendingUpdate = null;
    let updateCheckInterval = null;
    
    // Status display helper
    function showStatus(message, type = 'show') {
        statusDiv.textContent = message;
        statusDiv.className = `status ${type} show`;
        
        setTimeout(() => {
            statusDiv.classList.remove('show');
        }, 2000);
    }
    
    // Show conflict modal
    function showConflictModal(myContent, theirContent) {
        myPendingContent = myContent;
        serverContent = theirContent;
        conflictModal.style.display = 'flex';
    }
    
    // Hide conflict modal
    function hideConflictModal() {
        conflictModal.style.display = 'none';
        myPendingContent = '';
    }
    
    // Load initial content
    async function loadContent() {
        try {
            const response = await fetch(`/api/page/${pagePath}`);
            const data = await response.json();
            
            isUpdatingFromServer = true;
            textarea.value = data.content || '';
            serverContent = data.content || '';
            currentVersion = data.version || 0;
            isUpdatingFromServer = false;
            
            // Auto-focus and move cursor to end
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
        } catch (error) {
            console.error('Error loading content:', error);
            showStatus('Error loading page', 'error');
        }
    }
    
    // Save content to server
    async function saveContent(forceOverride = false) {
        const content = textarea.value;
        
        console.log('Attempting to save:', { content: content.substring(0, 20), version: currentVersion, forceOverride, socketId });
        
        try {
            showStatus('Saving...', 'saving');
            
            const response = await fetch(`/api/page/${pagePath}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ 
                    content,
                    version: currentVersion,
                    forceOverride,
                    socketId
                }),
            });
            
            const result = await response.json();
            
            console.log('Save response:', result);
            
            if (response.ok) {
                if (result.conflict) {
                    // Show conflict modal
                    console.log('Conflict detected, showing modal');
                    showConflictModal(content, result.serverContent);
                } else {
                    currentVersion = result.version;
                    serverContent = content;
                    showStatus('Saved', 'saved');
                    console.log('Saved successfully, new version:', currentVersion);
                }
            } else {
                throw new Error('Save failed');
            }
        } catch (error) {
            console.error('Error saving content:', error);
            showStatus('Error saving', 'error');
        }
    }
    
    // Debounced save (3 seconds after last keystroke)
    function scheduleSave() {
        if (saveTimeout) {
            clearTimeout(saveTimeout);
        }
        
        saveTimeout = setTimeout(() => {
            saveContent();
        }, 3000);
    }
    
    // Listen for input changes
    textarea.addEventListener('input', () => {
        if (!isUpdatingFromServer) {
            scheduleSave();
        }
    });
    
    // Socket.io real-time updates
    socket.on('connect', () => {
        socketId = socket.id;
        console.log('Connected to server:', socketId);
        console.log('Joining page room:', pagePath);
        socket.emit('join-page', pagePath);
    });
    
    socket.on('page-update', (data) => {
        console.log('Received page-update:', { content: data.content?.substring(0, 20), version: data.version, currentTextarea: textarea.value.substring(0, 20) });
        
        // Store the pending update instead of applying immediately
        pendingUpdate = {
            content: data.content,
            version: data.version
        };
        
        console.log('Stored pending update, will apply on next check cycle');
    });
    
    // Check for pending updates every 3 seconds
    updateCheckInterval = setInterval(() => {
        if (pendingUpdate && pendingUpdate.content !== textarea.value) {
            console.log('Applying pending update');
            
            // Update version and server content
            currentVersion = pendingUpdate.version || currentVersion;
            serverContent = pendingUpdate.content;
            
            // Apply the update
            isUpdatingFromServer = true;
            textarea.value = pendingUpdate.content;
            isUpdatingFromServer = false;
            showStatus('Updated', 'updated');
            
            // Clear pending update
            pendingUpdate = null;
        }
    }, 3000);
    
    socket.on('disconnect', () => {
        console.log('Disconnected from server');
        showStatus('Disconnected', 'error');
        
        // Clear update check interval on disconnect
        if (updateCheckInterval) {
            clearInterval(updateCheckInterval);
        }
    });
    
    // Test: Log when socket connects to verify it's working
    socket.on('connect_error', (error) => {
        console.error('Socket connection error:', error);
    });
    
    // Modal button handlers
    btnDiscard.addEventListener('click', () => {
        isUpdatingFromServer = true;
        textarea.value = serverContent;
        isUpdatingFromServer = false;
        hideConflictModal();
        showStatus('Changes discarded', 'saved');
    });
    
    btnOverride.addEventListener('click', async () => {
        hideConflictModal();
        await saveContent(true);
    });
    
    // Handle page visibility (save when leaving)
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && saveTimeout) {
            clearTimeout(saveTimeout);
            saveContent();
        }
    });
    
    // Save before unload
    window.addEventListener('beforeunload', (e) => {
        if (saveTimeout) {
            clearTimeout(saveTimeout);
            // Trigger immediate save without waiting
            saveContent();
        }
    });
    
    // Initial load
    loadContent();
})();
