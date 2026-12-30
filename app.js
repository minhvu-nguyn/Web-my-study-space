// =====================================================
// CHẶNG 1 HOÀN CHỈNH: DOM + LOCALSTORAGE + TÙY CHỈNH
// =====================================================

// --- 0. HÀM DÙNG CHUNG ĐỂ ĐỌC / LƯU LOCALSTORAGE ---
function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

// --- 1. LẤY CÁC PHẦN TỬ HTML (DOM) ---
const themeBtn = document.getElementById("theme-toggle");
const goalInput = document.getElementById("goal-input");

const modeTabs = document.querySelectorAll(".tab");
const timerDisplay = document.getElementById("timer-display");
const timerHint = document.getElementById("timer-hint");
const startBtn = document.getElementById("start-btn");
const pauseBtn = document.getElementById("pause-btn");
const resetBtn = document.getElementById("reset-btn");
const focusMinutesInput = document.getElementById("focus-minutes-input");
const breakMinutesInput = document.getElementById("break-minutes-input");
const soundToggleBtn = document.getElementById("sound-toggle");

const soundPresetSelect = document.getElementById("sound-preset-select");
const chooseSoundBtn = document.getElementById("choose-sound-btn");
const customSoundInput = document.getElementById("custom-sound-input");
const testSoundBtn = document.getElementById("test-sound-btn");
const stopSoundBtn = document.getElementById("stop-sound-btn");

const moodChips = document.querySelectorAll(".mood-chip");

const todoForm = document.getElementById("todo-form");
const todoInput = document.getElementById("todo-input");
const todoList = document.getElementById("todo-list");
const todoCounter = document.getElementById("todo-counter");
const filterBtns = document.querySelectorAll(".filter-btn");
const clearDoneBtn = document.getElementById("clear-done-btn");

// --- 2. LIGHT / DARK MODE ---
function applyTheme(isDark) {
  document.body.classList.toggle("dark", isDark);
  themeBtn.textContent = isDark ? "☀️ Chế độ sáng" : "🌙 Chế độ tối";
}

applyTheme(localStorage.getItem("study-theme") === "dark");

themeBtn.addEventListener("click", () => {
  const isDark = !document.body.classList.contains("dark");
  applyTheme(isDark);
  localStorage.setItem("study-theme", isDark ? "dark" : "light");
});

// --- 3. MỤC TIÊU HÔM NAY (TỰ GHI & LƯU TỰ ĐỘNG) ---
const savedGoal = localStorage.getItem("study-goal");
if (savedGoal !== null) {
  goalInput.value = savedGoal;
}

goalInput.addEventListener("input", () => {
  localStorage.setItem("study-goal", goalInput.value);
});

// --- 4. ÂM BÁO HẾT GIỜ (WEB AUDIO PRESETS + FILE TỰ CHỌN TẠM THỜI) ---
const MAX_CUSTOM_SECONDS = 30;
const MAX_ALARM_PLAYS = 2;

const SOUND_PRESETS = {
  "bell-soft": {
    notes: [880, 1174.66],
    step: 0.18,
    duration: 0.45,
    type: "sine",
  },
  "bell-bright": {
    notes: [659.25, 880, 1318.51],
    step: 0.15,
    duration: 0.4,
    type: "triangle",
  },
};

let audioCtx = null;
let activeAudioNodes = [];
let alarmTimeoutId = null;
let alarmSessionId = 0;
let currentPlayIndex = 0;

let customAudioUrl = null;
let useCustomAudio = false;
const alarmAudio = new Audio();

function ensureAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function setAlarmPlayingUI(isPlaying) {
  stopSoundBtn.hidden = !isPlaying;
}

function stopWebAudioNodes() {
  activeAudioNodes.forEach(({ osc, gain }) => {
    try {
      osc.stop();
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Bỏ qua nếu oscillator đã kết thúc trước đó
    }
  });
  activeAudioNodes = [];
}

