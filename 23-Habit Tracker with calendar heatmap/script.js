class StorageManager {
  static get(key, fallback) {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  static set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
}

class ToastManager {
  constructor() {
    this.container = document.getElementById('toastContainer');
  }

  show(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    this.container.appendChild(toast);
    setTimeout(() => {
      toast.style.animation = 'toastIn 0.3s ease reverse';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }
}

const DateUtils = {
  toKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },
  toDisplay(date) {
    return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  },
  addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  },
  startOfDay(date) {
    const next = new Date(date);
    next.setHours(0, 0, 0, 0);
    return next;
  },
  weekdayIndex(date) {
    return (date.getDay() + 6) % 7;
  }
};

class HabitManager {
  constructor() {
    this.habits = StorageManager.get('habitTracker.habits', []);
    this.activeHabitId = StorageManager.get('habitTracker.activeHabit', '');
  }

  save() {
    StorageManager.set('habitTracker.habits', this.habits);
    StorageManager.set('habitTracker.activeHabit', this.activeHabitId);
  }

  addHabit({ name, description, startDate, frequency }) {
    const habit = {
      id: crypto.randomUUID(),
      name,
      description,
      startDate,
      frequency,
      completions: {}
    };
    this.habits.unshift(habit);
    if (!this.activeHabitId) this.activeHabitId = habit.id;
    this.save();
  }

  deleteHabit(id) {
    this.habits = this.habits.filter(h => h.id !== id);
    if (this.activeHabitId === id) this.activeHabitId = this.habits[0]?.id || '';
    this.save();
  }

  setActiveHabit(id) {
    this.activeHabitId = id;
    this.save();
  }

  getActiveHabit() {
    return this.habits.find(h => h.id === this.activeHabitId) || null;
  }

  isDueOnDate(habit, dateKey) {
    const date = new Date(dateKey);
    const start = habit.startDate ? new Date(habit.startDate) : null;
    if (start && DateUtils.startOfDay(date) < DateUtils.startOfDay(start)) return false;
    if (habit.frequency === 'weekdays') {
      const day = date.getDay();
      return day !== 0 && day !== 6;
    }
    return true;
  }

  toggleCompletion(id, dateKey) {
    this.habits = this.habits.map(habit => {
      if (habit.id !== id) return habit;
      const completions = { ...habit.completions };
      if (completions[dateKey]) {
        delete completions[dateKey];
      } else {
        completions[dateKey] = true;
      }
      return { ...habit, completions };
    });
    this.save();
  }

  isCompleted(id, dateKey) {
    const habit = this.habits.find(h => h.id === id);
    return Boolean(habit?.completions?.[dateKey]);
  }

  getCompletionCountForDate(dateKey) {
    return this.habits.reduce((count, habit) => {
      return habit.completions?.[dateKey] ? count + 1 : count;
    }, 0);
  }
}

class HeatmapRenderer {
  constructor(grid, emptyState) {
    this.grid = grid;
    this.emptyState = emptyState;
  }

  render(range, habitManager) {
    const today = DateUtils.startOfDay(new Date());
    const { start, end } = this.getRange(range, today);
    const dates = this.buildDateRange(start, end);

    this.grid.innerHTML = '';

    let week = this.createWeek();
    this.grid.appendChild(week);

    const leading = DateUtils.weekdayIndex(dates[0]);
    for (let i = 0; i < leading; i++) {
      week.appendChild(this.createEmptyDay());
    }

    dates.forEach(date => {
      if (week.children.length >= 7) {
        week = this.createWeek();
        this.grid.appendChild(week);
      }
      const key = DateUtils.toKey(date);
      const count = habitManager.getCompletionCountForDate(key);
      const level = Math.min(count, 3);
      const dayButton = this.createDay(key, level, count > 0);
      if (key === DateUtils.toKey(today)) {
        dayButton.classList.add('is-today');
      }
      week.appendChild(dayButton);
    });

    const remainder = 7 - week.children.length;
    if (remainder < 7) {
      for (let i = 0; i < remainder; i++) {
        week.appendChild(this.createEmptyDay());
      }
    }

    const hasAnyCompletions = habitManager.habits.some(h => Object.keys(h.completions || {}).length > 0);
    this.emptyState.style.display = hasAnyCompletions ? 'none' : 'block';
  }

  getRange(range, today) {
    if (range === 'month') {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { start, end };
    }
    return { start: DateUtils.addDays(today, -364), end: today };
  }

  buildDateRange(start, end) {
    const dates = [];
    let cursor = DateUtils.startOfDay(start);
    const last = DateUtils.startOfDay(end);
    while (cursor <= last) {
      dates.push(new Date(cursor));
      cursor = DateUtils.addDays(cursor, 1);
    }
    return dates;
  }

  createWeek() {
    const week = document.createElement('div');
    week.className = 'heatmap-week';
    return week;
  }

  createEmptyDay() {
    const day = document.createElement('button');
    day.type = 'button';
    day.className = 'heatmap-day empty';
    return day;
  }

  createDay(dateKey, level, hasCompletion) {
    const day = document.createElement('button');
    day.type = 'button';
    day.className = `heatmap-day level-${level}`;
    day.dataset.date = dateKey;
    if (hasCompletion) day.classList.add('has-completion');
    return day;
  }
}

class StatsCalculator {
  constructor(habitManager) {
    this.habitManager = habitManager;
  }

  getCompletionDates() {
    const dates = new Set();
    this.habitManager.habits.forEach(habit => {
      Object.keys(habit.completions || {}).forEach(key => dates.add(key));
    });
    return Array.from(dates).sort();
  }

  getStreaks() {
    const dates = this.getCompletionDates();
    if (!dates.length) return { current: 0, longest: 0 };

    const todayKey = DateUtils.toKey(new Date());
    const dateSet = new Set(dates);

    let current = 0;
    let cursor = new Date(todayKey);
    while (dateSet.has(DateUtils.toKey(cursor))) {
      current++;
      cursor = DateUtils.addDays(cursor, -1);
    }

    let longest = 0, streak = 0;
    for (let i = 0; i < dates.length; i++) {
      if (i === 0) {
        streak = 1;
      } else {
        const prev = new Date(dates[i - 1]);
        const curr = new Date(dates[i]);
        const diff = (curr - prev) / (1000 * 60 * 60 * 24);
        streak = diff === 1 ? streak + 1 : 1;
      }
      longest = Math.max(longest, streak);
    }

    return { current, longest };
  }

  getWeeklySummary() {
    const end = DateUtils.startOfDay(new Date());
    const start = DateUtils.addDays(end, -6);
    let count = 0, cursor = start;
    while (cursor <= end) {
      count += this.habitManager.getCompletionCountForDate(DateUtils.toKey(cursor));
      cursor = DateUtils.addDays(cursor, 1);
    }
    return count;
  }

  getTotalCompletedDays() {
    return this.getCompletionDates().length;
  }

  getCompletionRate() {
    const end = DateUtils.startOfDay(new Date());
    const start = DateUtils.addDays(end, -364);
    const dates = [];
    let cursor = start;
    while (cursor <= end) {
      dates.push(DateUtils.toKey(cursor));
      cursor = DateUtils.addDays(cursor, 1);
    }

    let possible = 0, completed = 0;
    dates.forEach(key => {
      this.habitManager.habits.forEach(habit => {
        if (this.habitManager.isDueOnDate(habit, key)) {
          possible++;
          if (habit.completions?.[key]) completed++;
        }
      });
    });

    return possible === 0 ? 0 : Math.round((completed / possible) * 100);
  }
}

class UIController {
  constructor() {
    this.habitManager = new HabitManager();
    this.stats = new StatsCalculator(this.habitManager);
    this.toastManager = new ToastManager();
    this.heatmap = new HeatmapRenderer(
      document.getElementById('heatmapGrid'),
      document.getElementById('heatmapEmpty')
    );

    this.initElements();
    this.initTheme();
    this.bindEvents();
    this.initDateHeader();
    this.render();

    setTimeout(() => this.toastManager.show('Welcome to HabitFlow! 🌱'), 500);
  }

  initElements() {
    this.addHabitForm = document.getElementById('addHabitForm');
    this.habitNameInput = document.getElementById('habitNameInput');
    this.habitDescriptionInput = document.getElementById('habitDescriptionInput');
    this.habitStartDateInput = document.getElementById('habitStartDateInput');
    this.habitFrequencyInput = document.getElementById('habitFrequencyInput');
    this.todayHabitList = document.getElementById('todayHabitList');
    this.todayHabitsEmpty = document.getElementById('todayHabitsEmpty');
    this.todaySummary = document.getElementById('todaySummary');
    this.currentDate = document.getElementById('currentDate');
    this.rangeYearBtn = document.getElementById('rangeYearBtn');
    this.rangeMonthBtn = document.getElementById('rangeMonthBtn');
    this.currentStreakValue = document.getElementById('currentStreakValue');
    this.longestStreakValue = document.getElementById('longestStreakValue');
    this.completedTodayValue = document.getElementById('completedTodayValue');
    this.completionRateValue = document.getElementById('completionRateValue');
    this.totalCompletedValue = document.getElementById('totalCompletedValue');
    this.weeklySummaryValue = document.getElementById('weeklySummaryValue');
    this.tooltip = document.getElementById('tooltip');
    this.themeToggle = document.getElementById('themeToggle');
    this.navButtons = document.querySelectorAll('.nav-btn');
    this.views = document.querySelectorAll('.view');
    this.activeRange = 'year';
  }

  initTheme() {
    const saved = StorageManager.get('habitTracker.theme', 'light');
    this.applyTheme(saved);
  }

  applyTheme(theme) {
    document.body.setAttribute('data-theme', theme);
    const icon = this.themeToggle.querySelector('.theme-icon');
    const label = this.themeToggle.querySelector('.theme-label');
    if (theme === 'dark') {
      icon.textContent = '🌙';
      label.textContent = 'Dark Mode';
    } else {
      icon.textContent = '☀️';
      label.textContent = 'Light Mode';
    }
    StorageManager.set('habitTracker.theme', theme);
  }

  bindEvents() {
    this.addHabitForm.addEventListener('submit', e => this.handleAddHabit(e));
    this.todayHabitList.addEventListener('click', e => this.handleHabitAction(e));
    this.todayHabitList.addEventListener('change', e => this.handleHabitToggle(e));
    document.getElementById('heatmapGrid').addEventListener('click', e => this.handleHeatmapClick(e));
    document.getElementById('heatmapGrid').addEventListener('mousemove', e => this.handleHeatmapHover(e));
    document.getElementById('heatmapGrid').addEventListener('mouseleave', () => this.hideTooltip());
    this.rangeYearBtn.addEventListener('click', () => this.setRange('year'));
    this.rangeMonthBtn.addEventListener('click', () => this.setRange('month'));
    this.themeToggle.addEventListener('click', () => this.toggleTheme());
    this.navButtons.forEach(btn => btn.addEventListener('click', () => this.switchView(btn.dataset.view)));
    document.addEventListener('keydown', e => this.handleShortcut(e));
  }

  switchView(viewName) {
    this.views.forEach(view => view.classList.toggle('active', view.dataset.view === viewName));
    this.navButtons.forEach(btn => {
      const isActive = btn.dataset.view === viewName;
      btn.classList.toggle('active', isActive);
    });
    if (viewName === 'stats') this.renderStats();
    if (viewName === 'calendar') this.heatmap.render(this.activeRange, this.habitManager);
  }

  toggleTheme() {
    const current = document.body.getAttribute('data-theme') || 'light';
    const next = current === 'light' ? 'dark' : 'light';
    this.applyTheme(next);
    this.toastManager.show(`Switched to ${next} mode`);
  }

  handleShortcut(e) {
    if (e.altKey && e.key === 't') {
      e.preventDefault();
      this.toggleTheme();
    }
    if (e.altKey && ['1', '2', '3'].includes(e.key)) {
      e.preventDefault();
      const views = ['today', 'calendar', 'stats'];
      this.switchView(views[parseInt(e.key) - 1]);
    }
  }

  initDateHeader() {
    const today = new Date();
    this.currentDate.textContent = today.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
  }

  render() {
    this.renderHabitList();
    this.heatmap.render(this.activeRange, this.habitManager);
    this.renderStats();
  }

  renderHabitList() {
    const todayKey = DateUtils.toKey(new Date());
    this.todayHabitList.innerHTML = '';

    if (this.habitManager.habits.length === 0) {
      this.todayHabitsEmpty.style.display = 'block';
      return;
    }

    const dueHabits = this.habitManager.habits.filter(h => this.habitManager.isDueOnDate(h, todayKey));
    this.todayHabitsEmpty.style.display = dueHabits.length ? 'none' : 'block';

    dueHabits.forEach(habit => {
      const completed = Boolean(habit.completions?.[todayKey]);
      const item = document.createElement('li');
      item.className = `habit-item${completed ? ' completed' : ''}`;
      item.dataset.id = habit.id;
      item.innerHTML = `
        <div class="habit-left">
          <input class="checkbox" type="checkbox" data-action="toggle" ${completed ? 'checked' : ''} />
          <div class="habit-main">
            <span class="habit-name">${habit.name}</span>
            <span class="habit-description">${habit.description || 'No description'}</span>
            <span class="habit-meta">${habit.frequency === 'weekdays' ? 'Weekdays' : 'Daily'}</span>
          </div>
        </div>
        <div class="habit-actions">
          <button class="btn-icon" data-action="active">Focus</button>
          <button class="btn-icon" data-action="delete">Delete</button>
        </div>
      `;
      this.todayHabitList.appendChild(item);
    });
  }

  renderStats() {
    const streaks = this.stats.getStreaks();
    this.currentStreakValue.textContent = streaks.current;
    this.longestStreakValue.textContent = streaks.longest;

    const todayKey = DateUtils.toKey(new Date());
    const completedToday = this.habitManager.getCompletionCountForDate(todayKey);
    this.completedTodayValue.textContent = completedToday;

    this.completionRateValue.textContent = `${this.stats.getCompletionRate()}%`;
    this.totalCompletedValue.textContent = this.stats.getTotalCompletedDays();
    this.weeklySummaryValue.textContent = this.stats.getWeeklySummary();
  }

  handleAddHabit(e) {
    e.preventDefault();
    const name = this.habitNameInput.value.trim();
    if (!name) return;

    if (name.length < 3) {
      this.toastManager.show('Habit name must be at least 3 characters');
      return;
    }

    const description = this.habitDescriptionInput.value.trim();
    const startDate = this.habitStartDateInput.value || DateUtils.toKey(new Date());
    const frequency = this.habitFrequencyInput.value;

    this.habitManager.addHabit({ name, description, startDate, frequency });
    this.addHabitForm.reset();
    this.render();
    this.toastManager.show('Habit added successfully! ✓');
  }

  handleHabitAction(e) {
    const button = e.target.closest('button');
    if (!button) return;
    const action = button.dataset.action;
    const habitItem = e.target.closest('.habit-item');
    if (!habitItem) return;
    const habitId = habitItem.dataset.id;

    if (action === 'delete') {
      if (!confirm('Delete this habit?')) return;
      this.habitManager.deleteHabit(habitId);
      this.toastManager.show('Habit deleted');
    }

    if (action === 'active') {
      this.habitManager.setActiveHabit(habitId);
      this.toastManager.show('Habit set as active');
    }

    this.render();
  }

  handleHabitToggle(e) {
    const checkbox = e.target.closest('input[data-action="toggle"]');
    if (!checkbox) return;
    const habitItem = e.target.closest('.habit-item');
    if (!habitItem) return;
    const habitId = habitItem.dataset.id;
    const todayKey = DateUtils.toKey(new Date());
    this.habitManager.toggleCompletion(habitId, todayKey);
    this.render();
    this.toastManager.show(checkbox.checked ? 'Habit completed! 🎉' : 'Habit unchecked');
  }

  handleHeatmapClick(e) {
    const target = e.target.closest('.heatmap-day');
    if (!target || target.classList.contains('empty')) return;
    const dateKey = target.dataset.date;
    if (!dateKey) return;

    const active = this.habitManager.getActiveHabit();
    if (!active) {
      this.toastManager.show('Select an active habit first');
      return;
    }
    this.habitManager.toggleCompletion(active.id, dateKey);
    this.render();
  }

  handleHeatmapHover(e) {
    const target = e.target.closest('.heatmap-day');
    if (!target || target.classList.contains('empty')) {
      this.hideTooltip();
      return;
    }
    const dateKey = target.dataset.date;
    if (!dateKey) return;
    this.showTooltip(target, dateKey, e);
  }

  showTooltip(target, dateKey, e) {
    const date = new Date(dateKey);
    const count = this.habitManager.getCompletionCountForDate(dateKey);
    this.tooltip.innerHTML = `${DateUtils.toDisplay(date)}<br>${count} habit${count !== 1 ? 's' : ''} completed`;
    this.tooltip.setAttribute('data-visible', 'true');
    this.tooltip.style.left = `${e.pageX + 14}px`;
    this.tooltip.style.top = `${e.pageY + 14}px`;
  }

  hideTooltip() {
    this.tooltip.setAttribute('data-visible', 'false');
  }

  setRange(range) {
    this.activeRange = range;
    this.rangeYearBtn.classList.toggle('active', range === 'year');
    this.rangeMonthBtn.classList.toggle('active', range === 'month');
    this.heatmap.render(this.activeRange, this.habitManager);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new UIController();
});
