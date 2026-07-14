document.addEventListener('DOMContentLoaded', () => {
    // --- STATE MANAGEMENT ---
    let releaseEntries = []; // Original data from backend
    let parsedNotes = [];    // Flat list of individual note items
    let selectedItems = [];  // Currently selected items for the tweet
    let currentFilterType = 'all';
    let searchQuery = '';

    // --- DOM ELEMENTS ---
    const btnRefresh = document.getElementById('btn-refresh');
    const loadingSpinner = document.getElementById('loading-spinner');
    const errorState = document.getElementById('error-state');
    const errorMessage = document.getElementById('error-message');
    const btnRetry = document.getElementById('btn-retry');
    const feedContainer = document.getElementById('feed-container');
    const searchInput = document.getElementById('search-input');
    const filterButtons = document.querySelectorAll('.filter-btn');
    
    // Stats
    const statTotal = document.getElementById('stat-total');
    const statSelected = document.getElementById('stat-selected');

    // Tweet Composer
    const selectedItemsContainer = document.getElementById('selected-items-container');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const btnTweet = document.getElementById('btn-tweet');
    const btnClearSelection = document.getElementById('btn-clear-selection');
    const btnCopyTweet = document.getElementById('btn-copy-tweet');
    const charCounter = document.getElementById('char-counter');
    const progressIndicator = document.getElementById('progress-indicator');
    
    // Toast
    const toast = document.getElementById('toast');
    const toastText = document.getElementById('toast-text');

    // Detail Modal
    const detailModal = document.getElementById('detail-modal');
    const modalClose = document.getElementById('modal-close');
    const modalDate = document.getElementById('modal-date');
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');

    // --- CORE LOGIC & FEED FETCHING ---
    
    async function fetchReleaseNotes() {
        showLoading(true);
        setError(false);
        try {
            const response = await fetch('/api/releases');
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();
            if (data.status === 'success') {
                releaseEntries = data.releases;
                processAndParseEntries();
                renderFeed();
                updateStats();
            } else {
                throw new Error(data.message || 'Unknown server error');
            }
        } catch (error) {
            console.error('Error fetching release notes:', error);
            setError(true, error.message);
        } finally {
            showLoading(false);
        }
    }

    // Process feed content and parse individual entries into structured notes
    function processAndParseEntries() {
        parsedNotes = [];
        
        releaseEntries.forEach(entry => {
            const dateStr = entry.title || 'Unknown Date';
            const link = entry.link || 'https://cloud.google.com/bigquery/docs/release-notes';
            const rawHtml = entry.content || '';
            
            // Parse HTML with DOMParser
            const parser = new DOMParser();
            const doc = parser.parseFromString(rawHtml, 'text/html');
            
            let currentType = 'general';
            let currentContentNodes = [];
            
            const children = Array.from(doc.body.children);
            
            // Helper to push parsed note
            const pushNote = (type, nodes) => {
                if (nodes.length === 0) return;
                
                // Construct clean inner HTML for notes
                const htmlContent = nodes.map(node => node.outerHTML).join('');
                
                // Get clean text snippet for tweeting (stripping tags)
                const textContainer = document.createElement('div');
                textContainer.innerHTML = htmlContent;
                const cleanText = textContainer.textContent || textContainer.innerText || '';
                
                parsedNotes.push({
                    id: `${entry.id || Math.random().toString(36).substr(2, 9)}-${parsedNotes.length}`,
                    date: dateStr,
                    rawDate: entry.updated,
                    link: link,
                    type: type.toLowerCase(),
                    displayType: type.charAt(0).toUpperCase() + type.slice(1),
                    html: htmlContent,
                    text: cleanText.trim()
                });
            };

            // Loop through DOM elements to split sections based on <h3>
            children.forEach(el => {
                if (el.tagName === 'H3') {
                    if (currentContentNodes.length > 0) {
                        pushNote(currentType, currentContentNodes);
                        currentContentNodes = [];
                    }
                    currentType = el.textContent.trim().toLowerCase();
                } else {
                    currentContentNodes.push(el);
                }
            });
            
            // Push final section
            if (currentContentNodes.length > 0) {
                pushNote(currentType, currentContentNodes);
            }

            // Fallback: If no <h3> header was found, wrap all body content
            if (children.length > 0 && parsedNotes.filter(n => n.date === dateStr).length === 0) {
                pushNote('general', children);
            }
        });
    }

    // --- RENDER FUNCTIONS ---

    function renderFeed() {
        feedContainer.innerHTML = '';
        
        // Filter notes
        const filtered = parsedNotes.filter(note => {
            const matchesType = currentFilterType === 'all' || note.type === currentFilterType;
            const matchesSearch = searchQuery === '' || 
                                  note.text.toLowerCase().includes(searchQuery.toLowerCase()) || 
                                  note.date.toLowerCase().includes(searchQuery.toLowerCase()) ||
                                  note.type.toLowerCase().includes(searchQuery.toLowerCase());
            return matchesType && matchesSearch;
        });

        if (filtered.length === 0) {
            feedContainer.innerHTML = `
                <div class="card glass-card error-card">
                    <i class="fa-solid fa-folder-open error-icon" style="color: var(--color-text-dim)"></i>
                    <h3>No Release Notes Found</h3>
                    <p>Try clearing filters or changing your search query.</p>
                </div>
            `;
            return;
        }

        // Group notes by date for beautiful sectioned rendering
        const groupedByDate = {};
        filtered.forEach(note => {
            if (!groupedByDate[note.date]) {
                groupedByDate[note.date] = [];
            }
            groupedByDate[note.date].push(note);
        });

        // Render date sections
        Object.entries(groupedByDate).forEach(([date, notes]) => {
            const section = document.createElement('div');
            section.className = 'date-section';
            
            section.innerHTML = `
                <div class="date-badge">${date}</div>
                <div class="date-notes"></div>
            `;
            
            const notesContainer = section.querySelector('.date-notes');
            
            notes.forEach(note => {
                const noteCard = document.createElement('div');
                noteCard.className = `note-item-card`;
                noteCard.dataset.id = note.id;
                
                const isSelected = selectedItems.some(item => item.id === note.id);
                const selectBtnClass = isSelected ? 'action-btn selected' : 'action-btn';
                const selectIcon = isSelected ? 'fa-solid fa-check' : 'fa-solid fa-plus';
                const selectTitle = isSelected ? 'Remove from tweet list' : 'Add to tweet list';

                // Map standard type tags for styling class
                let typeClass = 'general';
                if (['feature', 'changed', 'fixed', 'deprecation'].includes(note.type)) {
                    typeClass = note.type;
                }

                noteCard.innerHTML = `
                    <div class="note-item-header">
                        <span class="type-tag ${typeClass}">${note.displayType}</span>
                        <div class="note-item-actions">
                            <button class="select-note-btn ${selectBtnClass}" title="${selectTitle}" aria-label="Select update">
                                <i class="${selectIcon}"></i>
                            </button>
                            <button class="quick-tweet-btn action-btn" title="Tweet this item instantly" aria-label="Quick tweet">
                                <i class="fa-brands fa-x-twitter"></i>
                            </button>
                            <button class="view-details-btn action-btn" title="View details" aria-label="View details">
                                <i class="fa-solid fa-expand"></i>
                            </button>
                        </div>
                    </div>
                    <div class="note-item-body">
                        ${note.html}
                    </div>
                `;

                // Add Event Listeners for Actions
                noteCard.querySelector('.select-note-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    toggleSelectNote(note);
                });

                noteCard.querySelector('.quick-tweet-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    quickTweet(note);
                });

                noteCard.querySelector('.view-details-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    openDetailModal(note);
                });

                notesContainer.appendChild(noteCard);
            });

            feedContainer.appendChild(section);
        });
    }

    // --- TWEET COMPOSER SYSTEM ---

    function toggleSelectNote(note) {
        const index = selectedItems.findIndex(item => item.id === note.id);
        if (index > -1) {
            // Remove
            selectedItems.splice(index, 1);
        } else {
            // Add
            selectedItems.push(note);
        }
        
        updateStats();
        renderSelectedItems();
        autoCompileTweet();
        renderFeed(); // Re-render to update selected states of buttons
    }

    function renderSelectedItems() {
        selectedItemsContainer.innerHTML = '';
        
        if (selectedItems.length === 0) {
            selectedItemsContainer.innerHTML = `
                <div class="empty-selection">
                    <i class="fa-regular fa-square-plus empty-icon"></i>
                    <p>Click updates to add them to your Tweet.</p>
                </div>
            `;
            btnClearSelection.disabled = true;
            btnCopyTweet.disabled = true;
            btnTweet.disabled = true;
            return;
        }

        btnClearSelection.disabled = false;
        btnCopyTweet.disabled = false;
        btnTweet.disabled = false;

        selectedItems.forEach(item => {
            const pill = document.createElement('div');
            pill.className = 'selected-pill';
            
            // Clean up text preview
            let textPreview = item.text;
            if (textPreview.length > 30) {
                textPreview = textPreview.substring(0, 27) + '...';
            }

            pill.innerHTML = `
                <div class="selected-pill-info">
                    <span class="selected-pill-title">${item.displayType}</span>
                    <span class="selected-pill-text">${textPreview}</span>
                </div>
                <button class="selected-pill-remove" title="Remove element"><i class="fa-solid fa-xmark"></i></button>
            `;

            pill.querySelector('.selected-pill-remove').addEventListener('click', () => {
                toggleSelectNote(item);
            });

            selectedItemsContainer.appendChild(pill);
        });
    }

    function autoCompileTweet() {
        if (selectedItems.length === 0) {
            tweetTextarea.value = '';
            updateCharCount();
            return;
        }

        let tweetText = `🚀 Latest Google Cloud #BigQuery updates:\n\n`;
        
        selectedItems.forEach(item => {
            let noteText = item.text;
            // Shorten detail strings if they exceed length
            if (noteText.length > 100) {
                noteText = noteText.substring(0, 97) + '...';
            }
            tweetText += `• [${item.displayType}] ${noteText}\n`;
        });

        // Add a link reference (Google Cloud BigQuery release notes URL)
        const primaryLink = selectedItems[0]?.link || "https://cloud.google.com/bigquery/docs/release-notes";
        tweetText += `\nRelease Notes: ${primaryLink}`;

        tweetTextarea.value = tweetText;
        updateCharCount();
    }

    function updateCharCount() {
        const text = tweetTextarea.value;
        const remaining = 280 - text.length;
        
        charCounter.textContent = remaining;
        
        // Dynamic color styles for counter
        charCounter.classList.remove('warning', 'danger');
        if (remaining < 0) {
            charCounter.classList.add('danger');
            btnTweet.disabled = true;
        } else if (remaining <= 30) {
            charCounter.classList.add('warning');
            btnTweet.disabled = false;
        } else {
            btnTweet.disabled = selectedItems.length === 0;
        }

        // Circular progress indicator logic
        const r = 14;
        const circ = 2 * Math.PI * r; // ~88
        const percentage = Math.min(100, Math.max(0, (text.length / 280) * 100));
        const offset = circ - (percentage / 100) * circ;
        
        progressIndicator.style.strokeDasharray = `${circ}`;
        progressIndicator.style.strokeDashoffset = `${offset}`;
        
        // Progress bar color matches limits
        if (text.length > 280) {
            progressIndicator.style.stroke = '#ef4444'; // Red
        } else if (remaining <= 30) {
            progressIndicator.style.stroke = '#f59e0b'; // Amber
        } else {
            progressIndicator.style.stroke = '#6366f1'; // Indigo
        }
    }

    function quickTweet(note) {
        let text = `🚀 Google Cloud #BigQuery release note (${note.date}):\n\n`;
        let noteText = note.text;
        
        // Fit within limits including link
        const maxNoteLen = 280 - text.length - note.link.length - 20;
        if (noteText.length > maxNoteLen) {
            noteText = noteText.substring(0, maxNoteLen - 3) + '...';
        }
        
        text += `${noteText}\n\nRead more: ${note.link}`;
        
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank');
    }

    function triggerTweet() {
        const text = tweetTextarea.value;
        if (text.length === 0 || text.length > 280) return;
        
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank');
    }

    // --- UI INTERACTION HANDLERS ---

    function showLoading(isLoading) {
        if (isLoading) {
            loadingSpinner.classList.remove('hidden');
            btnRefresh.querySelector('.btn-icon').classList.add('spinning');
            btnRefresh.disabled = true;
        } else {
            loadingSpinner.classList.add('hidden');
            btnRefresh.querySelector('.btn-icon').classList.remove('spinning');
            btnRefresh.disabled = false;
        }
    }

    function setError(isError, msg = '') {
        if (isError) {
            errorState.classList.remove('hidden');
            errorMessage.textContent = msg || 'Could not connect to the Google Cloud release feed. Please try again.';
            feedContainer.classList.add('hidden');
        } else {
            errorState.classList.add('hidden');
            feedContainer.classList.remove('hidden');
        }
    }

    function updateStats() {
        statTotal.textContent = parsedNotes.length;
        statSelected.textContent = selectedItems.length;
    }

    function showToast(text, type = 'success') {
        toastText.textContent = text;
        toast.className = 'toast'; // reset class
        if (type === 'error') {
            toast.style.background = 'var(--color-deprecation)';
            toast.querySelector('.toast-icon').className = 'fa-solid fa-xmark-circle toast-icon';
        } else {
            toast.style.background = 'rgba(16, 185, 129, 0.95)';
            toast.querySelector('.toast-icon').className = 'fa-solid fa-check-circle toast-icon';
        }
        
        toast.classList.remove('hidden');
        
        // Fade out
        setTimeout(() => {
            toast.classList.add('hidden');
        }, 3000);
    }

    function openDetailModal(note) {
        modalDate.textContent = note.date;
        modalTitle.textContent = `BigQuery ${note.displayType} Update`;
        modalBody.innerHTML = note.html;
        detailModal.classList.remove('hidden');
    }

    function closeDetailModal() {
        detailModal.classList.add('hidden');
    }

    // --- EVENT LISTENERS ---

    btnRefresh.addEventListener('click', fetchReleaseNotes);
    btnRetry.addEventListener('click', fetchReleaseNotes);

    // Search bar functionality
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        renderFeed();
    });

    // Category filter clicks
    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilterType = btn.dataset.type;
            renderFeed();
        });
    });

    // Composer Input
    tweetTextarea.addEventListener('input', updateCharCount);

    // Composer buttons
    btnTweet.addEventListener('click', triggerTweet);

    btnClearSelection.addEventListener('click', () => {
        selectedItems = [];
        renderSelectedItems();
        autoCompileTweet();
        renderFeed();
        updateStats();
        showToast('Selection cleared');
    });

    btnCopyTweet.addEventListener('click', () => {
        const text = tweetTextarea.value;
        navigator.clipboard.writeText(text).then(() => {
            showToast('Tweet copied to clipboard!');
        }).catch(err => {
            console.error('Clipboard copy failed:', err);
            showToast('Failed to copy to clipboard', 'error');
        });
    });

    // Close modal
    modalClose.addEventListener('click', closeDetailModal);
    detailModal.addEventListener('click', (e) => {
        if (e.target === detailModal) {
            closeDetailModal();
        }
    });

    // Handle escape key for modal closing
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !detailModal.classList.contains('hidden')) {
            closeDetailModal();
        }
    });

    // Initialize application
    fetchReleaseNotes();
});