function stopAlarm() {
  alarmSessionId += 1;
  currentPlayIndex = 0;

  clearTimeout(alarmTimeoutId);
  alarmTimeoutId = null;

  stopWebAudioNodes();

  alarmAudio.onended = null;
  alarmAudio.ontimeupdate = null;
  alarmAudio.onerror = null;
  alarmAudio.pause();
  alarmAudio.currentTime = 0;

  setAlarmPlayingUI(false);
}

function playPresetOnce(presetKey) {
  const ctx = ensureAudioContext();
  if (!ctx) return 0;

  const preset = SOUND_PRESETS[presetKey] || SOUND_PRESETS["bell-soft"];
  stopWebAudioNodes();

  preset.notes.forEach((freq, index) => {
    const startAt = ctx.currentTime + index * preset.step;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = preset.type;
    osc.frequency.setValueAtTime(freq, startAt);

    gain.gain.setValueAtTime(0.001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.18, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + preset.duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    const nodePair = { osc, gain };
    activeAudioNodes.push(nodePair);
    osc.onended = () => {
      activeAudioNodes = activeAudioNodes.filter((item) => item !== nodePair);
    };

    osc.start(startAt);
    osc.stop(startAt + preset.duration + 0.01);
  });

  const totalSec = (preset.notes.length - 1) * preset.step + preset.duration;
  return Math.ceil(totalSec * 1000) + 350;
}

function startPresetLoop(sessionId, playIndex, presetKey) {
  if (sessionId !== alarmSessionId) return;
  currentPlayIndex = playIndex;

  const waitMs = playPresetOnce(presetKey);
  if (waitMs <= 0) {
    stopAlarm();
    return;
  }

  alarmTimeoutId = setTimeout(() => {
    if (sessionId !== alarmSessionId) return;
    if (playIndex < MAX_ALARM_PLAYS) {
      startPresetLoop(sessionId, playIndex + 1, presetKey);
    } else {
      stopAlarm();
    }
  }, waitMs);
}

function handleCustomPlayFinished(sessionId, expectedPlayIndex) {
  if (sessionId !== alarmSessionId || currentPlayIndex !== expectedPlayIndex) return;

  clearTimeout(alarmTimeoutId);
  alarmTimeoutId = null;
  alarmAudio.pause();
  alarmAudio.currentTime = 0;

  if (expectedPlayIndex < MAX_ALARM_PLAYS) {
    startCustomLoop(sessionId, expectedPlayIndex + 1);
  } else {
    stopAlarm();
  }
}

function startCustomLoop(sessionId, playIndex) {
  if (sessionId !== alarmSessionId || !customAudioUrl) return;
  currentPlayIndex = playIndex;

  alarmAudio.src = customAudioUrl;
  alarmAudio.currentTime = 0;

  alarmAudio.ontimeupdate = () => {
    if (alarmAudio.currentTime >= MAX_CUSTOM_SECONDS) {
      handleCustomPlayFinished(sessionId, playIndex);
    }
  };
  alarmAudio.onended = () => {
    handleCustomPlayFinished(sessionId, playIndex);
  };
  alarmAudio.onerror = () => {
    if (sessionId === alarmSessionId) stopAlarm();
  };

  alarmAudio
    .play()
    .then(() => {
      if (sessionId !== alarmSessionId) return;
      alarmTimeoutId = setTimeout(() => {
        handleCustomPlayFinished(sessionId, playIndex);
      }, MAX_CUSTOM_SECONDS * 1000);
    })
    .catch(() => {
      if (sessionId === alarmSessionId) stopAlarm();
    });
}

function startAlarm() {
  stopAlarm();
  const sessionId = alarmSessionId;
  setAlarmPlayingUI(true);

  if (useCustomAudio && customAudioUrl) {
    startCustomLoop(sessionId, 1);
  } else {
    startPresetLoop(sessionId, 1, timerSettings.soundPreset);
  }
}

// --- 5. ĐỒNG HỒ TẬP TRUNG (TÙY CHỈNH PHÚT + LƯU CÀI ĐẶT) ---
const timerSettings = loadJson("study-timer-settings", {
  focusMinutes: 25,
  breakMinutes: 5,
  soundEnabled: true,
  soundPreset: "bell-soft",
});
if (!SOUND_PRESETS[timerSettings.soundPreset]) {
  timerSettings.soundPreset = "bell-soft";
}

let currentMode = "focus"; // "focus" hoặc "break"
let remainingSeconds = timerSettings.focusMinutes * 60;
let timerInterval = null;

function clampMinutes(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function getModeMinutes(mode = currentMode) {
  return mode === "focus" ? timerSettings.focusMinutes : timerSettings.breakMinutes;
}

function syncTimerSettingsUI() {
  focusMinutesInput.value = timerSettings.focusMinutes;
  breakMinutesInput.value = timerSettings.breakMinutes;

  modeTabs.forEach((tab) => {
    if (tab.dataset.mode === "focus") {
      tab.textContent = `Tập trung ${timerSettings.focusMinutes}p`;
    } else {
      tab.textContent = `Nghỉ ngắn ${timerSettings.breakMinutes}p`;
    }
  });

  soundToggleBtn.textContent = timerSettings.soundEnabled ? "🔔 Chuông: Bật" : "🔕 Chuông: Tắt";
  soundToggleBtn.classList.toggle("muted", !timerSettings.soundEnabled);
  soundPresetSelect.value =
    useCustomAudio && customAudioUrl ? "custom" : timerSettings.soundPreset;
}

function formatTime(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function renderTimer() {
  const formatted = formatTime(remainingSeconds);
  timerDisplay.textContent = formatted;
  document.title = timerInterval
    ? `${formatted} — My Study Space`
    : "My Study Space — Bảng Tập Trung & Việc Cần Làm";
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

function startTimer() {
  if (timerInterval !== null) return;
  ensureAudioContext();

  if (remainingSeconds <= 0) {
    remainingSeconds = getModeMinutes() * 60;
  }

  timerHint.textContent =
    currentMode === "focus"
      ? "Đang trong phiên tập trung sâu..."
      : "Đang nghỉ ngơi thư giãn...";

  timerInterval = setInterval(() => {
    remainingSeconds -= 1;
    renderTimer();

    if (remainingSeconds <= 0) {
      stopTimer();
      renderTimer();
      if (timerSettings.soundEnabled) {
        startAlarm();
      }
      timerHint.textContent =
        currentMode === "focus"
          ? `🎉 Hết ${timerSettings.focusMinutes} phút tập trung! Hãy nghỉ ngắn nhé.`
          : "⏰ Hết giờ nghỉ! Sẵn sàng quay lại tập trung.";
    }
  }, 1000);

  renderTimer();
}

function pauseTimer() {
  if (timerInterval === null) return;
  stopTimer();
  renderTimer();
  timerHint.textContent = "Đã tạm dừng — bấm Bắt đầu để chạy tiếp";
}

function resetTimer() {
  stopTimer();
  remainingSeconds = getModeMinutes() * 60;
  renderTimer();
  timerHint.textContent =
    currentMode === "focus"
      ? "Sẵn sàng cho phiên làm việc sâu đầu tiên"
      : `Nghỉ ngắn ${timerSettings.breakMinutes} phút để nạp lại năng lượng`;
}

function handleDurationChange(mode, inputEl, min, max) {
  const nextMinutes = clampMinutes(inputEl.value, min, max, getModeMinutes(mode));
  if (mode === "focus") {
    timerSettings.focusMinutes = nextMinutes;
  } else {
    timerSettings.breakMinutes = nextMinutes;
  }

  saveJson("study-timer-settings", timerSettings);
  syncTimerSettingsUI();
  // Nếu đồng hồ đang đứng yên ở đúng chế độ vừa sửa thì cập nhật ngay số phút mới
  if (timerInterval === null && currentMode === mode) {
    remainingSeconds = nextMinutes * 60;
    renderTimer();
  }
}

startBtn.addEventListener("click", startTimer);
pauseBtn.addEventListener("click", pauseTimer);
resetBtn.addEventListener("click", resetTimer);

focusMinutesInput.addEventListener("change", () =>
  handleDurationChange("focus", focusMinutesInput, 1, 120)
);
breakMinutesInput.addEventListener("change", () =>
  handleDurationChange("break", breakMinutesInput, 1, 60)
);

soundToggleBtn.addEventListener("click", () => {
  timerSettings.soundEnabled = !timerSettings.soundEnabled;
  saveJson("study-timer-settings", timerSettings);
  syncTimerSettingsUI();
  if (!timerSettings.soundEnabled) {
    stopAlarm();
  }
});

soundPresetSelect.addEventListener("change", () => {
  const selected = soundPresetSelect.value;
  stopAlarm();

  if (selected === "custom" && customAudioUrl) {
    useCustomAudio = true;
  } else {
    useCustomAudio = false;
    timerSettings.soundPreset = SOUND_PRESETS[selected] ? selected : "bell-soft";
    saveJson("study-timer-settings", timerSettings);
  }
  syncTimerSettingsUI();
});

chooseSoundBtn.addEventListener("click", () => {
  customSoundInput.click();
});

customSoundInput.addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  stopAlarm();
  if (customAudioUrl) {
    URL.revokeObjectURL(customAudioUrl);
  }

  customAudioUrl = URL.createObjectURL(file);
  useCustomAudio = true;

  const customOption = soundPresetSelect.querySelector('option[value="custom"]');
  if (customOption) {
    customOption.hidden = false;
    customOption.disabled = false;
    customOption.textContent = `🎵 ${file.name}`;
  }
  syncTimerSettingsUI();
});

testSoundBtn.addEventListener("click", () => {
  startAlarm();
});

stopSoundBtn.addEventListener("click", () => {
  stopAlarm();
});

modeTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    modeTabs.forEach((item) => item.classList.remove("active"));
    tab.classList.add("active");

    currentMode = tab.dataset.mode;
    resetTimer();
  });
});

