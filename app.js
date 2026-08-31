/* تسجيل الحضور — يعمل بلا إنترنت، ويخزّن كل شيء على الهاتف */
(() => {
"use strict";

const $  = s => document.querySelector(s);
const LS = { teacher: "att.teacher", sessions: "att.sessions" };

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let teacher  = localStorage.getItem(LS.teacher) || "";
let sessions = load(LS.sessions, []);
let live     = null;      // الحصة الجارية
let scanner  = null;
let lastCode = { v: "", t: 0 };

/* ── التنقّل بين الشاشات ── */
const views = ["v-teacher", "v-setup", "v-scan", "v-log"];
function show(id) {
  views.forEach(v => $("#" + v).classList.toggle("on", v === id));
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("on"), 2200);
}

/* ── تنبيه صوتي واهتزاز ── */
let actx = null;
function beep(kind) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(actx.destination);
    o.frequency.value = kind === "ok" ? 950 : kind === "dup" ? 560 : 260;
    g.gain.setValueAtTime(0.14, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.16);
    o.start(); o.stop(actx.currentTime + 0.17);
  } catch {}
  if (navigator.vibrate) navigator.vibrate(kind === "ok" ? 40 : [50, 60, 50]);
}

/* ── تعبئة القوائم من كشف الطلبة ── */
function fillMenus() {
  const grades = [...new Set(Object.values(ROSTER).map(s => s.g))];
  const secs   = [...new Set(Object.values(ROSTER).map(s => s.s))].sort();
  $("#fGrade").innerHTML   = grades.map(g => `<option>${g}</option>`).join("");
  $("#fSection").innerHTML = secs.map(s => `<option>${s}</option>`).join("");
  $("#fDate").value = new Date().toISOString().slice(0, 10);
  $("#rosterInfo").textContent = `كشف الطلبة: ${Object.keys(ROSTER).length} طالباً`;
}

function refreshUnsent() {
  const n = sessions.filter(s => !s.sent).length;
  $("#unsentDot").hidden = n === 0;
  return n;
}

/* ══════════ المسح ══════════ */

async function startScan() {
  live = {
    id: Date.now(),
    teacher,
    date:    $("#fDate").value,
    period:  $("#fPeriod").value,
    grade:   $("#fGrade").value,
    section: $("#fSection").value,
    scans:   [],
    sent:    false
  };
  $("#ctx").textContent = `${live.grade} / ${live.section} — الحصة ${live.period}`;
  $("#count").textContent = "0";
  $("#scanList").innerHTML = "";
  setSlab("", "وجّه الكاميرا إلى الرمز", "جاهز للمسح");
  show("v-scan");

  scanner = new Html5Qrcode("reader", { verbose: false });
  const box = vw => {
    const m = Math.min(vw.width, vw.height);
    return { width: Math.floor(m * 0.72), height: Math.floor(m * 0.72) };
  };
  try {
    await scanner.start({ facingMode: "environment" },
      { fps: 12, qrbox: box, aspectRatio: window.innerHeight / window.innerWidth },
      onDecode, () => {});
  } catch (e) {
    show("v-setup");
    toast("تعذّر تشغيل الكاميرا. تأكّد من السماح بالوصول إليها.");
  }
}

function setSlab(cls, name, meta) {
  const s = $("#slab");
  s.className = "slab" + (cls ? " " + cls : "");
  $("#slabName").textContent = name;
  $("#slabMeta").textContent = meta;
}

function onDecode(raw) {
  const code = String(raw).trim().toLowerCase();
  const now = Date.now();
  if (code === lastCode.v && now - lastCode.t < 1500) return;   // تجاهل التكرار الفوري
  lastCode = { v: code, t: now };

  const st = ROSTER[code];
  if (!st) {
    setSlab("bad", "بطاقة غير معروفة", code);
    beep("bad");
    return;
  }
  if (live.scans.some(x => x.sid === code)) {
    setSlab("dup", st.n, "مسجّل مسبقاً في هذه الحصة");
    beep("dup");
    return;
  }

  const other = (st.g !== live.grade || st.s !== live.section);
  live.scans.push({ sid: code, n: st.n, t: new Date().toISOString(), other });
  addRow(code, st.n);
  $("#count").textContent = live.scans.length;
  setSlab("ok", st.n, other ? `تنبيه: من ${st.g} / ${st.s}` : `${st.g} / ${st.s}`);
  beep("ok");
}

