import { useState, useEffect } from "react";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DEFAULT_TIMETABLE = {
  Monday:    [{ subject: "Math", start: "09:00", end: "10:00" }, { subject: "Physics", start: "10:15", end: "11:15" }, { subject: "Lab", start: "12:00", end: "14:00" }],
  Tuesday:   [{ subject: "ECE Core", start: "09:00", end: "10:00" }, { subject: "Signals", start: "10:15", end: "11:15" }],
  Wednesday: [{ subject: "Math", start: "09:00", end: "10:00" }, { subject: "VLSI", start: "11:00", end: "12:00" }, { subject: "Physics Lab", start: "13:00", end: "15:00" }],
  Thursday:  [{ subject: "Signals", start: "09:00", end: "10:00" }, { subject: "ECE Core", start: "10:15", end: "11:15" }],
  Friday:    [{ subject: "VLSI", start: "09:00", end: "10:00" }, { subject: "Math", start: "10:15", end: "11:15" }, { subject: "Seminar", start: "12:00", end: "13:00" }],
  Saturday:  [],
  Sunday:    [],
};

const DEFAULT_TASKS = [
  { id: 1, title: "Signals Assignment", category: "Assignment", priority: "High", duration: 90, deadline: "", done: false },
  { id: 2, title: "Complete NPTEL Week 3", category: "Extra Course", priority: "Medium", duration: 60, deadline: "", done: false },
  { id: 3, title: "Watch anime ep", category: "Entertainment", priority: "Low", duration: 45, deadline: "", done: false },
];

const TASK_CATEGORIES = ["Assignment", "Extra Course", "Project", "Study/Revision", "Entertainment", "Exercise", "Other"];
const PRIORITIES = ["High", "Medium", "Low"];

function timeToMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTime(m) {
  const h = Math.floor(m / 60).toString().padStart(2, "0");
  const min = (m % 60).toString().padStart(2, "0");
  return `${h}:${min}`;
}

function getFreeSlots(classes, dayStart = "16:00", dayEnd = "22:00") {
  const slots = [];
  const startMin = timeToMinutes(dayStart);
  const endMin = timeToMinutes(dayEnd);
  const eveningClasses = classes
    .filter(c => timeToMinutes(c.end) > startMin && timeToMinutes(c.start) < endMin)
    .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
  let cursor = startMin;
  for (const cls of eveningClasses) {
    const cs = timeToMinutes(cls.start);
    const ce = timeToMinutes(cls.end);
    if (cs > cursor) slots.push({ start: minutesToTime(cursor), end: minutesToTime(cs), duration: cs - cursor });
    cursor = Math.max(cursor, ce);
  }
  if (cursor < endMin) slots.push({ start: minutesToTime(cursor), end: minutesToTime(endMin), duration: endMin - cursor });
  return slots;
}

function getTotalFreeMinutes(slots) {
  return slots.reduce((sum, s) => sum + s.duration, 0);
}

function useLocalStorage(key, defaultValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : defaultValue;
    } catch { return defaultValue; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }, [key, value]);
  return [value, setValue];
}