syncTimerSettingsUI();
renderTimer();

// --- 6. NĂNG LƯỢNG HIỆN TẠI (LƯU TRẠNG THÁI ĐANG CHỌN) ---
const savedMood = localStorage.getItem("study-mood");
if (savedMood) {
  moodChips.forEach((chip) => {
    chip.classList.toggle("active", chip.textContent.trim() === savedMood);
  });
}

moodChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    moodChips.forEach((item) => item.classList.remove("active"));
    chip.classList.add("active");
    localStorage.setItem("study-mood", chip.textContent.trim());
  });
});

// --- 7. QUẢN LÝ TODO LIST + LƯU LOCALSTORAGE + BỘ LỌC ---
function readInitialTodosFromHtml() {
  return Array.from(todoList.querySelectorAll(".todo-item")).map((item, idx) => ({
    id: Date.now() + idx,
    text: item.querySelector(".todo-text")?.textContent.trim() || "",
    tag: item.querySelector(".tag")?.textContent.trim() || "Mới thêm",
    done: item.classList.contains("done"),
  }));
}

let todos = loadJson("study-todos", null);
if (!Array.isArray(todos)) {
  todos = readInitialTodosFromHtml();
  saveJson("study-todos", todos);
}

let currentFilter = "all"; // "all" | "pending" | "done"

