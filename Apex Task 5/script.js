(() => {
  'use strict';

  /* ============================================================
     STATE + PERSISTENCE
     ============================================================ */
  const STORAGE_KEY = 'stacks.books.v1';
  const SPINE_COLORS = ['#2F4A3B', '#B98B3E', '#A6512E', '#274156', '#5B3A54'];

  const seedBooks = () => ([
    { id: uid(), title: 'The Silent Cartographer', author: 'Nadia Voss', genre: 'Fiction', isbn: '978-1-2345-0001', copies: 3, addedAt: Date.now() - 9e8, loans: [] },
    { id: uid(), title: 'A Brief History of Tides', author: 'Marcus Ohene', genre: 'Science', isbn: '978-1-2345-0002', copies: 2, addedAt: Date.now() - 8e8, loans: [] },
    { id: uid(), title: 'Letters from the Interior', author: 'Rosa Kell', genre: 'Non-fiction', isbn: '978-1-2345-0003', copies: 1, addedAt: Date.now() - 7e8, loans: [] },
    { id: uid(), title: 'The Cartwright Ledger', author: 'Owen Price', genre: 'History', isbn: '978-1-2345-0004', copies: 2, addedAt: Date.now() - 6e8, loans: [] },
    { id: uid(), title: 'Salt & Signal', author: 'Ines Farrow', genre: 'Fiction', isbn: '978-1-2345-0005', copies: 4, addedAt: Date.now() - 5e8, loans: [] },
    { id: uid(), title: 'Notes on a Quiet Century', author: 'Halden Reyes', genre: 'Biography', isbn: '978-1-2345-0006', copies: 1, addedAt: Date.now() - 4e8, loans: [] },
    { id: uid(), title: 'The Orchard Almanac', author: 'Marcus Ohene', genre: 'Non-fiction', isbn: '978-1-2345-0007', copies: 2, addedAt: Date.now() - 3e8, loans: [] },
    { id: uid(), title: 'Fieldwork', author: 'Priya Nandan', genre: 'Poetry', isbn: '978-1-2345-0008', copies: 1, addedAt: Date.now() - 2e8, loans: [] },
  ]);

  function uid(){ return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }

  function loadBooks(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { const seeded = seedBooks(); saveBooks(seeded); return seeded; }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error('bad shape');
      return parsed;
    }catch(err){
      console.warn('Could not read saved catalog, starting fresh.', err);
      const seeded = seedBooks();
      saveBooks(seeded);
      return seeded;
    }
  }

  function saveBooks(books){
    try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(books)); }
    catch(err){ console.warn('Could not save catalog (storage may be full or unavailable).', err); }
  }

  let books = loadBooks();

  /* ============================================================
     DERIVED HELPERS
     ============================================================ */
  function activeLoan(book){ return book.loans.find(l => !l.returnedAt) || null; }
  function copiesAvailable(book){ return book.loans.filter(l => !l.returnedAt).length < book.copies; }
  function isOverdue(loan){ return loan && !loan.returnedAt && loan.dueDate < Date.now(); }
  function daysLate(loan){ return Math.max(1, Math.ceil((Date.now() - loan.dueDate) / 86400000)); }

  function callNumber(book){
    const genreTag = (book.genre || 'GEN').slice(0, 3).toUpperCase();
    const authorTag = (book.author || 'ANON').split(' ').pop().slice(0, 3).toUpperCase();
    return `${genreTag} ${authorTag} ${book.id.slice(0, 3).toUpperCase()}`;
  }

  function spineColor(genre){
    let hash = 0;
    for (let i = 0; i < (genre || '').length; i++) hash = (hash * 31 + genre.charCodeAt(i)) >>> 0;
    return SPINE_COLORS[hash % SPINE_COLORS.length];
  }

  function fmtDate(ts){
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /* ============================================================
     DOM REFS
     ============================================================ */
  const $ = sel => document.querySelector(sel);
  const catalogEl = $('#catalog');
  const emptyStateEl = $('#emptyState');
  const resultCountEl = $('#resultCount');
  const searchInput = $('#searchInput');
  const genreFilter = $('#genreFilter');
  const statusFilter = $('#statusFilter');
  const sortFilter = $('#sortFilter');

  const statTotal = $('#statTotal');
  const statAvailable = $('#statAvailable');
  const statBorrowed = $('#statBorrowed');
  const statOverdue = $('#statOverdue');

  const navButtons = document.querySelectorAll('.nav-btn');
  const viewPanels = document.querySelectorAll('.view');

  const bookModalBackdrop = $('#bookModalBackdrop');
  const bookForm = $('#bookForm');
  const bookModalTitle = $('#bookModalTitle');
  const submitBookForm = $('#submitBookForm');
  const callNumberPreview = $('#callNumberPreview');

  const checkoutModalBackdrop = $('#checkoutModalBackdrop');
  const checkoutForm = $('#checkoutForm');
  const checkoutBookTitle = $('#checkoutBookTitle');
  const dueDatePreview = $('#dueDatePreview');

  const toastEl = $('#toast');
  const circulationBody = $('#circulationBody');
  const circulationEmpty = $('#circulationEmpty');
  const overdueBody = $('#overdueBody');
  const overdueEmpty = $('#overdueEmpty');

  /* ============================================================
     TOAST
     ============================================================ */
  let toastTimer = null;
  function showToast(msg){
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2600);
  }

  /* ============================================================
     VIEW SWITCHING
     ============================================================ */
  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      navButtons.forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      const target = btn.dataset.view;
      viewPanels.forEach(p => { p.hidden = p.dataset.viewPanel !== target; });
      if (target === 'circulation') renderCirculation();
      if (target === 'overdue') renderOverdue();
    });
  });

  /* ============================================================
     GENRE FILTER OPTIONS (kept in sync with data)
     ============================================================ */
  function refreshGenreOptions(){
    const current = genreFilter.value;
    const genres = Array.from(new Set(books.map(b => b.genre))).sort();
    genreFilter.innerHTML = '<option value="all">All genres</option>' +
      genres.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
    if (genres.includes(current)) genreFilter.value = current;
  }

  function escapeHtml(str){
    return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  /* ============================================================
     RENDER: STATS
     ============================================================ */
  function renderStats(){
    const total = books.reduce((sum, b) => sum + b.copies, 0);
    let borrowedCount = 0, overdueCount = 0;
    books.forEach(b => {
      b.loans.forEach(l => {
        if (!l.returnedAt){
          borrowedCount++;
          if (isOverdue(l)) overdueCount++;
        }
      });
    });
    statTotal.textContent = total;
    statBorrowed.textContent = borrowedCount;
    statAvailable.textContent = Math.max(0, total - borrowedCount);
    statOverdue.textContent = overdueCount;
  }

  /* ============================================================
     RENDER: CATALOG (search / filter / sort applied here)
     ============================================================ */
  function getFilteredBooks(){
    const q = searchInput.value.trim().toLowerCase();
    const genre = genreFilter.value;
    const status = statusFilter.value;
    const sort = sortFilter.value;

    let list = books.filter(b => {
      const matchesQuery = !q ||
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        callNumber(b).toLowerCase().includes(q) ||
        (b.isbn || '').toLowerCase().includes(q);
      const matchesGenre = genre === 'all' || b.genre === genre;
      const available = copiesAvailable(b);
      const matchesStatus = status === 'all' || (status === 'available' ? available : !available);
      return matchesQuery && matchesGenre && matchesStatus;
    });

    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'author') list.sort((a, b) => a.author.localeCompare(b.author));
    else if (sort === 'recent') list.sort((a, b) => b.addedAt - a.addedAt);

    return list;
  }

  function renderCatalog(){
    const list = getFilteredBooks();
    resultCountEl.textContent = `${list.length} title${list.length === 1 ? '' : 's'} showing`;

    if (list.length === 0){
      catalogEl.innerHTML = '';
      emptyStateEl.hidden = false;
    } else {
      emptyStateEl.hidden = true;
      // Build with a fragment to minimize reflow/repaint (performance)
      const frag = document.createDocumentFragment();
      list.forEach(book => frag.appendChild(buildBookCard(book)));
      catalogEl.innerHTML = '';
      catalogEl.appendChild(frag);
    }
    renderStats();
  }

  function buildBookCard(book){
    const available = copiesAvailable(book);
    const loan = activeLoan(book);
    const overdue = loan && isOverdue(loan);
    const color = spineColor(book.genre);

    const card = document.createElement('article');
    card.className = 'book-card';
    card.style.setProperty('--spine-color', color);
    card.dataset.id = book.id;

    const activeLoans = book.loans.filter(l => !l.returnedAt).length;

    card.innerHTML = `
      <span class="punch" aria-hidden="true"></span>
      <span class="card-callno">${escapeHtml(callNumber(book))}</span>
      <h3 class="card-title">${escapeHtml(book.title)}</h3>
      <p class="card-author">${escapeHtml(book.author)}</p>
      <div class="card-genre-row">
        <span class="card-genre">${escapeHtml(book.genre)}</span>
        <span class="card-copies">${activeLoans}/${book.copies} out</span>
      </div>
      <div class="card-status-row">
        <span class="badge ${overdue ? 'badge-overdue' : available ? 'badge-available' : 'badge-borrowed'}">
          ${overdue ? 'Overdue' : available ? 'On shelf' : 'Checked out'}
        </span>
        <span class="card-actions">
          <button class="icon-btn" data-action="edit" title="Edit" aria-label="Edit ${escapeHtml(book.title)}">&#9998;</button>
          <button class="icon-btn" data-action="delete" title="Remove" aria-label="Remove ${escapeHtml(book.title)}">&#10005;</button>
        </span>
      </div>
      <button class="card-cta" data-action="${available ? 'checkout' : 'return'}" ${!available && !loan ? 'disabled' : ''}>
        ${available ? 'Check out' : 'Mark returned'}
      </button>
      ${!available ? `<span class="stamp ${overdue ? 'stamp-overdue' : ''}">${overdue ? 'Overdue' : 'Out'}</span>` : ''}
    `;
    return card;
  }

  // Event delegation for catalog actions (better performance than per-card listeners)
  catalogEl.addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const card = e.target.closest('.book-card');
    const book = books.find(b => b.id === card.dataset.id);
    if (!book) return;

    const action = btn.dataset.action;
    if (action === 'edit') openBookModal(book);
    if (action === 'delete') deleteBook(book);
    if (action === 'checkout') openCheckoutModal(book);
    if (action === 'return') returnBook(book);
  });

  /* ============================================================
     SEARCH / FILTER EVENTS (debounced search for performance)
     ============================================================ */
  function debounce(fn, delay){
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
  }
  searchInput.addEventListener('input', debounce(renderCatalog, 180));
  genreFilter.addEventListener('change', renderCatalog);
  statusFilter.addEventListener('change', renderCatalog);
  sortFilter.addEventListener('change', renderCatalog);

  /* ============================================================
     ADD / EDIT BOOK MODAL
     ============================================================ */
  const openAddBookBtn = $('#openAddBook');
  const closeBookModalBtn = $('#closeBookModal');
  const cancelBookFormBtn = $('#cancelBookForm');
  let editingId = null;

  function openBookModal(book){
    editingId = book ? book.id : null;
    bookModalTitle.textContent = book ? 'Edit Catalog Card' : 'Accession a Book';
    submitBookForm.textContent = book ? 'Save changes' : 'Add to shelf';
    $('#fieldTitle').value = book ? book.title : '';
    $('#fieldAuthor').value = book ? book.author : '';
    $('#fieldGenre').value = book ? book.genre : '';
    $('#fieldIsbn').value = book ? (book.isbn || '') : '';
    $('#fieldCopies').value = book ? book.copies : 1;
    updateCallNumberPreview();
    bookModalBackdrop.hidden = false;
    setTimeout(() => $('#fieldTitle').focus(), 30);
  }
  function closeBookModal(){ bookModalBackdrop.hidden = true; bookForm.reset(); editingId = null; }

  openAddBookBtn.addEventListener('click', () => openBookModal(null));
  closeBookModalBtn.addEventListener('click', closeBookModal);
  cancelBookFormBtn.addEventListener('click', closeBookModal);
  bookModalBackdrop.addEventListener('click', e => { if (e.target === bookModalBackdrop) closeBookModal(); });

  function updateCallNumberPreview(){
    const genre = $('#fieldGenre').value || 'GEN';
    const author = $('#fieldAuthor').value || 'Author';
    const preview = `${genre.slice(0,3).toUpperCase()} ${author.split(' ').pop().slice(0,3).toUpperCase()} ###`;
    callNumberPreview.textContent = `Call number will read approximately: ${preview}`;
  }
  ['#fieldGenre', '#fieldAuthor'].forEach(sel => $(sel).addEventListener('input', updateCallNumberPreview));

  bookForm.addEventListener('submit', e => {
    e.preventDefault();
    const title = $('#fieldTitle').value.trim();
    const author = $('#fieldAuthor').value.trim();
    const genre = $('#fieldGenre').value.trim();
    const isbn = $('#fieldIsbn').value.trim();
    const copies = Math.max(1, parseInt($('#fieldCopies').value, 10) || 1);

    if (!title || !author || !genre){ showToast('Please fill in title, author, and genre.'); return; }

    if (editingId){
      const book = books.find(b => b.id === editingId);
      const activeLoans = book.loans.filter(l => !l.returnedAt).length;
      if (copies < activeLoans){
        showToast(`Can't drop below ${activeLoans} copies — that many are checked out.`);
        return;
      }
      Object.assign(book, { title, author, genre, isbn, copies });
      showToast('Catalog card updated.');
    } else {
      books.unshift({ id: uid(), title, author, genre, isbn, copies, addedAt: Date.now(), loans: [] });
      showToast('Book accessioned to the shelf.');
    }
    saveBooks(books);
    refreshGenreOptions();
    renderCatalog();
    closeBookModal();
  });

  function deleteBook(book){
    const activeLoans = book.loans.filter(l => !l.returnedAt).length;
    if (activeLoans > 0){
      showToast('Return all copies before removing this title.');
      return;
    }
    if (!confirm(`Remove "${book.title}" from the catalog? This can't be undone.`)) return;
    books = books.filter(b => b.id !== book.id);
    saveBooks(books);
    refreshGenreOptions();
    renderCatalog();
    showToast('Book removed from catalog.');
  }

  /* ============================================================
     CHECKOUT / RETURN
     ============================================================ */
  const closeCheckoutModalBtn = $('#closeCheckoutModal');
  const cancelCheckoutBtn = $('#cancelCheckout');
  let checkoutTargetId = null;

  function openCheckoutModal(book){
    checkoutTargetId = book.id;
    checkoutBookTitle.textContent = `${book.title} — ${book.author}`;
    $('#borrowerName').value = '';
    $('#loanDays').value = '14';
    updateDuePreview();
    checkoutModalBackdrop.hidden = false;
    setTimeout(() => $('#borrowerName').focus(), 30);
  }
  function closeCheckoutModal(){ checkoutModalBackdrop.hidden = true; checkoutForm.reset(); checkoutTargetId = null; }

  closeCheckoutModalBtn.addEventListener('click', closeCheckoutModal);
  cancelCheckoutBtn.addEventListener('click', closeCheckoutModal);
  checkoutModalBackdrop.addEventListener('click', e => { if (e.target === checkoutModalBackdrop) closeCheckoutModal(); });

  function updateDuePreview(){
    const days = parseInt($('#loanDays').value, 10);
    const due = Date.now() + days * 86400000;
    dueDatePreview.textContent = `Due back: ${fmtDate(due)}`;
  }
  $('#loanDays').addEventListener('change', updateDuePreview);

  checkoutForm.addEventListener('submit', e => {
    e.preventDefault();
    const book = books.find(b => b.id === checkoutTargetId);
    if (!book) return;
    const borrower = $('#borrowerName').value.trim();
    if (!borrower){ showToast('Enter a borrower name.'); return; }
    const days = parseInt($('#loanDays').value, 10);

    book.loans.push({
      id: uid(),
      borrower,
      issuedAt: Date.now(),
      dueDate: Date.now() + days * 86400000,
      returnedAt: null,
    });
    saveBooks(books);
    renderCatalog();
    closeCheckoutModal();
    showToast(`"${book.title}" issued to ${borrower}.`);
  });

  function returnBook(book){
    const loan = activeLoan(book);
    if (!loan) return;
    loan.returnedAt = Date.now();
    saveBooks(books);
    renderCatalog();
    showToast(`"${book.title}" marked returned.`);
  }

  /* ============================================================
     CIRCULATION VIEW
     ============================================================ */
  function renderCirculation(){
    const rows = [];
    books.forEach(book => {
      book.loans.forEach(loan => {
        if (!loan.returnedAt) rows.push({ book, loan });
      });
    });
    rows.sort((a, b) => a.loan.dueDate - b.loan.dueDate);

    if (rows.length === 0){
      circulationBody.innerHTML = '';
      circulationEmpty.hidden = false;
      return;
    }
    circulationEmpty.hidden = true;
    circulationBody.innerHTML = rows.map(({ book, loan }) => {
      const overdue = isOverdue(loan);
      return `
        <tr>
          <td>${escapeHtml(book.title)}</td>
          <td>${escapeHtml(loan.borrower)}</td>
          <td class="mono">${fmtDate(loan.issuedAt)}</td>
          <td class="mono">${fmtDate(loan.dueDate)}</td>
          <td><span class="badge ${overdue ? 'badge-overdue' : 'badge-borrowed'}">${overdue ? 'Overdue' : 'On loan'}</span></td>
          <td><button class="return-btn" data-book="${book.id}">Mark returned</button></td>
        </tr>`;
    }).join('');
  }

  circulationBody.addEventListener('click', e => {
    const btn = e.target.closest('button[data-book]');
    if (!btn) return;
    const book = books.find(b => b.id === btn.dataset.book);
    if (book) { returnBook(book); renderCirculation(); }
  });

  /* ============================================================
     OVERDUE VIEW
     ============================================================ */
  function renderOverdue(){
    const rows = [];
    books.forEach(book => {
      book.loans.forEach(loan => {
        if (isOverdue(loan)) rows.push({ book, loan });
      });
    });
    rows.sort((a, b) => a.loan.dueDate - b.loan.dueDate);

    if (rows.length === 0){
      overdueBody.innerHTML = '';
      overdueEmpty.hidden = false;
      return;
    }
    overdueEmpty.hidden = true;
    overdueBody.innerHTML = rows.map(({ book, loan }) => `
      <tr>
        <td>${escapeHtml(book.title)}</td>
        <td>${escapeHtml(loan.borrower)}</td>
        <td class="mono">${fmtDate(loan.dueDate)}</td>
        <td class="mono">${daysLate(loan)}d</td>
        <td><button class="return-btn" data-book="${book.id}">Mark returned</button></td>
      </tr>`).join('');
  }

  overdueBody.addEventListener('click', e => {
    const btn = e.target.closest('button[data-book]');
    if (!btn) return;
    const book = books.find(b => b.id === btn.dataset.book);
    if (book) { returnBook(book); renderOverdue(); }
  });

  /* ============================================================
     GLOBAL KEYBOARD: Esc closes any open modal
     ============================================================ */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!bookModalBackdrop.hidden) closeBookModal();
    if (!checkoutModalBackdrop.hidden) closeCheckoutModal();
  });

  /* ============================================================
     INIT
     ============================================================ */
  refreshGenreOptions();
  renderCatalog();
})();