function addRow(sid, name) {
  const li = document.createElement("li");
  li.innerHTML = `<span class="nm"></span><span class="id"></span>
                  <button class="rm" type="button">حذف</button>`;
  li.querySelector(".nm").textContent = name;
  li.querySelector(".id").textContent = sid;
  li.querySelector(".rm").onclick = () => {
    live.scans = live.scans.filter(x => x.sid !== sid);
    li.remove();
    $("#count").textContent = live.scans.length;
    toast("حُذف " + name);
  };
  $("#scanList").prepend(li);
}

async function endScan() {
  if (scanner) { try { await scanner.stop(); scanner.clear(); } catch {} scanner = null; }
  $("#sheet").classList.remove("open");

  if (live && live.scans.length) {
    sessions.unshift(live);
    save(LS.sessions, sessions);
    toast(`حُفظت الحصة — ${live.scans.length} حاضراً`);
  } else {
    toast("لم تُسجَّل أي بطاقة، فلم تُحفظ الحصة");
  }
  live = null;
  refreshUnsent();
  renderLog();
  show("v-setup");
}

/* ══════════ السجل والتصدير ══════════ */

function renderLog() {
  const n = refreshUnsent();
  $("#logHint").textContent = n
    ? `${n} حصة لم تُرسل بعد. اضغط «تصدير» وأرسل الملف إلى الإدارة.`
    : "كل الحصص أُرسلت.";

  $("#sessions").innerHTML = "";
  if (!sessions.length) {
    $("#sessions").innerHTML = `<li class="m">لا توجد حصص مسجّلة بعد.</li>`;
    return;
  }
  sessions.forEach(s => {
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="t">${s.grade} / ${s.section} — الحصة ${s.period}</div>
      <div class="m">${s.date} · ${s.scans.length} حاضراً · ${s.teacher}</div>
      <span class="tag ${s.sent ? "sent" : "new"}">${s.sent ? "أُرسلت" : "لم تُرسل"}</span>`;
    $("#sessions").appendChild(li);
  });
}

function buildCSV(list) {
  const rows = [["teacher", "date", "period", "grade", "section", "student_id", "name", "time", "note"]];
  list.forEach(s => s.scans.forEach(x => rows.push([
    s.teacher, s.date, s.period, s.grade, s.section, x.sid, x.n, x.t,
    x.other ? "from_other_class" : ""
  ])));
  return "\uFEFF" + rows.map(r =>
    r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

async function exportSessions() {
  const pending = sessions.filter(s => !s.sent);
  const list = pending.length ? pending : sessions;
  if (!list.length) return toast("لا يوجد ما يُصدَّر");

  const name = `attendance_${(teacher || "teacher").replace(/\s+/g, "_")}_${new Date()
    .toISOString().slice(0, 10)}.csv`;
  const file = new File([buildCSV(list)], name, { type: "text/csv" });

  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "سجل الحضور" });
    } else {
      const url = URL.createObjectURL(file);
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      a.click(); URL.revokeObjectURL(url);
    }
    list.forEach(s => s.sent = true);
    save(LS.sessions, sessions);
    renderLog();
    toast("تم التصدير");
  } catch {
    toast("أُلغي التصدير");
  }
}

/* ══════════ التشغيل ══════════ */

$("#saveTeacher").onclick = () => {
  const v = $("#teacherName").value.trim();
  if (v.length < 3) return toast("اكتب اسمك أولاً");
  teacher = v;
  localStorage.setItem(LS.teacher, teacher);
  $("#whoami").textContent = teacher;
  show("v-setup");
};

$("#startScan").onclick   = startScan;
$("#endScan").onclick     = endScan;
$("#goLog").onclick       = () => { renderLog(); show("v-log"); };
$("#backHome").onclick    = () => show("v-setup");
$("#exportAll").onclick   = exportSessions;
$("#toggleList").onclick  = () => $("#sheet").classList.toggle("open");

window.addEventListener("beforeunload", e => {
  if (live && live.scans.length) { e.preventDefault(); e.returnValue = ""; }
});

fillMenus();
refreshUnsent();
if (teacher) { $("#whoami").textContent = teacher; show("v-setup"); }
else show("v-teacher");

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