function updateCounter() {
  const doneCount = todos.filter((todo) => todo.done).length;
  todoCounter.textContent = `${doneCount} / ${todos.length} hoàn thành`;
}

function getFilteredTodos() {
  if (currentFilter === "pending") return todos.filter((todo) => !todo.done);
  if (currentFilter === "done") return todos.filter((todo) => todo.done);
  return todos;
}

function renderTodos() {
  todoList.innerHTML = "";
  const visibleTodos = getFilteredTodos();

  if (visibleTodos.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent =
      todos.length === 0
        ? "Chưa có việc nào. Hãy thêm việc đầu tiên ở trên nhé!"
        : "Không có việc nào trong mục đang lọc.";
    todoList.appendChild(empty);
    updateCounter();
    return;
  }

  visibleTodos.forEach((todo) => {
    const item = document.createElement("li");
    item.className = todo.done ? "todo-item done" : "todo-item";

    const dot = document.createElement("span");
    dot.className = "status-dot";
    dot.textContent = todo.done ? "✓" : "";

    const textSpan = document.createElement("span");
    textSpan.className = "todo-text";
    textSpan.textContent = todo.text;

    const tagSpan = document.createElement("span");
    tagSpan.className = todo.done ? "tag tag-done" : "tag";
    tagSpan.textContent = todo.done ? "Xong" : todo.tag;

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-btn";
    deleteBtn.setAttribute("aria-label", "Xóa công việc");
    deleteBtn.textContent = "×";

    item.addEventListener("click", async () => {
      const nextDone = !todo.done;
      todo.done = nextDone;
      saveJson("study-todos", todos);
      renderTodos();

      try {
        const response = await fetch(`${API_BASE}/api/todos/${todo.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ done: nextDone }),
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        setTodoApiStatus("🟢 Đã cập nhật trạng thái lên FastAPI server.");
      } catch {
        setTodoApiStatus("⚠️ Server chưa bật — đã cập nhật tạm trong localStorage (fallback).", true);
      }
    });

    deleteBtn.addEventListener("click", async (event) => {
      event.stopPropagation();
      todos = todos.filter((t) => t.id !== todo.id);
      saveJson("study-todos", todos);
      renderTodos();

      try {
        await deleteTodoOnServer(todo.id);
        setTodoApiStatus("🟢 Đã xóa công việc trên FastAPI server.");
      } catch {
        setTodoApiStatus("⚠️ Server chưa bật — đã xóa tạm trong localStorage (fallback).", true);
      }
    });

    item.append(dot, textSpan, tagSpan, deleteBtn);
    todoList.appendChild(item);
  });

  updateCounter();
}

filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderTodos();
  });
});

clearDoneBtn.addEventListener("click", async () => {
  const doneTodos = todos.filter((todo) => todo.done);
  if (doneTodos.length === 0) return;

  todos = todos.filter((todo) => !todo.done);
  saveJson("study-todos", todos);
  renderTodos();

  try {
    await Promise.all(doneTodos.map((todo) => deleteTodoOnServer(todo.id)));
    setTodoApiStatus(`🟢 Đã xóa ${doneTodos.length} việc đã xong trên FastAPI server.`);
  } catch {
    setTodoApiStatus("⚠️ Server chưa bật — đã xóa tạm các việc xong trong localStorage (fallback).", true);
  }
});

// Ưu tiên <meta name="api-base"> trong index.html, nếu không có thì dùng server Render.
const API_BASE = (
  document.querySelector('meta[name="api-base"]')?.content.trim() ||
  "https://web-my-study-space.onrender.com"
).replace(/\/+$/, "");
const todoApiStatus = document.getElementById("todo-api-status");

async function deleteTodoOnServer(todoId) {
  const response = await fetch(`${API_BASE}/api/todos/${todoId}`, {
    method: "DELETE",
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`HTTP ${response.status}`);
  }
}

function setTodoApiStatus(message, isFallback = false) {
  if (!todoApiStatus) return;
  todoApiStatus.hidden = false;
  todoApiStatus.textContent = message;
  todoApiStatus.classList.toggle("error", isFallback);
}

async function loadTodosFromServer() {
  try {
    const response = await fetch(`${API_BASE}/api/todos`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const serverTodos = await response.json();
    if (!Array.isArray(serverTodos)) {
      throw new Error("Dữ liệu todos từ server không hợp lệ");
    }

    todos = serverTodos;
    saveJson("study-todos", todos);
    renderTodos();
    setTodoApiStatus("🟢 Đã đồng bộ TODO từ FastAPI server.");
  } catch {
    setTodoApiStatus("⚠️ Chưa kết nối được Backend FastAPI — đang dùng dữ liệu local (localStorage).", true);
  }
}

todoForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = todoInput.value.trim();
  if (!text) return;

  const newTodoPayload = {
    text,
    tag: "Mới thêm",
    done: false,
  };

  try {
    const response = await fetch(`${API_BASE}/api/todos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newTodoPayload),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const createdTodo = await response.json();
    todos.push(createdTodo);
    setTodoApiStatus("🟢 Đã lưu công việc mới lên FastAPI server.");
  } catch {
    todos.push({
      id: Date.now(),
      ...newTodoPayload,
    });
    setTodoApiStatus("⚠️ Server chưa bật — đã lưu tạm vào localStorage (fallback).", true);
  }

  saveJson("study-todos", todos);
  renderTodos();

  todoInput.value = "";
  todoInput.focus();
});

renderTodos();
loadTodosFromServer();

// --- 8. CHẶNG 2: ĐỌC DỮ LIỆU JSON BẰNG FETCH() & ASYNC/AWAIT ---
const quoteTextEl = document.getElementById("quote-text");
const quoteAuthorEl = document.getElementById("quote-author");
const newQuoteBtn = document.getElementById("new-quote-btn");

let quotesCache = [];
let currentQuoteIndex = -1;

function showRandomQuote() {
  if (quotesCache.length === 0) return;

  let nextIndex = Math.floor(Math.random() * quotesCache.length);
  if (quotesCache.length > 1 && nextIndex === currentQuoteIndex) {
    nextIndex = (nextIndex + 1) % quotesCache.length;
  }

  currentQuoteIndex = nextIndex;
  const quote = quotesCache[nextIndex];
  quoteTextEl.classList.remove("error");
  quoteTextEl.textContent = `“${quote.text}”`;
  quoteAuthorEl.textContent = `— ${quote.author}`;
}

async function loadQuotes() {
  newQuoteBtn.disabled = true;
  quoteTextEl.classList.remove("error");
  quoteTextEl.textContent = "Đang tải câu truyền cảm hứng...";
  quoteAuthorEl.textContent = "";

  try {
    // Gọi HTTP GET để lấy file quotes.json từ server
    const response = await fetch("./quotes.json");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    // Chuyển phần body dạng chuỗi JSON thành mảng object JavaScript
    const data = await response.json();
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("Dữ liệu JSON rỗng hoặc không hợp lệ");
    }

    quotesCache = data;
    showRandomQuote();
  } catch (error) {
    quoteTextEl.classList.add("error");
    quoteTextEl.textContent =
      "Không tải được quotes.json. Hãy mở trang qua http://localhost:5500 thay vì mở trực tiếp file HTML nhé!";
    quoteAuthorEl.textContent = `Lỗi: ${error.message}`;
  } finally {
    newQuoteBtn.disabled = false;
  }
}

newQuoteBtn.addEventListener("click", () => {
  if (quotesCache.length > 0) {
    showRandomQuote();
  } else {
    loadQuotes();
  }
});

loadQuotes();

// --- 9. CHẶNG 2: XUẤT / NHẬP FILE .JSON (SERIALIZE & DESERIALIZE) ---
const exportJsonBtn = document.getElementById("export-json-btn");
const importJsonBtn = document.getElementById("import-json-btn");
const importJsonInput = document.getElementById("import-json-input");
const todoIoStatus = document.getElementById("todo-io-status");

let ioStatusTimer = null;

function showIoStatus(message, isError = false) {
  clearTimeout(ioStatusTimer);
  todoIoStatus.hidden = false;
  todoIoStatus.textContent = message;
  todoIoStatus.classList.toggle("error", isError);

  ioStatusTimer = setTimeout(() => {
    todoIoStatus.hidden = true;
  }, 5000);
}

function normalizeImportedTodos(rawList) {
  if (!Array.isArray(rawList)) return null;

  const baseId = Date.now();
  const usedIds = new Set();

  return rawList
    .filter((item) => item && typeof item === "object" && typeof item.text === "string" && item.text.trim())
    .map((item, idx) => {
      let id = typeof item.id === "number" && Number.isFinite(item.id) ? item.id : baseId + idx;
      while (usedIds.has(id)) {
        id += 1;
      }
      usedIds.add(id);

      return {
        id,
        text: item.text.trim(),
        tag: typeof item.tag === "string" && item.tag.trim() ? item.tag.trim() : "Đã nhập",
        done: Boolean(item.done),
      };
    });
}

exportJsonBtn.addEventListener("click", () => {
  const payload = {
    app: "My Study Space",
    version: 1,
    exportedAt: new Date().toISOString(),
    goal: goalInput.value,
    todos,
  };

  // Serialize: chuyển Object JS -> chuỗi JSON (giống saveJson nhưng thụt lề 2 dấu cách cho dễ đọc)
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(blob);

  const today = new Date().toISOString().slice(0, 10);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `my-study-space-${today}.json`;
  link.click();

  setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  showIoStatus(`✅ Đã xuất ${todos.length} công việc ra file .json.`);
});

importJsonBtn.addEventListener("click", () => {
  importJsonInput.click();
});

importJsonInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const rawText = await file.text();

    // Deserialize: chuyển chuỗi JSON từ file -> dữ liệu JS (giống loadJson)
    const parsed = JSON.parse(rawText);
    const rawTodos = Array.isArray(parsed) ? parsed : parsed?.todos;
    const importedTodos = normalizeImportedTodos(rawTodos);

    if (!importedTodos) {
      throw new Error("File không chứa danh sách todos hợp lệ.");
    }
    if (importedTodos.length === 0) {
      throw new Error("Không có công việc hợp lệ nào trong file.");
    }

    todos = importedTodos;
    saveJson("study-todos", todos);
    renderTodos();

    if (!Array.isArray(parsed) && typeof parsed?.goal === "string") {
      goalInput.value = parsed.goal;
      localStorage.setItem("study-goal", parsed.goal);
    }

    showIoStatus(`✅ Đã nhập ${todos.length} công việc từ "${file.name}".`);
  } catch (error) {
    showIoStatus(`❌ Lỗi đọc file JSON: ${error.message}`, true);
  } finally {
    importJsonInput.value = "";
  }
});