export default function App() {
  const [tab, setTab] = useState("today");
  const [timetable, setTimetable] = useLocalStorage("smartsched_timetable", DEFAULT_TIMETABLE);
  const [tasks, setTasks] = useLocalStorage("smartsched_tasks", DEFAULT_TASKS);
  const [freeStart, setFreeStart] = useLocalStorage("smartsched_freeStart", "16:00");
  const [freeEnd, setFreeEnd] = useLocalStorage("smartsched_freeEnd", "22:00");
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(false);
  const [newTask, setNewTask] = useState({ title: "", category: "Study/Revision", priority: "Medium", duration: 60, deadline: "" });
  const [editingDay, setEditingDay] = useState(null);
  const [newClass, setNewClass] = useState({ subject: "", start: "09:00", end: "10:00" });
  const [selectedDay, setSelectedDay] = useLocalStorage("smartsched_selectedDay", DAYS[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1]);
  const [error, setError] = useState("");

  const todayClasses = timetable[selectedDay] || [];
  const freeSlots = getFreeSlots(todayClasses, freeStart, freeEnd);
  const totalFree = getTotalFreeMinutes(freeSlots);
  const pendingTasks = tasks.filter(t => !t.done);

  async function generateSchedule() {
    setLoading(true);
    setError("");
    setSchedule(null);
    const classesStr = todayClasses.length ? todayClasses.map(c => `${c.subject} (${c.start}–${c.end})`).join(", ") : "No classes";
    const slotsStr = freeSlots.length ? freeSlots.map(s => `${s.start}–${s.end} (${s.duration} min)`).join(", ") : "No free slots";
    const tasksStr = pendingTasks.length ? pendingTasks.map(t => `"${t.title}" [${t.category}, ${t.priority} priority, ~${t.duration} min${t.deadline ? ", due " + t.deadline : ""}]`).join("\n") : "No pending tasks";
    const prompt = `You are a smart personal scheduler for a college student.
Day: ${selectedDay}
College classes: ${classesStr}
Free time window: ${freeStart} to ${freeEnd}
Available free slots after college: ${slotsStr}
Total free time: ${totalFree} minutes
Pending tasks:
${tasksStr}
Create a realistic optimized schedule. Prioritize High priority tasks. Include 15-20 min breaks. Put entertainment after academics. If tasks exceed free time, defer less important ones.
Respond ONLY in this JSON format (no markdown):
{"scheduled":[{"time":"HH:MM–HH:MM","task":"Task name","category":"category","note":"optional tip"}],"deferred":["task name"],"summary":"one sentence summary","motivation":"short motivational message"}`;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIzaSyBZkpCEMz7bxH56F8nEA6WaUOlwxgHMo-k`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      const data = await res.json();
      const raw = data.candidates[0].content.parts[0].text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(raw);
      setSchedule(parsed);
    } catch (e) {
      setError("Failed to generate schedule. Please try again.");
    }
    setLoading(false);
  }

  function addTask() {
    if (!newTask.title.trim()) return;
    setTasks(prev => [...prev, { ...newTask, id: Date.now(), done: false }]);
    setNewTask({ title: "", category: "Study/Revision", priority: "Medium", duration: 60, deadline: "" });
  }

  function removeTask(id) { setTasks(prev => prev.filter(t => t.id !== id)); }
  function toggleDone(id) { setTasks(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t)); }

  function addClassToDay() {
    if (!newClass.subject.trim()) return;
    setTimetable(prev => ({
      ...prev,
      [editingDay]: [...(prev[editingDay] || []), { ...newClass }].sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
    }));
    setNewClass({ subject: "", start: "09:00", end: "10:00" });
  }

  function removeClassFromDay(day, idx) {
    setTimetable(prev => ({ ...prev, [day]: prev[day].filter((_, i) => i !== idx) }));
  }

  const categoryColors = {
    "Assignment": "#ef4444", "Extra Course": "#8b5cf6", "Project": "#f97316",
    "Study/Revision": "#3b82f6", "Entertainment": "#10b981", "Exercise": "#f59e0b", "Other": "#6b7280"
  };
  const priorityColors = { "High": "#ef4444", "Medium": "#f59e0b", "Low": "#10b981" };

  return (
    <div style={{ minHeight: "100vh", background: "#0f0f13", color: "#e8e6f0", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", padding: "0" }}>
      <div style={{ background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)", borderBottom: "1px solid #2a2a4a", padding: "20px 24px 0" }}>
        <div style={{ maxWidth: 860, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
            <span style={{ fontSize: 28 }}>⚡</span>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-0.5px", color: "#c8b8ff" }}>SmartSched</h1>
              <p style={{ margin: 0, fontSize: 12, color: "#7a7a9a" }}>Your intelligent daily planner</p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 0, marginTop: 16 }}>
            {[["today", "📅 Today"], ["tasks", "✅ Tasks"], ["timetable", "🏫 Timetable"]].map(([key, label]) => (
              <button key={key} onClick={() => setTab(key)} style={{
                background: tab === key ? "#c8b8ff" : "transparent",
                color: tab === key ? "#0f0f13" : "#9090b0",
                border: "none", padding: "8px 20px", cursor: "pointer",
                borderRadius: "8px 8px 0 0", fontWeight: tab === key ? 700 : 500,
                fontSize: 13, transition: "all 0.2s"
              }}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 860, margin: "0 auto", padding: "24px 16px" }}>

        {tab === "today" && (
          <div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20, alignItems: "flex-end" }}>
              <div>
                <label style={{ fontSize: 11, color: "#7a7a9a", display: "block", marginBottom: 4 }}>DAY</label>
                <select value={selectedDay} onChange={e => { setSelectedDay(e.target.value); setSchedule(null); }}
                  style={{ background: "#1e1e2e", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "8px 12px", borderRadius: 8, fontSize: 13 }}>
                  {DAYS.map(d => <option key={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11, color: "#7a7a9a", display: "block", marginBottom: 4 }}>FREE TIME FROM</label>
                <input type="time" value={freeStart} onChange={e => { setFreeStart(e.target.value); setSchedule(null); }}
                  style={{ background: "#1e1e2e", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "8px 10px", borderRadius: 8, fontSize: 13 }} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: "#7a7a9a", display: "block", marginBottom: 4 }}>TO</label>
                <input type="time" value={freeEnd} onChange={e => { setFreeEnd(e.target.value); setSchedule(null); }}
                  style={{ background: "#1e1e2e", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "8px 10px", borderRadius: 8, fontSize: 13 }} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 }}>
              {[
                { label: "Classes Today", value: todayClasses.length, icon: "🏛️" },
                { label: "Free Time", value: `${Math.floor(totalFree / 60)}h ${totalFree % 60}m`, icon: "⏱️" },
                { label: "Pending Tasks", value: pendingTasks.length, icon: "📌" },
              ].map(s => (
                <div key={s.label} style={{ background: "#1a1a2e", border: "1px solid #2a2a4a", borderRadius: 12, padding: "14px 16px" }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{s.icon}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: "#c8b8ff" }}>{s.value}</div>
                  <div style={{ fontSize: 11, color: "#7a7a9a" }}>{s.label}</div>
                </div>
              ))}
            </div>

            {todayClasses.length > 0 && (
              <div style={{ background: "#1a1a2e", border: "1px solid #2a2a4a", borderRadius: 12, padding: 16, marginBottom: 16 }}>
                <h3 style={{ margin: "0 0 12px", fontSize: 13, color: "#7a7a9a", fontWeight: 600, letterSpacing: 1 }}>COLLEGE CLASSES</h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {todayClasses.map((c, i) => (
                    <div key={i} style={{ background: "#252540", border: "1px solid #3a3a5a", borderRadius: 8, padding: "6px 12px", fontSize: 13 }}>
                      <span style={{ color: "#c8b8ff", fontWeight: 600 }}>{c.subject}</span>
                      <span style={{ color: "#7a7a9a", marginLeft: 8 }}>{c.start}–{c.end}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {freeSlots.length > 0 && (
              <div style={{ background: "#1a1a2e", border: "1px solid #2a2a4a", borderRadius: 12, padding: 16, marginBottom: 16 }}>
                <h3 style={{ margin: "0 0 12px", fontSize: 13, color: "#7a7a9a", fontWeight: 600, letterSpacing: 1 }}>FREE SLOTS</h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {freeSlots.map((s, i) => (
                    <div key={i} style={{ background: "#0d2a1e", border: "1px solid #1a5a3a", borderRadius: 8, padding: "6px 12px", fontSize: 13 }}>
                      <span style={{ color: "#34d399" }}>{s.start}–{s.end}</span>
                      <span style={{ color: "#7a7a9a", marginLeft: 8 }}>{s.duration} min</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button onClick={generateSchedule} disabled={loading || pendingTasks.length === 0}
              style={{
                width: "100%", padding: "14px", background: loading ? "#2a2a4a" : "linear-gradient(135deg, #7c3aed, #4f46e5)",
                border: "none", borderRadius: 12, color: "#fff", fontSize: 15, fontWeight: 700,
                cursor: loading || pendingTasks.length === 0 ? "not-allowed" : "pointer",
                marginBottom: 20, transition: "all 0.2s", letterSpacing: 0.5
              }}>
              {loading ? "🤖 AI is planning your day..." : "⚡ Generate Today's Schedule"}
            </button>

            {error && <div style={{ color: "#ef4444", fontSize: 13, marginBottom: 16, padding: 12, background: "#2a1a1a", borderRadius: 8 }}>{error}</div>}

            {schedule && (
              <div style={{ animation: "fadeIn 0.4s ease" }}>
                <div style={{ background: "#1a2a1a", border: "1px solid #2a4a2a", borderRadius: 12, padding: 16, marginBottom: 12 }}>
                  <div style={{ fontSize: 13, color: "#34d399", marginBottom: 4 }}>📋 {schedule.summary}</div>
                  <div style={{ fontSize: 13, color: "#a8e6a8", fontStyle: "italic" }}>💬 {schedule.motivation}</div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <h3 style={{ fontSize: 13, color: "#7a7a9a", letterSpacing: 1, fontWeight: 600, margin: "0 0 10px" }}>YOUR SCHEDULE FOR {selectedDay.toUpperCase()}</h3>
                  {schedule.scheduled.map((item, i) => (
                    <div key={i} style={{
                      background: "#1e1e2e", border: `1px solid ${categoryColors[item.category] || "#3a3a5a"}33`,
                      borderLeft: `3px solid ${categoryColors[item.category] || "#8b5cf6"}`,
                      borderRadius: 10, padding: "12px 16px", marginBottom: 8,
                      display: "flex", gap: 12, alignItems: "flex-start"
                    }}>
                      <div style={{ minWidth: 90, fontSize: 12, color: "#c8b8ff", fontWeight: 700, fontFamily: "monospace", paddingTop: 2 }}>{item.time}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{item.task}</div>
                        <div style={{ fontSize: 11, color: "#7a7a9a", marginTop: 2 }}>
                          <span style={{ color: categoryColors[item.category] || "#8b5cf6" }}>{item.category}</span>
                          {item.note && <span> · {item.note}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {schedule.deferred?.length > 0 && (
                  <div style={{ background: "#1e1a1a", border: "1px solid #3a2a2a", borderRadius: 10, padding: 12 }}>
                    <div style={{ fontSize: 12, color: "#7a7a9a", marginBottom: 6, fontWeight: 600 }}>DEFERRED TO LATER</div>
                    {schedule.deferred.map((t, i) => (
                      <div key={i} style={{ fontSize: 13, color: "#a07070", padding: "2px 0" }}>↪ {t}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "tasks" && (
          <div>
            <div style={{ background: "#1a1a2e", border: "1px solid #2a2a4a", borderRadius: 12, padding: 16, marginBottom: 20 }}>
              <h3 style={{ margin: "0 0 14px", fontSize: 13, color: "#7a7a9a", fontWeight: 600, letterSpacing: 1 }}>ADD TASK</h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                <input placeholder="Task title..." value={newTask.title}
                  onChange={e => setNewTask(p => ({ ...p, title: e.target.value }))}
                  onKeyDown={e => e.key === "Enter" && addTask()}
                  style={{ gridColumn: "1 / -1", background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "10px 12px", borderRadius: 8, fontSize: 14 }} />
                <select value={newTask.category} onChange={e => setNewTask(p => ({ ...p, category: e.target.value }))}
                  style={{ background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "8px 10px", borderRadius: 8, fontSize: 13 }}>
                  {TASK_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
                <select value={newTask.priority} onChange={e => setNewTask(p => ({ ...p, priority: e.target.value }))}
                  style={{ background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "8px 10px", borderRadius: 8, fontSize: 13 }}>
                  {PRIORITIES.map(p => <option key={p}>{p}</option>)}
                </select>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input type="number" min={15} max={300} step={15} value={newTask.duration}
                    onChange={e => setNewTask(p => ({ ...p, duration: Number(e.target.value) }))}
                    style={{ width: 70, background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "8px 10px", borderRadius: 8, fontSize: 13 }} />
                  <span style={{ color: "#7a7a9a", fontSize: 12 }}>min</span>
                </div>
                <input type="date" value={newTask.deadline} onChange={e => setNewTask(p => ({ ...p, deadline: e.target.value }))}
                  style={{ background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "8px 10px", borderRadius: 8, fontSize: 13 }} />
              </div>
              <button onClick={addTask} style={{ background: "#7c3aed", border: "none", color: "#fff", padding: "9px 20px", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}>+ Add Task</button>
            </div>
            {tasks.length === 0 && <div style={{ color: "#7a7a9a", textAlign: "center", padding: 40 }}>No tasks yet. Add one above!</div>}
            {tasks.map(task => (
              <div key={task.id} style={{
                background: task.done ? "#13131e" : "#1a1a2e",
                border: `1px solid ${task.done ? "#2a2a3a" : categoryColors[task.category] + "44" || "#2a2a4a"}`,
                borderLeft: `3px solid ${task.done ? "#3a3a5a" : categoryColors[task.category] || "#8b5cf6"}`,
                borderRadius: 10, padding: "12px 16px", marginBottom: 8,
                display: "flex", gap: 12, alignItems: "center", opacity: task.done ? 0.6 : 1
              }}>
                <input type="checkbox" checked={task.done} onChange={() => toggleDone(task.id)}
                  style={{ width: 16, height: 16, cursor: "pointer", accentColor: "#7c3aed" }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, textDecoration: task.done ? "line-through" : "none" }}>{task.title}</div>
                  <div style={{ fontSize: 11, color: "#7a7a9a", marginTop: 2, display: "flex", gap: 10 }}>
                    <span style={{ color: categoryColors[task.category] }}>{task.category}</span>
                    <span style={{ color: priorityColors[task.priority] }}>{task.priority}</span>
                    <span>⏱ {task.duration}m</span>
                    {task.deadline && <span>📅 {task.deadline}</span>}
                  </div>
                </div>
                <button onClick={() => removeTask(task.id)} style={{ background: "none", border: "none", color: "#5a5a7a", cursor: "pointer", fontSize: 18, padding: "0 4px" }}>×</button>
              </div>
            ))}
          </div>
        )}

        {tab === "timetable" && (
          <div>
            {DAYS.map(day => (
              <div key={day} style={{ background: "#1a1a2e", border: "1px solid #2a2a4a", borderRadius: 12, padding: 16, marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#c8b8ff" }}>{day}</h3>
                  <button onClick={() => setEditingDay(editingDay === day ? null : day)}
                    style={{ background: "#252540", border: "1px solid #3a3a5a", color: "#c8b8ff", padding: "4px 12px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                    {editingDay === day ? "Done" : "+ Add"}
                  </button>
                </div>
                {timetable[day]?.length === 0 && <div style={{ color: "#5a5a7a", fontSize: 13 }}>No classes</div>}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {timetable[day]?.map((c, i) => (
                    <div key={i} style={{ background: "#252540", border: "1px solid #3a3a5a", borderRadius: 8, padding: "6px 10px", fontSize: 12, display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ color: "#c8b8ff", fontWeight: 600 }}>{c.subject}</span>
                      <span style={{ color: "#7a7a9a" }}>{c.start}–{c.end}</span>
                      <button onClick={() => removeClassFromDay(day, i)} style={{ background: "none", border: "none", color: "#5a5a7a", cursor: "pointer", fontSize: 14, padding: 0, lineHeight: 1 }}>×</button>
                    </div>
                  ))}
                </div>
                {editingDay === day && (
                  <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                    <input placeholder="Subject" value={newClass.subject} onChange={e => setNewClass(p => ({ ...p, subject: e.target.value }))}
                      style={{ background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "7px 10px", borderRadius: 8, fontSize: 13, flex: 1, minWidth: 120 }} />
                    <input type="time" value={newClass.start} onChange={e => setNewClass(p => ({ ...p, start: e.target.value }))}
                      style={{ background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "7px 10px", borderRadius: 8, fontSize: 13 }} />
                    <input type="time" value={newClass.end} onChange={e => setNewClass(p => ({ ...p, end: e.target.value }))}
                      style={{ background: "#252540", border: "1px solid #3a3a5a", color: "#e8e6f0", padding: "7px 10px", borderRadius: 8, fontSize: 13 }} />
                    <button onClick={addClassToDay} style={{ background: "#7c3aed", border: "none", color: "#fff", padding: "7px 16px", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 13 }}>Add</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <style>{`
        * { box-sizing: border-box; }
        input[type=time]::-webkit-calendar-picker-indicator { filter: invert(0.6); }
        select option { background: #1e1e2e; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>
    </div>
  );
}