(() => {
  'use strict';

  const CATEGORIES = [
    { id: 'coffee', emoji: '☕', label: 'Ngopi' },
    { id: 'food', emoji: '🍜', label: 'Makan' },
    { id: 'movie', emoji: '🎬', label: 'Nonton' },
    { id: 'walk', emoji: '🎡', label: 'Jalan' },
    { id: 'fun', emoji: '🎨', label: 'Seru-seruan' },
    { id: 'other', emoji: '✨', label: 'Lainnya' }
  ];

  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

  const DECLINE_TEASES = [
    'Eits, kok kepencet yang ini sih? 😜',
    'Yakin skip? Padahal pilihannya seru-seru loh 👀',
    'Tombolnya lagi licin nih, coba klik yang biru aja 😄',
    'Masih dikejar juga 😭 Bentar lagi deh...'
  ];

  const PROFILE_STORAGE_KEY = 'ajakin_creator_profile_v1';

  const state = {
    places: [],
    slots: ['Sabtu sore jam 16.00', 'Minggu siang jam 13.00'],
    activeInvite: null,
    selectedPlaceIndices: new Set(),
    useCustomPlace: false,
    selectedSlot: '',
    useCustomSlot: false,
    declineAttempts: 0,
    isPreview: false
  };

  // ==================== DOM HELPERS ====================
  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function normalizeWaNumber(raw) {
    const digits = (raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('0')) return '62' + digits.slice(1);
    if (digits.startsWith('8')) return '62' + digits;
    return digits;
  }

  function extractSafeUrl(text) {
    if (!text) return null;
    const match = text.match(/https?:\/\/[^\s]+/i);
    if (!match) return null;
    try {
      const parsed = new URL(match[0]);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  // UTF-8 safe Base64URL encode/decode
  function encodePayload(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodePayload(token) {
    if (!token || typeof token !== 'string') return null;
    try {
      let b64 = token.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      const raw = JSON.parse(json);
      if (!raw || typeof raw !== 'object' || !raw.f || !Array.isArray(raw.p)) {
        return null;
      }
      return {
        from: String(raw.f).slice(0, 40),
        to: raw.t ? String(raw.t).slice(0, 40) : '',
        wa: raw.w ? normalizeWaNumber(String(raw.w)) : '',
        msg: raw.m ? String(raw.m).slice(0, 260) : 'Jalan santai yuk!',
        places: raw.p
          .filter((item) => Array.isArray(item) && item[0])
          .slice(0, 8)
          .map((item) => ({
            name: String(item[0]).slice(0, 80),
            cat: CATEGORY_MAP[item[1]] ? item[1] : 'other',
            note: item[2] ? String(item[2]).slice(0, 160) : ''
          })),
        slots: Array.isArray(raw.s)
          ? raw.s.map((s) => String(s).slice(0, 60)).filter(Boolean).slice(0, 6)
          : [],
        runaway: raw.r !== 0
      };
    } catch (_) {
      return null;
    }
  }

  // ==================== CONFETTI ====================
  function launchConfetti() {
    const canvas = $('confetti-canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#8B5CF6', '#38BDF8'];
    const particles = Array.from({ length: 65 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 140,
      w: 7 + Math.random() * 6,
      h: 5 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 4,
      vy: 2.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frame = 0;
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06;
        p.rot += p.vr;
        if (p.y < canvas.height + 30) alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      frame += 1;
      if (alive && frame < 150) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(tick);
  }

  // ==================== BUILDER MODE ====================
  function addBuilderPlace(initial = {}) {
    if (state.places.length >= 6) {
      showToast('Maksimal 6 opsi tempat biar dia nggak bingung milihnya 😄');
      return;
    }
    state.places.push({
      name: initial.name || '',
      cat: initial.cat || 'coffee',
      note: initial.note || ''
    });
    renderBuilderPlaces();
  }

  function renderBuilderPlaces() {
    const container = $('places-builder-list');
    container.innerHTML = '';

    state.places.forEach((place, idx) => {
      const card = document.createElement('div');
      card.className = 'place-builder-item';

      const head = document.createElement('div');
      head.className = 'place-item-head';

      const label = document.createElement('span');
      label.className = 'place-item-label';
      label.textContent = `Opsi Tempat #${idx + 1}`;
      head.appendChild(label);

      if (state.places.length > 1) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'btn-remove';
        removeBtn.textContent = 'Hapus';
        removeBtn.addEventListener('click', () => {
          state.places.splice(idx, 1);
          renderBuilderPlaces();
        });
        head.appendChild(removeBtn);
      }
      card.appendChild(head);

      const cats = document.createElement('div');
      cats.className = 'cat-picker';
      CATEGORIES.forEach((cat) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cat-chip' + (place.cat === cat.id ? ' active' : '');
        btn.textContent = `${cat.emoji} ${cat.label}`;
        btn.addEventListener('click', () => {
          place.cat = cat.id;
          renderBuilderPlaces();
        });
        cats.appendChild(btn);
      });
      card.appendChild(cats);

      const nameField = document.createElement('div');
      nameField.className = 'field';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.maxLength = 80;
      nameInput.placeholder = 'Nama tempat (misal: Kopi Tuku Cipete)';
      nameInput.value = place.name;
      nameInput.addEventListener('input', (e) => {
        place.name = e.target.value;
      });
      nameField.appendChild(nameInput);
      card.appendChild(nameField);

      const noteField = document.createElement('div');
      noteField.className = 'field';
      const noteInput = document.createElement('input');
      noteInput.type = 'text';
      noteInput.maxLength = 150;
      noteInput.placeholder = 'Catatan / link Google Maps (opsional)';
      noteInput.value = place.note;
      noteInput.addEventListener('input', (e) => {
        place.note = e.target.value;
      });
      noteField.appendChild(noteInput);
      card.appendChild(noteField);

      container.appendChild(card);
    });
  }

  function renderBuilderSlots() {
    const container = $('slots-builder-list');
    container.innerHTML = '';

    state.slots.forEach((slot, idx) => {
      const pill = document.createElement('span');
      pill.className = 'slot-pill-edit';

      const text = document.createElement('span');
      text.textContent = slot;
      pill.appendChild(text);

      const del = document.createElement('button');
      del.type = 'button';
      del.setAttribute('aria-label', `Hapus waktu ${slot}`);
      del.textContent = '×';
      del.addEventListener('click', () => {
        state.slots.splice(idx, 1);
        renderBuilderSlots();
      });
      pill.appendChild(del);

      container.appendChild(pill);
    });
  }

  function collectBuilderPayload() {
    const from = $('input-from').value.trim();
    const to = $('input-to').value.trim();
    const waRaw = $('input-wa').value.trim();
    const msg = $('input-msg').value.trim();
    const runaway = $('input-runaway').checked;

    if (!from) {
      showToast('Isi nama kamu dulu ya 😊');
      $('input-from').focus();
      return null;
    }

    const validPlaces = state.places
      .map((p) => ({
        name: p.name.trim(),
        cat: p.cat,
        note: p.note.trim()
      }))
      .filter((p) => p.name.length > 0);

    if (validPlaces.length === 0) {
      showToast('Tambahkan minimal 1 opsi tempat dulu ya 📍');
      return null;
    }

    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ from, wa: waRaw }));
    } catch (_) {
      // Ignore storage quota errors
    }

    return {
      f: from,
      t: to || undefined,
      w: normalizeWaNumber(waRaw) || undefined,
      m: msg || 'Jalan santai yuk! Aku udah siapin beberapa opsi tempat seru nih.',
      p: validPlaces.map((p) => (p.note ? [p.name, p.cat, p.note] : [p.name, p.cat])),
      s: state.slots.length ? state.slots : undefined,
      r: runaway ? 1 : 0
    };
  }

  function buildShareUrl(compactPayload) {
    const token = encodePayload(compactPayload);
    const base = window.location.href.split('#')[0].split('?')[0];
    return `${base}#d=${token}`;
  }

  function fillSampleData() {
    if (!$('input-from').value.trim()) $('input-from').value = 'Rizci';
    if (!$('input-to').value.trim()) $('input-to').value = 'Kamu';
    if (!$('input-msg').value.trim()) {
      $('input-msg').value = 'Weekend ini keluar santai yuk? Pilih tempat yang paling oke menurut kamu, atau usulin sendiri kalau kurang cocok!';
    }
    state.places = [
      { name: 'Kopi Nalar Senopati', cat: 'coffee', note: 'Suasananya cozy buat ngobrol santai' },
      { name: 'Marugame Udon / Ramen', cat: 'food', note: 'Kalau lagi pengen makan hangat' },
      { name: 'Nonton Bioskop + Gelato', cat: 'movie', note: 'Bebas pilih film yang lagi tayang' }
    ];
    state.slots = ['Sabtu sore jam 16.00', 'Minggu siang jam 13.00'];
    renderBuilderPlaces();
    renderBuilderSlots();
    showToast('Contoh ide tempat sudah diisi ✨');
  }

  // ==================== INVITE MODE ====================
  function showView(viewId) {
    $('view-builder').classList.toggle('hidden', viewId !== 'builder');
    $('view-invite').classList.toggle('hidden', viewId !== 'invite');
  }

  function showInviteStep(stepName) {
    ['ask', 'picker', 'done', 'declined'].forEach((s) => {
      $(`invite-step-${s}`).classList.toggle('hidden', s !== stepName);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetInviteSelections() {
    state.selectedPlaceIndices = new Set();
    state.useCustomPlace = false;
    state.selectedSlot = '';
    state.useCustomSlot = false;
    state.declineAttempts = 0;

    $('input-custom-place-name').value = '';
    $('input-custom-place-note').value = '';
    $('input-custom-slot').value = '';
    $('input-reply-note').value = '';
    $('custom-place-card').classList.remove('selected');
    $('custom-place-fields').classList.add('hidden');
    $('btn-toggle-custom-place').setAttribute('aria-expanded', 'false');
    $('custom-slot-wrap').classList.add('hidden');
    $('runaway-tease').classList.add('hidden');
    $('runaway-tease').textContent = '';

    const declineBtn = $('btn-decline-invite');
    declineBtn.style.transform = '';
    declineBtn.classList.remove('btn-runaway-active');
    declineBtn.textContent = 'Hmm, skip dulu 😅';
  }

  function openInviteView(invite, isPreview = false) {
    state.activeInvite = invite;
    state.isPreview = isPreview;
    resetInviteSelections();

    $('preview-banner').classList.toggle('hidden', !isPreview);
    document.querySelector('.invite-footer').classList.toggle('hidden', isPreview);

    const toDisplay = invite.to || 'Kamu';
    document.title = `Ajakan Jalan buat ${toDisplay} ✨`;

    $('invite-from-badge').textContent = `Dari ${invite.from} ✨`;
    $('invite-greeting').textContent = `Hai ${toDisplay}!`;
    $('invite-message').textContent = invite.msg;
    $('picker-from-tag').textContent = `Ide dari ${invite.from}`;
    $('note-to-name').textContent = invite.from;
    $('done-from-name').textContent = invite.from;

    renderInvitePlaces();
    renderInviteSlots();

    showView('invite');
    showInviteStep('ask');
  }

  function renderInvitePlaces() {
    const container = $('invite-places-list');
    container.innerHTML = '';

    state.activeInvite.places.forEach((place, idx) => {
      const cat = CATEGORY_MAP[place.cat] || CATEGORY_MAP.other;
      const card = document.createElement('div');
      card.className = 'place-choice' + (state.selectedPlaceIndices.has(idx) ? ' selected' : '');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'place-choice-btn';

      const emoji = document.createElement('span');
      emoji.className = 'choice-emoji';
      emoji.textContent = cat.emoji;

      const meta = document.createElement('span');
      meta.className = 'choice-meta';

      const catBadge = document.createElement('span');
      catBadge.className = 'choice-cat-badge';
      catBadge.textContent = cat.label;

      const title = document.createElement('strong');
      title.textContent = place.name;

      meta.appendChild(catBadge);
      meta.appendChild(title);

      if (place.note) {
        const note = document.createElement('small');
        note.textContent = place.note;
        meta.appendChild(note);
      }

      const check = document.createElement('span');
      check.className = 'check-circle';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';

      btn.appendChild(emoji);
      btn.appendChild(meta);
      btn.appendChild(check);

      btn.addEventListener('click', () => {
        if (state.selectedPlaceIndices.has(idx)) {
          state.selectedPlaceIndices.delete(idx);
          card.classList.remove('selected');
        } else {
          state.selectedPlaceIndices.add(idx);
          card.classList.add('selected');
        }
      });

      card.appendChild(btn);

      const safeUrl = extractSafeUrl(place.note);
      if (safeUrl) {
        const link = document.createElement('a');
        link.className = 'maps-link';
        link.href = safeUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = '🗺️ Buka Lokasi di Maps';
        card.appendChild(link);
      }

      container.appendChild(card);
    });
  }

  function renderInviteSlots() {
    const container = $('invite-slots-list');
    container.innerHTML = '';

    const slots = state.activeInvite.slots;
    if (slots.length > 0 && !state.selectedSlot && !state.useCustomSlot) {
      state.selectedSlot = slots[0];
    }

    slots.forEach((slot) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-choice' + (!state.useCustomSlot && state.selectedSlot === slot ? ' selected' : '');
      btn.textContent = slot;
      btn.addEventListener('click', () => {
        state.useCustomSlot = false;
        state.selectedSlot = slot;
        $('custom-slot-wrap').classList.add('hidden');
        renderInviteSlots();
      });
      container.appendChild(btn);
    });

    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = 'slot-choice' + (state.useCustomSlot ? ' selected' : '');
    customBtn.textContent = '🗓️ Usulin waktu lain';
    customBtn.addEventListener('click', () => {
      state.useCustomSlot = true;
      state.selectedSlot = '';
      $('custom-slot-wrap').classList.remove('hidden');
      renderInviteSlots();
      $('input-custom-slot').focus();
    });
    container.appendChild(customBtn);

    if (slots.length === 0) {
      state.useCustomSlot = true;
      $('custom-slot-wrap').classList.remove('hidden');
    }
  }

  function moveDeclineButton(e) {
    const invite = state.activeInvite;
    if (!invite || !invite.runaway) return;

    if (state.declineAttempts >= 4) {
      return; // After 4 attempts let them click gently
    }

    if (e && e.cancelable) e.preventDefault();
    state.declineAttempts += 1;

    const btn = $('btn-decline-invite');
    const arena = $('ask-arena');
    const maxX = Math.max(40, Math.min(110, (arena.clientWidth - btn.offsetWidth) / 2 + 40));
    const dx = (Math.random() > 0.5 ? 1 : -1) * (35 + Math.random() * maxX);
    const dy = (Math.random() > 0.5 ? 1 : -1) * (14 + Math.random() * 34);

    btn.classList.add('btn-runaway-active');
    btn.style.transform = `translate(${dx.toFixed(0)}px, ${dy.toFixed(0)}px)`;

    const tease = $('runaway-tease');
    tease.classList.remove('hidden');
    tease.textContent = DECLINE_TEASES[Math.min(state.declineAttempts - 1, DECLINE_TEASES.length - 1)];

    if (state.declineAttempts >= 4) {
      btn.style.transform = '';
      btn.textContent = 'Beneran belum bisa dulu nih 🙏';
    }
  }

  function buildWhatsAppReplyText(choice) {
    const inv = state.activeInvite;
    const lines = [
      `Hai ${inv.from}! 🙌 Aku udah buka ajakan jalan dari kamu nih~`,
      '',
      '✅ Boleh, aku ikut!'
    ];

    if (choice.pickedPlaces.length > 0) {
      lines.push(`📍 Pilihan tempat: ${choice.pickedPlaces.join(', ')}`);
    }
    if (choice.customPlace) {
      const extra = choice.customNote ? ` (${choice.customNote})` : '';
      lines.push(`💡 Usulan tempatku: ${choice.customPlace}${extra}`);
    }
    if (choice.slot) {
      lines.push(`🗓️ Waktu: ${choice.slot}`);
    }
    if (choice.note) {
      lines.push(`💬 Catatan: ${choice.note}`);
    }
    return lines.join('\n');
  }

  function buildWaHref(number, text) {
    const encoded = encodeURIComponent(text);
    return number ? `https://wa.me/${number}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  }

  function confirmInviteChoice() {
    const pickedPlaces = Array.from(state.selectedPlaceIndices)
      .sort((a, b) => a - b)
      .map((idx) => state.activeInvite.places[idx].name);

    const customPlace = state.useCustomPlace ? $('input-custom-place-name').value.trim() : '';
    const customNote = state.useCustomPlace ? $('input-custom-place-note').value.trim() : '';

    if (state.useCustomPlace && !customPlace && pickedPlaces.length === 0) {
      showToast('Ketik nama tempat usulanmu dulu ya 💡');
      $('input-custom-place-name').focus();
      return;
    }

    if (pickedPlaces.length === 0 && !customPlace) {
      showToast('Pilih minimal 1 tempat, atau usulin tempatmu sendiri 📍');
      return;
    }

    let finalSlot = state.selectedSlot;
    if (state.useCustomSlot) {
      finalSlot = $('input-custom-slot').value.trim();
      if (!finalSlot) {
        showToast('Isi waktu yang kamu bisa dulu ya 🗓️');
        $('input-custom-slot').focus();
        return;
      }
    }

    const note = $('input-reply-note').value.trim();
    const choice = { pickedPlaces, customPlace, customNote, slot: finalSlot, note };
    const replyText = buildWhatsAppReplyText(choice);

    // Render summary safely
    const box = $('summary-box');
    box.innerHTML = '';

    const addRow = (label, val) => {
      if (!val) return;
      const row = document.createElement('div');
      row.className = 'summary-row';
      const strong = document.createElement('strong');
      strong.textContent = label;
      const span = document.createElement('span');
      span.textContent = val;
      row.appendChild(strong);
      row.appendChild(span);
      box.appendChild(row);
    };

    if (pickedPlaces.length) addRow('Pilihan', pickedPlaces.join(', '));
    if (customPlace) addRow('Usulanmu', customNote ? `${customPlace} (${customNote})` : customPlace);
    addRow('Waktu', finalSlot);
    if (note) addRow('Catatan', note);

    const waBtn = $('btn-send-reply-wa');
    waBtn.href = buildWaHref(state.activeInvite.wa, replyText);
    waBtn.textContent = state.activeInvite.wa
      ? `💬 Kirim ke WhatsApp ${state.activeInvite.from}`
      : '💬 Kirim via WhatsApp';

    $('btn-copy-reply').onclick = async () => {
      try {
        await navigator.clipboard.writeText(replyText);
        showToast('Teks balasan berhasil disalin 📋');
      } catch (_) {
        showToast('Gagal menyalin otomatis, silakan kirim lewat WA');
      }
    };

    showInviteStep('done');
    launchConfetti();
  }

  // ==================== ROUTING & INIT ====================
  function getInviteFromLocation() {
    const hash = window.location.hash || '';
    const hashMatch = hash.match(/d=([^&]+)/);
    if (hashMatch) return decodePayload(hashMatch[1]);

    const params = new URLSearchParams(window.location.search);
    const queryToken = params.get('d');
    if (queryToken) return decodePayload(queryToken);

    return null;
  }

  function initEvents() {
    // Message preset chips
    document.querySelectorAll('.msg-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('input-msg').value = btn.dataset.msg || '';
      });
    });

    $('btn-add-place').addEventListener('click', () => addBuilderPlace());
    $('btn-fill-sample').addEventListener('click', fillSampleData);

    $('btn-add-slot').addEventListener('click', () => {
      const val = $('input-new-slot').value.trim();
      if (!val) return;
      if (state.slots.length >= 6) {
        showToast('Maksimal 6 opsi waktu ya');
        return;
      }
      state.slots.push(val);
      $('input-new-slot').value = '';
      renderBuilderSlots();
    });

    $('input-new-slot').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('btn-add-slot').click();
      }
    });

    $('builder-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = collectBuilderPayload();
      if (!payload) return;

      const url = buildShareUrl(payload);
      $('generated-url').value = url;
      $('result-card').classList.remove('hidden');

      const shareMsg = `Hai${payload.t ? ' ' + payload.t : ''}! Aku ada ajakan jalan santai nih ✨ Coba buka link ini di HP ya:\n${url}`;
      $('btn-share-wa').onclick = () => {
        window.open(`https://wa.me/?text=${encodeURIComponent(shareMsg)}`, '_blank', 'noopener,noreferrer');
      };

      const nativeBtn = $('btn-native-share');
      if (navigator.share) {
        nativeBtn.classList.remove('hidden');
        nativeBtn.onclick = () => {
          navigator.share({
            title: `Ajakan dari ${payload.f} ✨`,
            text: payload.m,
            url
          }).catch(() => {});
        };
      }

      $('result-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      showToast('Link ajakan siap dikirim! 🎉');
    });

    $('btn-copy-url').addEventListener('click', async () => {
      const url = $('generated-url').value;
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        showToast('Link disalin! Tinggal kirim ke dia ✨');
      } catch (_) {
        $('generated-url').select();
        document.execCommand('copy');
        showToast('Link disalin!');
      }
    });

    const openBuilderPreview = () => {
      const payload = collectBuilderPayload();
      if (!payload) return;
      const decoded = decodePayload(encodePayload(payload));
      if (decoded) openInviteView(decoded, true);
    };

    $('btn-preview').addEventListener('click', openBuilderPreview);
    $('btn-open-preview').addEventListener('click', openBuilderPreview);

    $('btn-back-to-edit').addEventListener('click', () => {
      $('preview-banner').classList.add('hidden');
      document.title = 'Ajakin — Buat Ajakan Jalan Santai';
      showView('builder');
    });

    // Invite stage actions
    $('btn-accept-invite').addEventListener('click', () => {
      launchConfetti();
      showInviteStep('picker');
    });

    const declineBtn = $('btn-decline-invite');
    declineBtn.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') moveDeclineButton(e);
    });
    declineBtn.addEventListener('touchstart', (e) => {
      if (state.activeInvite?.runaway && state.declineAttempts < 4) {
        moveDeclineButton(e);
      }
    }, { passive: false });
    declineBtn.addEventListener('click', (e) => {
      if (state.activeInvite?.runaway && state.declineAttempts < 4) {
        moveDeclineButton(e);
        return;
      }
      const inv = state.activeInvite;
      const text = `Hai ${inv.from}, makasih udah ngajak ya! Tapi kayanya aku belum bisa dulu nih, lain kali kabarin lagi ya 😊`;
      $('btn-decline-wa').href = buildWaHref(inv.wa, text);
      showInviteStep('declined');
    });

    $('btn-reconsider').addEventListener('click', () => {
      launchConfetti();
      showInviteStep('picker');
    });

    $('btn-toggle-custom-place').addEventListener('click', () => {
      state.useCustomPlace = !state.useCustomPlace;
      $('custom-place-card').classList.toggle('selected', state.useCustomPlace);
      $('custom-place-fields').classList.toggle('hidden', !state.useCustomPlace);
      $('btn-toggle-custom-place').setAttribute('aria-expanded', String(state.useCustomPlace));
      if (state.useCustomPlace) {
        $('input-custom-place-name').focus();
      }
    });

    $('btn-confirm-choice').addEventListener('click', confirmInviteChoice);
    $('btn-edit-choice').addEventListener('click', () => showInviteStep('picker'));

    $('btn-make-own').addEventListener('click', () => {
      window.location.hash = '';
      if (window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      document.title = 'Ajakin — Buat Ajakan Jalan Santai';
      showView('builder');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    window.addEventListener('hashchange', () => {
      const invite = getInviteFromLocation();
      if (invite) {
        openInviteView(invite, false);
      } else {
        document.title = 'Ajakin — Buat Ajakan Jalan Santai';
        showView('builder');
      }
    });
  }

  function bootstrap() {
    // Load saved creator profile if any
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || 'null');
      if (saved) {
        if (saved.from) $('input-from').value = saved.from;
        if (saved.wa) $('input-wa').value = saved.wa;
      }
    } catch (_) {
      // Ignore invalid localStorage
    }

    // Initialize 2 empty place slots
    addBuilderPlace({ name: '', cat: 'coffee', note: '' });
    addBuilderPlace({ name: '', cat: 'food', note: '' });
    renderBuilderSlots();
    initEvents();

    const invite = getInviteFromLocation();
    if (invite) {
      openInviteView(invite, false);
    } else {
      showView('builder');
    }
  }

  bootstrap();
})();