// --- 10. CHẶNG 3: THỜI TIẾT HÀ NỘI QUA BACKEND FASTAPI (/api/weather) ---
const weatherLineEl = document.getElementById("weather-line");

const WEATHER_LABELS = {
  0: "Trời quang", 1: "Ít mây", 2: "Có mây rải rác", 3: "Nhiều mây",
  45: "Có sương mù", 48: "Sương mù dày",
  51: "Mưa phùn nhẹ", 53: "Mưa phùn vừa", 55: "Mưa phùn dày",
  61: "Mưa nhẹ", 63: "Mưa vừa", 65: "Mưa to",
  80: "Mưa rào nhẹ", 81: "Mưa rào vừa", 82: "Mưa rào to", 95: "Có dông",
};

// Ưu tiên backend (có cache). Nếu lỗi (vd. Render bị Open-Meteo giới hạn 429) thì gọi thẳng Open-Meteo từ trình duyệt.
async function fetchWeatherFromBackend(lat, lon) {
  const url = new URL(`${API_BASE}/api/weather`);
  url.search = new URLSearchParams({ lat: String(lat), lon: String(lon) }).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Backend HTTP ${response.status}`);
  return response.json();
}

async function fetchWeatherDirect(lat, lon) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: "temperature_2m,weather_code,wind_speed_10m",
    timezone: "auto",
  }).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
  const data = await response.json();
  const current = data.current || {};
  const units = data.current_units || {};
  return {
    temperature: current.temperature_2m,
    unit: units.temperature_2m || "°C",
    wind_speed: current.wind_speed_10m,
    description: WEATHER_LABELS[current.weather_code] || "Thời tiết ổn định",
  };
}

async function loadWeather(lat = 21.0285, lon = 105.8542) {
  if (!weatherLineEl) return;
  weatherLineEl.textContent = "🌤️ Thời tiết Hà Nội: Đang tải...";

  let data;
  try {
    data = await fetchWeatherFromBackend(lat, lon);
  } catch (backendError) {
    console.warn("Thời tiết qua backend lỗi, thử gọi trực tiếp:", backendError);
    try {
      data = await fetchWeatherDirect(lat, lon);
    } catch (directError) {
      console.error("Không tải được thời tiết:", directError);
      weatherLineEl.textContent = "⚠️ Thời tiết Hà Nội: Chưa tải được, thử tải lại trang sau ít phút.";
      return;
    }
  }

  weatherLineEl.textContent = `🌤️ Hà Nội: ${data.temperature}${data.unit} · ${data.description} (Gió ${data.wind_speed} km/h)`;
}

loadWeather();
