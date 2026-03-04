/* ============================================
   Moxi Hair Studio — Project Board App
   Firestore-backed Kanban with real-time sync,
   drag & drop, notes, image attachments, filtering
   ============================================ */

(function () {
  'use strict';

  // ── Firebase Config ─────────────────────────

  const firebaseConfig = {
    apiKey: "AIzaSyACbFm7Ohi35mGYfuN2C_rq3PkJIjjOsds",
    authDomain: "moxi-status.firebaseapp.com",
    projectId: "moxi-status",
    storageBucket: "moxi-status.firebasestorage.app",
    messagingSenderId: "20273950558",
    appId: "1:20273950558:web:d68ac81498c10726f3e9cf"
  };

  firebase.initializeApp(firebaseConfig);
  const db = firebase.firestore();

  // Enable offline persistence so it works without internet too
  db.enablePersistence({ synchronizeTabs: true }).catch(err => {
    console.warn('Firestore persistence unavailable:', err.code);
  });

  const tasksCollection = db.collection('tasks');

  // ── State ──────────────────────────────────

  let tasks = [];
  let currentEditId = null;
  let currentDetailId = null;
  let tempNotes = [];
  let tempAttachments = [];

  // ── DOM refs ───────────────────────────────

  const board = document.getElementById('board');
  const taskModal = document.getElementById('taskModal');
  const taskDetailModal = document.getElementById('taskDetailModal');
  const moveModal = document.getElementById('moveModal');
  const taskForm = document.getElementById('taskForm');
  const addTaskBtn = document.getElementById('addTaskBtn');
  const filterBtn = document.getElementById('filterBtn');
  const filterBar = document.getElementById('filterBar');
  const filterCategory = document.getElementById('filterCategory');
  const filterPriority = document.getElementById('filterPriority');
  const clearFilters = document.getElementById('clearFilters');
  const noteInput = document.getElementById('noteInput');
  const addNoteBtn = document.getElementById('addNoteBtn');
  const imageUpload = document.getElementById('imageUpload');
  const notesList = document.getElementById('notesList');
  const attachmentsGrid = document.getElementById('attachmentsGrid');
  const modalTitle = document.getElementById('modalTitle');
  const deleteTaskBtn = document.getElementById('deleteTaskBtn');

  // ── Real-time Firestore Listener ────────────

  tasksCollection.onSnapshot(snapshot => {
    tasks = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderBoard();
  }, err => {
    console.error('Firestore listener error:', err);
    // Fallback: try loading from localStorage
    try {
      const local = localStorage.getItem('moxi-board-tasks');
      if (local) { tasks = JSON.parse(local); renderBoard(); }
    } catch (e) { /* ignore */ }
  });

  // ── Event Listeners ─────────────────────────

  // New task button
  addTaskBtn.addEventListener('click', () => openTaskModal());

  // Inline add buttons
  document.querySelectorAll('.btn-add-inline').forEach(btn => {
    btn.addEventListener('click', () => {
      openTaskModal(null, btn.dataset.status);
    });
  });

  // Filter toggle
  filterBtn.addEventListener('click', () => {
    filterBar.classList.toggle('open');
  });

  filterCategory.addEventListener('change', renderBoard);
  filterPriority.addEventListener('change', renderBoard);
  clearFilters.addEventListener('click', () => {
    filterCategory.value = 'all';
    filterPriority.value = 'all';
    renderBoard();
  });

  // Close modals
  document.getElementById('closeModal').addEventListener('click', closeTaskModal);
  document.getElementById('cancelModal').addEventListener('click', closeTaskModal);
  document.getElementById('closeDetailModal').addEventListener('click', closeDetailModal);
  document.getElementById('closeMoveModal').addEventListener('click', closeMoveModal);

  // Close modal on overlay click
  [taskModal, taskDetailModal, moveModal].forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.remove('open');
      }
    });
  });

  // Form submit
  taskForm.addEventListener('submit', handleSaveTask);

  // Delete from edit modal
  deleteTaskBtn.addEventListener('click', () => {
    if (currentEditId && confirm('Delete this task?')) {
      tasksCollection.doc(currentEditId).delete();
      closeTaskModal();
    }
  });

  // Notes
  addNoteBtn.addEventListener('click', addNote);
  noteInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addNote(); }
  });

  // Image upload
  imageUpload.addEventListener('change', handleImageUpload);

  // Detail modal actions
  document.getElementById('detailEditBtn').addEventListener('click', () => {
    closeDetailModal();
    const task = tasks.find(t => t.id === currentDetailId);
    if (task) openTaskModal(task);
  });

  document.getElementById('detailDeleteBtn').addEventListener('click', () => {
    if (currentDetailId && confirm('Delete this task?')) {
      tasksCollection.doc(currentDetailId).delete();
      closeDetailModal();
    }
  });

  document.getElementById('detailMoveBtn').addEventListener('click', () => {
    openMoveModal();
  });

  // Move modal options
  document.querySelectorAll('.move-option').forEach(btn => {
    btn.addEventListener('click', () => {
      if (currentDetailId) {
        tasksCollection.doc(currentDetailId).update({
          status: btn.dataset.move,
          updatedAt: new Date().toISOString()
        });
      }
      closeMoveModal();
      closeDetailModal();
    });
  });

  // Keyboard: Escape closes modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (moveModal.classList.contains('open')) closeMoveModal();
      else if (taskModal.classList.contains('open')) closeTaskModal();
      else if (taskDetailModal.classList.contains('open')) closeDetailModal();
      closeLightbox();
    }
  });

  // ── Render Board ────────────────────────────

  function renderBoard() {
    const catFilter = filterCategory.value;
    const prioFilter = filterPriority.value;

    ['todo', 'in-progress', 'review', 'done'].forEach(status => {
      const container = document.querySelector(`.column-tasks[data-status="${status}"]`);
      const countBadge = document.querySelector(`.column-count[data-count="${status}"]`);

      let statusTasks = tasks.filter(t => t.status === status);

      if (catFilter !== 'all') {
        statusTasks = statusTasks.filter(t => t.category === catFilter);
      }
      if (prioFilter !== 'all') {
        statusTasks = statusTasks.filter(t => t.priority === prioFilter);
      }

      // Sort by priority (high first), then by creation date
      const prioOrder = { high: 0, medium: 1, low: 2 };
      statusTasks.sort((a, b) => {
        const pDiff = (prioOrder[a.priority] || 1) - (prioOrder[b.priority] || 1);
        if (pDiff !== 0) return pDiff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

      countBadge.textContent = statusTasks.length;

      container.innerHTML = '';

      if (statusTasks.length === 0) {
        container.innerHTML = `
          <div class="empty-column">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <rect x="3" y="3" width="18" height="18" rx="2"/>
              <path d="M9 12h6M12 9v6"/>
            </svg>
            <span>No tasks yet</span>
          </div>`;
      } else {
        statusTasks.forEach(task => {
          container.appendChild(createCardElement(task));
        });
      }

      // Drag & drop zone
      container.addEventListener('dragover', handleDragOver);
      container.addEventListener('dragleave', handleDragLeave);
      container.addEventListener('drop', handleDrop);
    });
  }

  function createCardElement(task) {
    const card = document.createElement('div');
    card.className = 'task-card';
    card.draggable = true;
    card.dataset.id = task.id;

    // Check if due date is overdue
    const isOverdue = task.dueDate && new Date(task.dueDate) < new Date() && task.status !== 'done';

    // Thumbnail
    let thumbHtml = '';
    if (task.attachments && task.attachments.length > 0) {
      thumbHtml = `<img class="card-thumbnail" src="${task.attachments[0]}" alt="Attachment" loading="lazy">`;
    }

    // Meta items
    const metaItems = [];
    if (task.dueDate) {
      const dateStr = formatDate(task.dueDate);
      metaItems.push(`
        <span class="card-meta-item card-due ${isOverdue ? 'overdue' : ''}">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="12" height="11" rx="1.5"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"/></svg>
          ${dateStr}
        </span>`);
    }
    if (task.notes && task.notes.length > 0) {
      metaItems.push(`
        <span class="card-meta-item">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 3h10v10H3z" rx="1"/><path d="M5.5 6h5M5.5 8.5h3"/></svg>
          ${task.notes.length}
        </span>`);
    }
    if (task.attachments && task.attachments.length > 0) {
      metaItems.push(`
        <span class="card-meta-item">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 13V5a3 3 0 0 1 6 0v7a2 2 0 0 1-4 0V5.5a1 1 0 0 1 2 0V11"/></svg>
          ${task.attachments.length}
        </span>`);
    }

    card.innerHTML = `
      ${thumbHtml}
      <div class="card-top">
        <span class="card-category" data-cat="${task.category}">${task.category}</span>
        <span class="card-priority" data-priority="${task.priority}" title="${task.priority} priority"></span>
      </div>
      <div class="card-title">${escapeHtml(task.title)}</div>
      ${task.description ? `<div class="card-description">${escapeHtml(task.description)}</div>` : ''}
      ${metaItems.length ? `<div class="card-meta">${metaItems.join('')}</div>` : ''}
    `;

    // Click to view detail
    card.addEventListener('click', (e) => {
      if (e.defaultPrevented) return;
      openDetailModal(task.id);
    });

    // Drag events
    card.addEventListener('dragstart', handleDragStart);
    card.addEventListener('dragend', handleDragEnd);

    // Touch: long-press opens move modal on mobile
    let longPressTimer = null;
    let isDraggingTouch = false;

    card.addEventListener('touchstart', () => {
      longPressTimer = setTimeout(() => {
        isDraggingTouch = true;
        card.classList.add('dragging');
      }, 400);
    }, { passive: true });

    card.addEventListener('touchmove', () => {
      if (!isDraggingTouch) clearTimeout(longPressTimer);
    }, { passive: true });

    card.addEventListener('touchend', (e) => {
      clearTimeout(longPressTimer);
      if (isDraggingTouch) {
        isDraggingTouch = false;
        card.classList.remove('dragging');
        currentDetailId = task.id;
        openMoveModal();
        e.preventDefault();
      }
    });

    return card;
  }

  // ── Drag & Drop ─────────────────────────────

  let draggedId = null;

  function handleDragStart(e) {
    draggedId = e.target.closest('.task-card').dataset.id;
    e.target.closest('.task-card').classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', draggedId);
  }

  function handleDragEnd(e) {
    e.target.closest('.task-card').classList.remove('dragging');
    document.querySelectorAll('.column-tasks').forEach(col => col.classList.remove('drag-over'));
    draggedId = null;
  }

  function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    e.currentTarget.classList.add('drag-over');
  }

  function handleDragLeave(e) {
    e.currentTarget.classList.remove('drag-over');
  }

  function handleDrop(e) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    const id = e.dataTransfer.getData('text/plain') || draggedId;
    const newStatus = e.currentTarget.dataset.status;
    if (id && newStatus) {
      tasksCollection.doc(id).update({
        status: newStatus,
        updatedAt: new Date().toISOString()
      });
    }
  }

  // ── Task Modal ──────────────────────────────

  function openTaskModal(task = null, defaultStatus = 'todo') {
    currentEditId = task ? task.id : null;
    modalTitle.textContent = task ? 'Edit Task' : 'New Task';
    deleteTaskBtn.style.display = task ? 'inline-flex' : 'none';

    document.getElementById('taskTitle').value = task ? task.title : '';
    document.getElementById('taskDescription').value = task ? (task.description || '') : '';
    document.getElementById('taskStatus').value = task ? task.status : defaultStatus;
    document.getElementById('taskPriority').value = task ? task.priority : 'medium';
    document.getElementById('taskCategory').value = task ? task.category : 'design';
    document.getElementById('taskDue').value = task ? (task.dueDate || '') : '';
    document.getElementById('taskId').value = task ? task.id : '';

    tempNotes = task ? [...(task.notes || [])] : [];
    tempAttachments = task ? [...(task.attachments || [])] : [];

    renderNotes();
    renderAttachments();

    taskModal.classList.add('open');
    setTimeout(() => document.getElementById('taskTitle').focus(), 200);
  }

  function closeTaskModal() {
    taskModal.classList.remove('open');
    currentEditId = null;
    tempNotes = [];
    tempAttachments = [];
    taskForm.reset();
  }

  function handleSaveTask(e) {
    e.preventDefault();

    const title = document.getElementById('taskTitle').value.trim();
    if (!title) return;

    const taskData = {
      title,
      description: document.getElementById('taskDescription').value.trim(),
      status: document.getElementById('taskStatus').value,
      priority: document.getElementById('taskPriority').value,
      category: document.getElementById('taskCategory').value,
      dueDate: document.getElementById('taskDue').value || null,
      notes: [...tempNotes],
      attachments: [...tempAttachments],
      updatedAt: new Date().toISOString(),
    };

    if (currentEditId) {
      // Update existing task
      tasksCollection.doc(currentEditId).update(taskData);
    } else {
      // Create new task
      taskData.createdAt = new Date().toISOString();
      tasksCollection.add(taskData);
    }

    closeTaskModal();
  }

  // ── Notes ───────────────────────────────────

  function addNote() {
    const text = noteInput.value.trim();
    if (!text) return;
    tempNotes.push({
      text,
      time: new Date().toISOString(),
    });
    noteInput.value = '';
    renderNotes();
    noteInput.focus();
  }

  function renderNotes() {
    notesList.innerHTML = '';
    tempNotes.forEach((note, i) => {
      const el = document.createElement('div');
      el.className = 'note-item';
      el.innerHTML = `
        <span class="note-text">${escapeHtml(note.text)}</span>
        <span class="note-time">${formatDateTime(note.time)}</span>
        <button type="button" class="note-delete" data-index="${i}">&times;</button>
      `;
      el.querySelector('.note-delete').addEventListener('click', () => {
        tempNotes.splice(i, 1);
        renderNotes();
      });
      notesList.appendChild(el);
    });
  }

  // ── Image Attachments ───────────────────────

  function handleImageUpload(e) {
    const files = Array.from(e.target.files);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        // Resize to keep Firestore documents under 1MB
        resizeImage(reader.result, 600, (resized) => {
          tempAttachments.push(resized);
          renderAttachments();
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  }

  function resizeImage(dataUrl, maxSize, callback) {
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      if (w > maxSize || h > maxSize) {
        if (w > h) { h = Math.round(h * maxSize / w); w = maxSize; }
        else { w = Math.round(w * maxSize / h); h = maxSize; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.src = dataUrl;
  }

  function renderAttachments() {
    attachmentsGrid.innerHTML = '';
    tempAttachments.forEach((src, i) => {
      const thumb = document.createElement('div');
      thumb.className = 'attachment-thumb';
      thumb.innerHTML = `
        <img src="${src}" alt="Attachment ${i + 1}">
        <button type="button" class="remove-attachment" data-index="${i}">&times;</button>
      `;
      thumb.querySelector('.remove-attachment').addEventListener('click', (e) => {
        e.stopPropagation();
        tempAttachments.splice(i, 1);
        renderAttachments();
      });
      thumb.querySelector('img').addEventListener('click', (e) => {
        e.stopPropagation();
        openLightbox(src);
      });
      attachmentsGrid.appendChild(thumb);
    });
  }

  // ── Detail Modal ────────────────────────────

  function openDetailModal(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    currentDetailId = id;

    document.getElementById('detailTitle').textContent = task.title;

    const statusLabels = {
      'todo': 'To Do',
      'in-progress': 'In Progress',
      'review': 'Review',
      'done': 'Done'
    };

    const statusDotClass = {
      'todo': 'dot-todo',
      'in-progress': 'dot-progress',
      'review': 'dot-review',
      'done': 'dot-done'
    };

    let html = `
      <div class="detail-status">
        <span class="column-dot ${statusDotClass[task.status]}"></span>
        ${statusLabels[task.status]}
      </div>
      <div class="detail-meta-grid">
        <span class="detail-meta-label">Priority</span>
        <span class="detail-meta-value">${capitalize(task.priority)}</span>
        <span class="detail-meta-label">Category</span>
        <span class="detail-meta-value">${capitalize(task.category)}</span>
        ${task.dueDate ? `
          <span class="detail-meta-label">Due Date</span>
          <span class="detail-meta-value">${formatDate(task.dueDate)}</span>
        ` : ''}
        <span class="detail-meta-label">Created</span>
        <span class="detail-meta-value">${formatDateTime(task.createdAt)}</span>
      </div>
    `;

    if (task.description) {
      html += `
        <div class="detail-section">
          <h3>Description</h3>
          <div class="detail-description">${escapeHtml(task.description)}</div>
        </div>`;
    }

    if (task.notes && task.notes.length > 0) {
      html += `
        <div class="detail-section">
          <h3>Notes (${task.notes.length})</h3>
          <div class="notes-list">
            ${task.notes.map(n => `
              <div class="note-item">
                <span class="note-text">${escapeHtml(n.text)}</span>
                <span class="note-time">${formatDateTime(n.time)}</span>
              </div>
            `).join('')}
          </div>
        </div>`;
    }

    if (task.attachments && task.attachments.length > 0) {
      html += `
        <div class="detail-section">
          <h3>Attachments (${task.attachments.length})</h3>
          <div class="detail-images">
            ${task.attachments.map((src, i) => `
              <img src="${src}" alt="Attachment ${i + 1}" data-src="${src}">
            `).join('')}
          </div>
        </div>`;
    }

    document.getElementById('detailBody').innerHTML = html;

    // Image click → lightbox
    document.querySelectorAll('.detail-images img').forEach(img => {
      img.addEventListener('click', () => openLightbox(img.dataset.src));
    });

    // Mark current status in move modal
    document.querySelectorAll('.move-option').forEach(btn => {
      btn.classList.toggle('current', btn.dataset.move === task.status);
    });

    taskDetailModal.classList.add('open');
  }

  function closeDetailModal() {
    taskDetailModal.classList.remove('open');
    currentDetailId = null;
  }

  // ── Move Modal ──────────────────────────────

  function openMoveModal() {
    const task = tasks.find(t => t.id === currentDetailId);
    if (task) {
      document.querySelectorAll('.move-option').forEach(btn => {
        btn.classList.toggle('current', btn.dataset.move === task.status);
      });
    }
    moveModal.classList.add('open');
  }

  function closeMoveModal() {
    moveModal.classList.remove('open');
  }

  // ── Lightbox ────────────────────────────────

  function openLightbox(src) {
    let lightbox = document.querySelector('.lightbox');
    if (!lightbox) {
      lightbox = document.createElement('div');
      lightbox.className = 'lightbox';
      lightbox.addEventListener('click', closeLightbox);
      document.body.appendChild(lightbox);
    }
    lightbox.innerHTML = `<img src="${src}" alt="Full size">`;
    lightbox.classList.add('open');
  }

  function closeLightbox() {
    const lb = document.querySelector('.lightbox');
    if (lb) lb.classList.remove('open');
  }

  // ── Utilities ───────────────────────────────

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.replace(/-/g, ' ').slice(1);
  }

  function formatDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
      ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

})();
